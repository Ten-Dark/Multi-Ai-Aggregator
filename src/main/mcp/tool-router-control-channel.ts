import { createReadStream, createWriteStream } from 'node:fs'
import type { Readable, Writable } from 'node:stream'
import type { ToolRouterSessionManager } from './tool-router-session-manager.js'

const CONTROL_PROTOCOL_VERSION = 1
const MAX_CONTROL_LINE_BYTES = 64 * 1024
const MAX_ACTIVE_CONTROL_REQUESTS = 8
const MAX_PENDING_CONTROL_REQUESTS = 64
const DEFAULT_DISCOVERY_TIMEOUT_MS = 10_000
const MAX_DISCOVERY_TIMEOUT_MS = 30_000
const PROFILE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/
const CALLER_TOKEN_PATTERN = /^mcpwtr_[A-Za-z0-9_-]{43}$/

interface ControlRequest {
  protocolVersion: number
  requestId: string
  type: string
  [key: string]: unknown
}

interface QueuedControlRequest {
  request: ControlRequest
  sequence: number
  profileId?: string
  controller?: AbortController
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every(key => keys.includes(key))
}

function assertProfileId(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !PROFILE_ID_PATTERN.test(value)) {
    throw new Error('Agent Profile ID is invalid.')
  }
}

function assertEndpoint(value: unknown): asserts value is string {
  if (typeof value !== 'string' || value.length > 512) {
    throw new Error('Tool Router endpoint is invalid.')
  }
  let endpoint: URL
  try {
    endpoint = new URL(value)
  } catch {
    throw new Error('Tool Router endpoint is invalid.')
  }
  const port = Number(endpoint.port)
  if (endpoint.protocol !== 'http:' || endpoint.hostname !== '127.0.0.1'
    || !endpoint.port || !Number.isInteger(port) || port < 1 || port > 65_535
    || endpoint.pathname !== '/mcp' || endpoint.username || endpoint.password
    || endpoint.search || endpoint.hash) {
    throw new Error('Tool Router endpoint must be a loopback HTTP MCP endpoint.')
  }
}

export interface ToolRouterControlChannelOptions {
  input: Readable
  output: Writable
  sessions: ToolRouterSessionManager
  discoveryTimeoutMs?: number
}

export class ToolRouterControlChannel {
  private buffer = ''
  private started = false
  private closed = false
  private closePromise: Promise<void> | null = null
  private sequence = 0
  private readonly pendingRequests: QueuedControlRequest[] = []
  private readonly activeTasks = new Set<Promise<void>>()
  private readonly activeProfileOperations = new Map<string, QueuedControlRequest>()
  private readonly discoveryTimeoutMs: number

  constructor(private readonly options: ToolRouterControlChannelOptions) {
    this.discoveryTimeoutMs = options.discoveryTimeoutMs ?? DEFAULT_DISCOVERY_TIMEOUT_MS
    if (!Number.isSafeInteger(this.discoveryTimeoutMs)
      || this.discoveryTimeoutMs < 100
      || this.discoveryTimeoutMs > MAX_DISCOVERY_TIMEOUT_MS) {
      throw new Error(`Tool Router discovery timeout must be between 100 and ${MAX_DISCOVERY_TIMEOUT_MS} milliseconds.`)
    }
  }

  start(): void {
    if (this.started) throw new Error('Tool Router control channel has already started.')
    this.started = true
    this.options.input.on('data', this.onData)
    this.options.input.once('end', this.onEnd)
    this.options.input.once('error', this.onEnd)
    this.options.output.once('error', this.onEnd)
    this.write({ type: 'ready', protocolVersion: CONTROL_PROTOCOL_VERSION })
  }

  async close(): Promise<void> {
    if (this.closePromise) return await this.closePromise
    if (this.closed) return
    this.closed = true
    this.options.input.removeListener('data', this.onData)
    this.options.input.removeListener('end', this.onEnd)
    this.options.input.removeListener('error', this.onEnd)
    this.options.input.destroy()

    for (const operation of this.activeProfileOperations.values()) {
      operation.controller?.abort()
    }
    for (const queued of this.pendingRequests.splice(0)) {
      this.clearRequestToken(queued.request)
    }

    const closeAll = this.options.sessions.closeAll().catch(() => undefined)
    this.closePromise = (async () => {
      await Promise.allSettled([...this.activeTasks])
      await closeAll
      this.options.output.end()
    })()
    await this.closePromise
  }

  private readonly onData = (chunk: Buffer | string): void => {
    if (this.closed) return
    const text = chunk.toString()
    if (Buffer.isBuffer(chunk)) chunk.fill(0)
    this.buffer += text
    if (Buffer.byteLength(this.buffer, 'utf8') > MAX_CONTROL_LINE_BYTES && !this.buffer.includes('\n')) {
      void this.close()
      return
    }

    let newlineIndex = this.buffer.indexOf('\n')
    while (newlineIndex >= 0) {
      const line = this.buffer.slice(0, newlineIndex).trim()
      this.buffer = this.buffer.slice(newlineIndex + 1)
      if (Buffer.byteLength(line, 'utf8') > MAX_CONTROL_LINE_BYTES) {
        void this.close()
        return
      }
      if (line) this.enqueueLine(line)
      newlineIndex = this.buffer.indexOf('\n')
    }

    if (Buffer.byteLength(this.buffer, 'utf8') > MAX_CONTROL_LINE_BYTES) {
      void this.close()
    }
  }

  private readonly onEnd = (): void => {
    void this.close()
  }

  private enqueueLine(line: string): void {
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      return
    }
    if (!isRecord(parsed) || typeof parsed.requestId !== 'string'
      || !/^[a-zA-Z0-9._:-]{1,128}$/.test(parsed.requestId)
      || parsed.protocolVersion !== CONTROL_PROTOCOL_VERSION
      || typeof parsed.type !== 'string') {
      return
    }

    const request = parsed as ControlRequest
    const sequence = ++this.sequence
    const profileId = (request.type === 'tool-router.connect' || request.type === 'tool-router.disconnect')
      && typeof request.profileId === 'string'
      && PROFILE_ID_PATTERN.test(request.profileId)
      ? request.profileId
      : undefined
    const validDisconnect = request.type === 'tool-router.disconnect'
      && profileId !== undefined
      && hasOnlyKeys(request, ['protocolVersion', 'requestId', 'type', 'profileId'])

    if (validDisconnect) this.cancelQueuedConnects(profileId, sequence)

    const queueLimit = validDisconnect
      ? MAX_PENDING_CONTROL_REQUESTS + MAX_ACTIVE_CONTROL_REQUESTS
      : MAX_PENDING_CONTROL_REQUESTS
    if (this.pendingRequests.length >= queueLimit) {
      this.writeFailure(request, 'TOOL_ROUTER_CONTROL_BUSY', 'Tool Router control channel is busy.')
      this.clearRequestToken(request)
      return
    }

    const queued: QueuedControlRequest = { request, sequence, profileId }
    if (validDisconnect && profileId) {
      const active = this.activeProfileOperations.get(profileId)
      if (active?.request.type === 'tool-router.connect') active.controller?.abort()
    }

    this.pendingRequests.push(queued)
    this.schedule()
  }

  private cancelQueuedConnects(profileId: string, beforeSequence: number): void {
    for (let index = this.pendingRequests.length - 1; index >= 0; index -= 1) {
      const queued = this.pendingRequests[index]
      if (queued.profileId !== profileId
        || queued.request.type !== 'tool-router.connect'
        || queued.sequence >= beforeSequence) continue

      this.pendingRequests.splice(index, 1)
      this.writeFailure(
        queued.request,
        'TOOL_ROUTER_CONNECT_FAILED',
        'Tool Router connection was cancelled.',
      )
      this.clearRequestToken(queued.request)
    }
  }

  private schedule(): void {
    if (this.closed) return

    while (this.activeTasks.size < MAX_ACTIVE_CONTROL_REQUESTS) {
      const index = this.pendingRequests.findIndex((queued) =>
        !queued.profileId || !this.activeProfileOperations.has(queued.profileId))
      if (index < 0) return

      const [queued] = this.pendingRequests.splice(index, 1)
      if (queued.profileId) {
        if (queued.request.type === 'tool-router.connect') queued.controller = new AbortController()
        this.activeProfileOperations.set(queued.profileId, queued)
      }

      let task: Promise<void>
      task = this.handleRequest(queued).finally(() => {
        this.activeTasks.delete(task)
        if (queued.profileId && this.activeProfileOperations.get(queued.profileId) === queued) {
          this.activeProfileOperations.delete(queued.profileId)
        }
        this.schedule()
      })
      this.activeTasks.add(task)
    }
  }

  private async handleRequest(queued: QueuedControlRequest): Promise<void> {
    const { request } = queued
    try {
      let result: unknown
      if (request.type === 'tool-router.connect') {
        if (!queued.controller) throw new Error('Tool Router connection controller is unavailable.')
        result = await this.connectProfile(request, queued.controller.signal)
      } else if (request.type === 'tool-router.disconnect') {
        result = await this.disconnectProfile(request)
      } else if (request.type === 'tool-router.get-status') {
        if (!hasOnlyKeys(request, ['protocolVersion', 'requestId', 'type'])) {
          throw new Error('Control request contains unsupported fields.')
        }
        result = { profileIds: this.options.sessions.getConnectedProfiles() }
      } else {
        throw new Error('Unsupported Tool Router control operation.')
      }
      this.write({ type: 'response', requestId: request.requestId, ok: true, result })
    } catch {
      this.writeFailure(request, this.errorCodeFor(request))
    } finally {
      this.clearRequestToken(request)
    }
  }

  private async connectProfile(request: ControlRequest, signal: AbortSignal): Promise<{
    profileId: string
    connected: true
    toolCount: number
    toolNames: string[]
  }> {
    if (!hasOnlyKeys(request, ['protocolVersion', 'requestId', 'type', 'profileId', 'endpoint', 'callerToken'])) {
      throw new Error('Control request contains unsupported fields.')
    }
    assertProfileId(request.profileId)
    assertEndpoint(request.endpoint)
    if (typeof request.callerToken !== 'string' || !CALLER_TOKEN_PATTERN.test(request.callerToken)) {
      throw new Error('Tool Router caller token is invalid.')
    }

    const callerToken = request.callerToken
    await this.options.sessions.connect(request.profileId, {
      endpoint: request.endpoint,
      callerToken,
      signal,
    })
    try {
      const discoverySignal = AbortSignal.any([signal, AbortSignal.timeout(this.discoveryTimeoutMs)])
      const tools = await this.options.sessions.listTools(request.profileId, discoverySignal)
      const toolNames = tools.map(tool => tool.name).filter(name => typeof name === 'string').slice(0, 2_048)
      return {
        profileId: request.profileId,
        connected: true,
        toolCount: toolNames.length,
        toolNames,
      }
    } catch (error) {
      await this.options.sessions.closeProfile(request.profileId).catch(() => undefined)
      throw error
    }
  }

  private async disconnectProfile(request: ControlRequest): Promise<{ profileId: string; disconnected: true }> {
    if (!hasOnlyKeys(request, ['protocolVersion', 'requestId', 'type', 'profileId'])) {
      throw new Error('Control request contains unsupported fields.')
    }
    assertProfileId(request.profileId)
    await this.options.sessions.closeProfile(request.profileId)
    return { profileId: request.profileId, disconnected: true }
  }

  private errorCodeFor(request: ControlRequest): string {
    return request.type === 'tool-router.connect'
      ? 'TOOL_ROUTER_CONNECT_FAILED'
      : request.type === 'tool-router.disconnect'
        ? 'TOOL_ROUTER_DISCONNECT_FAILED'
        : 'TOOL_ROUTER_CONTROL_REQUEST_FAILED'
  }

  private writeFailure(request: ControlRequest, code: string, message = 'Tool Router control request failed.'): void {
    this.write({
      type: 'response',
      requestId: request.requestId,
      ok: false,
      error: { code, message },
    })
  }

  private clearRequestToken(request: ControlRequest): void {
    if (typeof request.callerToken === 'string') request.callerToken = ''
  }

  private write(message: Record<string, unknown>): void {
    if (this.closed || this.options.output.destroyed) return
    this.options.output.write(JSON.stringify(message) + '\n')
  }
}

export function createToolRouterControlChannelFromFd(
  sessions: ToolRouterSessionManager,
  fd = 3,
): ToolRouterControlChannel {
  if (!Number.isInteger(fd) || fd < 3 || fd > 255) {
    throw new Error('Tool Router control pipe file descriptor is invalid.')
  }
  const input = createReadStream('', { fd, autoClose: false })
  const output = createWriteStream('', { fd, autoClose: false })
  return new ToolRouterControlChannel({ input, output, sessions })
}
