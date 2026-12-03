export type ProviderTransport = 'official-api' | 'browser-ui' | 'desktop' | 'local-runtime'

export type ProviderAvailability = 'ready' | 'not-configured' | 'unsupported' | 'degraded'

export type ProviderSessionStatus =
  | 'unknown' | 'checking' | 'authenticated' | 'guest' | 'login-required'
  | 'manual-action' | 'blocked' | 'rate-limited' | 'unavailable' | 'error'

export interface ProviderCapabilities {
  id: string
  label: string
  transport: ProviderTransport
  availability: ProviderAvailability
  supportsStreaming: boolean
  supportsCancellation: boolean
  limitations: string[]
}

export interface ProviderSession {
  providerId: string
  status: ProviderSessionStatus
  checkedAt: number
  message?: string
}

export interface ProviderTask {
  taskId: string
  prompt: string
  signal?: AbortSignal
}

export interface ProviderSubmission {
  accepted: boolean
  externalTaskId?: string
  message?: string
}

export interface ProviderResponse {
  text: string
  complete: boolean
  partial?: boolean
  message?: string
}

export interface ProviderCancelResult {
  accepted: boolean
  confirmed: boolean
  message?: string
}

/** Adapters must use documented, permitted transports and keep secrets out of renderer state and logs. */
export interface ProviderAdapter {
  getCapabilities(): ProviderCapabilities
  inspectSession(): Promise<ProviderSession>
  submit(task: ProviderTask): Promise<ProviderSubmission>
  collect(task: ProviderTask, submission: ProviderSubmission): Promise<ProviderResponse>
  cancel(taskId: string): Promise<ProviderCancelResult>
  dispose(): Promise<void>
}

export class ProviderRuntime {
  private readonly adapters = new Map<string, ProviderAdapter>()
  private readonly activeTasks = new Map<string, { providerId: string; adapter: ProviderAdapter }>()
  private disposed = false

  register(adapter: ProviderAdapter): void {
    this.assertActive()
    const capabilities = adapter.getCapabilities()
    const id = capabilities.id.trim()

    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(id)) {
      throw new Error('Provider id must be a stable lowercase identifier.')
    }
    if (this.adapters.has(id)) throw new Error(`Provider "${id}" is already registered.`)
    if (!capabilities.label.trim()) throw new Error('Provider label is required.')

    this.adapters.set(id, adapter)
  }

  get(providerId: string): ProviderAdapter | undefined {
    this.assertActive()
    return this.adapters.get(providerId)
  }

  listCapabilities(): ProviderCapabilities[] {
    this.assertActive()
    return [...this.adapters.values()].map((adapter) => {
      const capabilities = adapter.getCapabilities()
      return { ...capabilities, limitations: [...capabilities.limitations] }
    })
  }

  async inspectSessions(): Promise<ProviderSession[]> {
    this.assertActive()
    return Promise.all([...this.adapters.values()].map(async (adapter) => {
      const session = await adapter.inspectSession()
      if (session.providerId !== adapter.getCapabilities().id) {
        throw new Error('Provider session identity does not match its adapter.')
      }
      return session
    }))
  }

  async runTask(providerId: string, taskId: string, prompt: string): Promise<ProviderResponse> {
    this.assertActive()
    const adapter = this.adapters.get(providerId)
    if (!adapter) throw new Error('Provider is not registered.')
    if (this.activeTasks.has(taskId)) throw new Error('A task with this ID is already active.')

    const task = { taskId, prompt }
    this.activeTasks.set(taskId, { providerId, adapter })
    try {
      const submission = await adapter.submit(task)
      if (!submission.accepted) {
        return { text: '', complete: false, message: submission.message || 'Provider rejected the task.' }
      }
      return await adapter.collect(task, submission)
    } finally {
      this.activeTasks.delete(taskId)
    }
  }

  async cancelTask(taskId: string): Promise<ProviderCancelResult> {
    this.assertActive()
    const active = this.activeTasks.get(taskId)
    if (!active) return { accepted: false, confirmed: false, message: 'Task is not active.' }
    return active.adapter.cancel(taskId)
  }

  async unregister(providerId: string): Promise<boolean> {
    this.assertActive()
    const adapter = this.adapters.get(providerId)
    if (!adapter) return false
    this.adapters.delete(providerId)
    await adapter.dispose()
    return true
  }

  async dispose(): Promise<void> {
    if (this.disposed) return
    this.disposed = true
    const adapters = [...this.adapters.values()]
    this.adapters.clear()
    const results = await Promise.allSettled(adapters.map((adapter) => adapter.dispose()))
    const failures = results.filter((result) => result.status === 'rejected')
    if (failures.length > 0) {
      throw new AggregateError(
        failures.map((failure) => failure.reason),
        'One or more provider adapters failed to dispose.',
      )
    }
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('Provider runtime has been disposed.')
  }
}
