import {
  type ProviderAdapter,
  type ProviderCancelResult,
  type ProviderCapabilities,
  type ProviderResponse,
  type ProviderSession,
  type ProviderSubmission,
  type ProviderTask,
} from './provider-runtime.js'

export interface OpenAICompatibleProviderConfig {
  /** Stable runtime identifier. Defaults to the legacy openai-compatible ID. */
  id?: string
  /** Base URL ending in /v1, without /chat/completions. */
  baseUrl: string
  model: string
  apiKey?: string
  timeoutMs?: number
  label?: string
}

class ProviderStreamAbortError extends Error {
  constructor(readonly partialText: string) {
    super('Provider stream was aborted.')
    this.name = 'ProviderStreamAbortError'
  }
}

class ProviderStreamError extends Error {
  constructor(message: string, readonly partialText: string) {
    super(message)
    this.name = 'ProviderStreamError'
  }
}

interface ActiveTask {
  controller: AbortController
  response?: Response
  timeout?: ReturnType<typeof setTimeout>
  externalSignal?: AbortSignal
  externalAbort?: () => void
  timedOut: boolean
}

const DEFAULT_TIMEOUT_MS = 120_000
const MAX_TIMEOUT_MS = 10 * 60_000
const MAX_RESPONSE_CHARS = 1_000_000
const MAX_STREAM_CHARS = 4_000_000

function normalizeBaseUrl(value: string): URL {
  let url: URL
  try { url = new URL(value) } catch { throw new Error('Provider base URL must be a valid absolute URL.') }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('Provider base URL must not contain credentials, query parameters, or a fragment.')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Provider base URL must use HTTPS or localhost HTTP.')
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol === 'http:' && !loopback) {
    throw new Error('Unencrypted HTTP is allowed only for localhost endpoints.')
  }
  url.pathname = url.pathname.replace(/\/+$/, '')
  return url
}

export class OpenAICompatibleProviderAdapter implements ProviderAdapter {
  private readonly providerId: string
  private readonly baseUrl: URL | null
  private readonly activeTasks = new Map<string, ActiveTask>()
  private readonly timeoutMs: number
  private disposed = false

  constructor(
    private readonly config: OpenAICompatibleProviderConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.providerId = config.id?.trim() || 'openai-compatible'
    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(this.providerId)) {
      throw new Error('Provider ID must be a stable lowercase identifier.')
    }
    this.baseUrl = config.baseUrl.trim() ? normalizeBaseUrl(config.baseUrl.trim()) : null
    if (this.baseUrl && !config.model.trim()) throw new Error('Provider model is required when a base URL is configured.')
    this.timeoutMs = Math.min(MAX_TIMEOUT_MS, Math.max(1_000, config.timeoutMs ?? DEFAULT_TIMEOUT_MS))
  }

  getCapabilities(): ProviderCapabilities {
    const local = this.baseUrl && ['localhost', '127.0.0.1', '[::1]'].includes(this.baseUrl.hostname)
    return {
      id: this.providerId,
      label: this.config.label?.trim() || 'OpenAI-compatible endpoint',
      transport: local ? 'local-runtime' : 'official-api',
      availability: this.baseUrl ? 'ready' : 'not-configured',
      supportsStreaming: true,
      supportsCancellation: true,
      limitations: [
        'Uses the documented /chat/completions and /models endpoints.',
        'Tool calling is not exposed by this adapter.',
        'Streaming is collected as text; incremental UI events are not wired yet.',
      ],
    }
  }

  async inspectSession(): Promise<ProviderSession> {
    this.assertActive()
    if (!this.baseUrl) return this.session('unknown', 'Provider endpoint is not configured.')
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), Math.min(this.timeoutMs, 10_000))
    try {
      const response = await this.fetchImpl(this.endpoint('/models'), {
        method: 'GET', headers: this.headers(), signal: controller.signal, redirect: 'manual',
      })
      if (response.status >= 300 && response.status < 400) {
        return this.session('unavailable', 'Provider endpoint redirects are not followed.')
      }
      if (response.ok) return this.session(this.config.apiKey ? 'authenticated' : 'guest', 'Provider endpoint is reachable.')
      if (response.status === 401 || response.status === 403) {
        return this.session('login-required', 'Provider rejected authentication (HTTP ' + response.status + ').')
      }
      return this.session('unavailable', 'Provider health check returned HTTP ' + response.status + '.')
    } catch (error) {
      return this.session('unavailable', error instanceof Error && error.name === 'AbortError'
        ? 'Provider health check timed out.' : 'Provider endpoint could not be reached.')
    } finally { clearTimeout(timeout) }
  }

  async submit(task: ProviderTask): Promise<ProviderSubmission> {
    this.assertActive()
    if (!this.baseUrl) return { accepted: false, message: 'Provider endpoint is not configured.' }
    if (!task.taskId.trim() || !task.prompt.trim()) return { accepted: false, message: 'Task ID and prompt are required.' }
    if (this.activeTasks.has(task.taskId)) return { accepted: false, message: 'A task with this ID is already active.' }
    if (task.signal?.aborted) return { accepted: false, message: 'Task was cancelled before submission.' }

    const controller = new AbortController()
    const active: ActiveTask = { controller, externalSignal: task.signal, timedOut: false }
    if (task.signal) {
      active.externalAbort = () => controller.abort(task.signal?.reason)
      task.signal.addEventListener('abort', active.externalAbort, { once: true })
    }
    active.timeout = setTimeout(() => {
      active.timedOut = true
      controller.abort(new Error('Provider request timed out.'))
    }, this.timeoutMs)
    this.activeTasks.set(task.taskId, active)

    try {
      const response = await this.fetchImpl(this.endpoint('/chat/completions'), {
        method: 'POST',
        headers: { ...this.headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: this.config.model, messages: [{ role: 'user', content: task.prompt }], stream: true }),
        signal: controller.signal,
        redirect: 'manual',
      })
      if (response.status >= 300 && response.status < 400) throw new Error('Provider endpoint redirects are not followed.')
      if (!response.ok) throw new Error('Provider returned HTTP ' + response.status + '.')
      if (!response.body) throw new Error('Provider returned an empty response stream.')
      active.response = response
      return { accepted: true, externalTaskId: task.taskId }
    } catch (error) {
      this.finishTask(task.taskId, active)
      if (active.timedOut) return { accepted: false, message: 'Provider request timed out.' }
      if (controller.signal.aborted) return { accepted: false, message: 'Provider request was cancelled.' }
      return { accepted: false, message: error instanceof Error ? error.message : 'Provider request failed.' }
    }
  }

  async collect(task: ProviderTask, submission: ProviderSubmission): Promise<ProviderResponse> {
    this.assertActive()
    if (!submission.accepted) return { text: '', complete: false, message: submission.message || 'Submission was not accepted.' }
    const active = this.activeTasks.get(task.taskId)
    if (!active?.response?.body) return { text: '', complete: false, message: 'No active response stream exists for this task.' }
    try {
      return { text: await this.readEventStream(active.response, active.controller.signal), complete: true }
    } catch (error) {
      const partialText = error instanceof ProviderStreamAbortError || error instanceof ProviderStreamError
        ? error.partialText
        : ''
      if (active.timedOut) {
        return { text: partialText, complete: false, partial: Boolean(partialText), message: 'Provider request timed out.' }
      }
      if (active.controller.signal.aborted) {
        return {
          text: partialText,
          complete: false,
          partial: true,
          message: 'Provider request was cancelled.',
        }
      }
      return {
        text: partialText,
        complete: false,
        partial: Boolean(partialText),
        message: error instanceof Error ? error.message : 'Provider stream failed.',
      }
    } finally { this.finishTask(task.taskId, active) }
  }

  async cancel(taskId: string): Promise<ProviderCancelResult> {
    const active = this.activeTasks.get(taskId)
    if (!active) return { accepted: false, confirmed: false, message: 'Task is not active.' }
    active.controller.abort()
    return { accepted: true, confirmed: true, message: 'Local request cancellation was signalled.' }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return
    this.disposed = true
    for (const [taskId, active] of this.activeTasks) {
      active.controller.abort()
      this.finishTask(taskId, active)
    }
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (this.config.apiKey) headers.Authorization = 'Bearer ' + this.config.apiKey
    return headers
  }

  private endpoint(pathname: string): string {
    if (!this.baseUrl) throw new Error('Provider endpoint is not configured.')
    return new URL(this.baseUrl.pathname + pathname, this.baseUrl.origin).toString()
  }

  private session(status: ProviderSession['status'], message: string): ProviderSession {
    return { providerId: this.providerId, status, checkedAt: Date.now(), message }
  }

  private finishTask(taskId: string, active: ActiveTask): void {
    if (this.activeTasks.get(taskId) !== active) return
    if (active.timeout) clearTimeout(active.timeout)
    if (active.externalSignal && active.externalAbort) {
      active.externalSignal.removeEventListener('abort', active.externalAbort)
    }
    this.activeTasks.delete(taskId)
  }

  private async readEventStream(response: Response, signal: AbortSignal): Promise<string> {
    const reader = response.body!.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let output = ''
    let receivedChars = 0
    let done = false
    const appendDelta = (delta: unknown) => {
      if (typeof delta !== 'string' || !delta) return
      if (output.length + delta.length > MAX_RESPONSE_CHARS) {
        const remaining = Math.max(0, MAX_RESPONSE_CHARS - output.length)
        output += delta.slice(0, remaining)
        throw new ProviderStreamError('Provider response exceeded the 1,000,000 character safety limit.', output)
      }
      output += delta
    }
    const parseData = (payload: string) => {
      if (!payload || payload === '[DONE]') return payload === '[DONE]'
      let event: unknown
      try { event = JSON.parse(payload) } catch {
        throw new ProviderStreamError('Provider returned malformed streaming data.', output)
      }
      const delta = (event as { choices?: Array<{ delta?: { content?: unknown } }> })?.choices?.[0]?.delta?.content
      appendDelta(delta)
      return false
    }

    try {
      while (!done) {
        if (signal.aborted) throw new ProviderStreamAbortError(output)
        let chunk: ReadableStreamReadResult<Uint8Array>
        try {
          chunk = await reader.read()
        } catch (error) {
          if (signal.aborted) throw new ProviderStreamAbortError(output)
          throw new ProviderStreamError('Provider response stream failed.', output)
        }
        done = chunk.done
        const decoded = decoder.decode(chunk.value, { stream: !done })
        receivedChars += decoded.length
        if (receivedChars > MAX_STREAM_CHARS) {
          throw new ProviderStreamError('Provider stream exceeded the 4,000,000 character safety limit.', output)
        }
        buffer += decoded
        let newline = buffer.indexOf('\n')
        while (newline !== -1) {
          if (newline > MAX_STREAM_CHARS) {
            throw new ProviderStreamError('Provider stream line exceeded the safety limit.', output)
          }
          const line = buffer.slice(0, newline).replace(/\r$/, '')
          buffer = buffer.slice(newline + 1)
          if (line.startsWith('data:')) {
            if (parseData(line.slice(5).trim())) {
              await reader.cancel().catch(() => undefined)
              return output
            }
          } else if (line.startsWith('event:') && line.slice(6).trim() === 'error') {
            throw new ProviderStreamError('Provider reported a streaming error.', output)
          }
          newline = buffer.indexOf('\n')
        }
        if (buffer.length > MAX_STREAM_CHARS) {
          throw new ProviderStreamError('Provider stream line exceeded the safety limit.', output)
        }
      }
      if (buffer.startsWith('data:')) {
        if (parseData(buffer.slice(5).trim())) return output
      }
      throw new ProviderStreamError('Provider stream ended before the [DONE] marker.', output)
    } catch (error) {
      await reader.cancel().catch(() => undefined)
      throw error
    }
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('Provider adapter has been disposed.')
  }
}
