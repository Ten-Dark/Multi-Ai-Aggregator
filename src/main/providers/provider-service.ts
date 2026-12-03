import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { OpenAICompatibleProviderAdapter } from './openai-compatible-adapter.js'
import { ProviderRuntime, type ProviderResponse } from './provider-runtime.js'
import { buildRuntimeSynthesisPrompt } from '../synthesis/prompt.js'
import type {
  RuntimeProviderConfigInput,
  RuntimeProviderSummary,
  RuntimeTaskEvent,
} from '../../shared/types.js'

interface SecureStorage {
  isEncryptionAvailable(): boolean
  encryptString(value: string): Buffer
  decryptString(value: Buffer): string
}

interface StoredProviderConfig {
  id: string
  label: string
  baseUrl: string
  model: string
  encryptedApiKey?: string
}

interface ActiveRuntimeTask {
  providerId: string
  status: 'running' | 'cancelling'
  batchId?: string
  purpose: 'answer' | 'synthesis'
  sourceBatchId?: string
}

const MAX_PROVIDERS = 20
const MAX_ACTIVE_TASKS = 10
const MAX_PROMPT_CHARS = 300_000
const PROVIDER_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/

function validateConfig(input: RuntimeProviderConfigInput): RuntimeProviderConfigInput {
  if (!input || typeof input !== 'object') throw new Error('Некорректная конфигурация провайдера.')
  if (typeof input.id !== 'string' || !PROVIDER_ID_PATTERN.test(input.id.trim())) {
    throw new Error('ID провайдера должен быть уникальным идентификатором в нижнем регистре.')
  }
  if (typeof input.label !== 'string' || !input.label.trim() || input.label.length > 80) {
    throw new Error('Название провайдера обязательно и должно быть короче 80 символов.')
  }
  if (typeof input.model !== 'string' || !input.model.trim() || input.model.length > 160) {
    throw new Error('Укажите корректный идентификатор модели.')
  }
  if (typeof input.baseUrl !== 'string' || input.baseUrl.length > 2048) {
    throw new Error('Укажите корректный адрес API.')
  }

  let endpoint: URL
  try {
    endpoint = new URL(input.baseUrl.trim())
  } catch {
    throw new Error('Адрес API должен быть абсолютным URL.')
  }
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('URL не должен содержать логин, пароль, query-параметры или fragment.')
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)
  if (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && loopback)) {
    throw new Error('Для удалённых провайдеров разрешён только HTTPS; HTTP доступен только на localhost.')
  }
  if (input.apiKey !== undefined && (typeof input.apiKey !== 'string' || input.apiKey.length > 4096)) {
    throw new Error('API-ключ имеет недопустимый формат или длину.')
  }
  if (input.clearApiKey !== undefined && typeof input.clearApiKey !== 'boolean') {
    throw new Error('Некорректный флаг удаления API-ключа.')
  }

  return {
    id: input.id.trim(),
    label: input.label.trim(),
    baseUrl: endpoint.toString().replace(/\/$/, ''),
    model: input.model.trim(),
    apiKey: input.apiKey?.trim() || undefined,
    clearApiKey: input.clearApiKey === true,
  }
}

function safeError(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 1000) : 'Не удалось выполнить операцию провайдера.'
}

export class ProviderService {
  private readonly runtime = new ProviderRuntime()
  private readonly configs = new Map<string, { stored: StoredProviderConfig; configError?: string }>()
  private readonly apiKeys = new Map<string, string>()
  private readonly activeTasks = new Map<string, ActiveRuntimeTask>()
  private readonly completedTasks = new Map<string, RuntimeTaskEvent>()
  private initialized = false
  private mutationQueue: Promise<void> = Promise.resolve()

  constructor(
    private readonly filePath: string,
    private readonly secureStorage: SecureStorage,
    private readonly emit: (event: RuntimeTaskEvent) => void,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async initialize(): Promise<void> {
    if (this.initialized) return

    let parsed: unknown
    try {
      parsed = JSON.parse(await fs.readFile(this.filePath, 'utf8'))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        this.initialized = true
        return
      }
      throw new Error('Не удалось прочитать локальную конфигурацию провайдеров. Исходный файл сохранён без изменений.')
    }

    if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { providers?: unknown }).providers)) {
      throw new Error('Файл конфигурации провайдеров имеет неверный формат. Исходный файл сохранён без изменений.')
    }

    const providers = (parsed as { providers: unknown[] }).providers
    if (providers.length > MAX_PROVIDERS) throw new Error('В конфигурации слишком много провайдеров.')

    const storedProviders = providers.map((raw) => this.validateStoredConfig(raw))
    const providerIds = new Set<string>()
    for (const stored of storedProviders) {
      if (providerIds.has(stored.id)) throw new Error('В конфигурации обнаружены повторяющиеся ID провайдеров.')
      providerIds.add(stored.id)
    }

    for (const stored of storedProviders) {
      let apiKey: string | undefined
      let configError: string | undefined
      if (stored.encryptedApiKey) {
        try {
          if (!this.secureStorage.isEncryptionAvailable()) {
            throw new Error('Защищённое хранилище ключей недоступно в этой системе.')
          }
          apiKey = this.secureStorage.decryptString(Buffer.from(stored.encryptedApiKey, 'base64'))
          this.apiKeys.set(stored.id, apiKey)
        } catch {
          configError = 'Не удалось расшифровать API-ключ в системном хранилище.'
        }
      }

      this.configs.set(stored.id, { stored, configError })
      if (!configError) this.registerAdapter(stored, apiKey)
    }

    this.initialized = true
  }

  async list(): Promise<RuntimeProviderSummary[]> {
    this.assertInitialized()
    const capabilities = new Map(this.runtime.listCapabilities().map((item) => [item.id, item]))
    return [...this.configs.values()].map(({ stored, configError }) => {
      const capability = capabilities.get(stored.id)
      return {
        id: stored.id,
        label: stored.label,
        baseUrl: stored.baseUrl,
        model: stored.model,
        hasApiKey: Boolean(stored.encryptedApiKey),
        availability: configError ? 'degraded' : capability?.availability ?? 'degraded',
        transport: capability?.transport ?? 'official-api',
        supportsStreaming: capability?.supportsStreaming ?? true,
        supportsCancellation: capability?.supportsCancellation ?? true,
        configError,
      }
    })
  }

  async inspect(): Promise<Array<{ providerId: string; status: string; checkedAt: number; message?: string }>> {
    this.assertInitialized()
    return this.runtime.inspectSessions()
  }

  async save(input: RuntimeProviderConfigInput): Promise<RuntimeProviderSummary[]> {
    this.assertInitialized()
    const config = validateConfig(input)

    return this.enqueueMutation(async () => {
      const previousEntry = this.configs.get(config.id)
      const previous = previousEntry?.stored
      if ([...this.activeTasks.values()].some((task) => task.providerId === config.id)) {
        throw new Error('Нельзя изменять профиль, пока у него выполняются задачи. Сначала дождитесь завершения или отмените их.')
      }
      if (!previous && this.configs.size >= MAX_PROVIDERS) {
        throw new Error('Достигнут лимит в 20 провайдеров.')
      }

      const existingApiKey = this.apiKeys.get(config.id)
      if (!config.apiKey && !config.clearApiKey && previous?.encryptedApiKey && !existingApiKey) {
        throw new Error('Сохранённый ключ недоступен. Введите его заново или удалите ключ из профиля.')
      }
      let encryptedApiKey = config.clearApiKey ? undefined : previous?.encryptedApiKey
      if (config.apiKey) {
        if (!this.secureStorage.isEncryptionAvailable()) {
          throw new Error('Системное защищённое хранилище недоступно. API-ключ не был сохранён.')
        }
        encryptedApiKey = this.secureStorage.encryptString(config.apiKey).toString('base64')
      }

      const stored: StoredProviderConfig = {
        id: config.id,
        label: config.label,
        baseUrl: config.baseUrl,
        model: config.model,
        ...(encryptedApiKey ? { encryptedApiKey } : {}),
      }
      const nextProviders = [...this.configs.values()]
        .map(({ stored: current }) => current)
        .filter((current) => current.id !== config.id)
      nextProviders.push(stored)

      const wasRegistered = Boolean(this.runtime.get(config.id))
      if (wasRegistered) await this.runtime.unregister(config.id)
      try {
        await this.persist(nextProviders)
      } catch (error) {
        if (wasRegistered && previousEntry && !previousEntry.configError) {
          this.registerAdapter(previousEntry.stored, existingApiKey)
        }
        throw error
      }

      this.configs.set(config.id, { stored })
      if (config.clearApiKey) this.apiKeys.delete(config.id)
      else if (config.apiKey) this.apiKeys.set(config.id, config.apiKey)
      this.registerAdapter(stored, this.apiKeys.get(config.id))
      return this.list()
    })
  }

  async remove(providerId: string): Promise<void> {
    this.assertInitialized()

    return this.enqueueMutation(async () => {
      if (!PROVIDER_ID_PATTERN.test(providerId)) throw new Error('Некорректный ID провайдера.')
      if (!this.configs.has(providerId)) return
      if ([...this.activeTasks.values()].some((task) => task.providerId === providerId)) {
        throw new Error('Нельзя удалить профиль, пока у него выполняются задачи. Сначала дождитесь завершения или отмените их.')
      }

      const previous = this.configs.get(providerId)
      const apiKey = this.apiKeys.get(providerId)
      const wasRegistered = Boolean(this.runtime.get(providerId))
      if (wasRegistered) await this.runtime.unregister(providerId)

      const nextProviders = [...this.configs.values()]
        .map(({ stored }) => stored)
        .filter((stored) => stored.id !== providerId)
      try {
        await this.persist(nextProviders)
      } catch (error) {
        if (wasRegistered && previous && !previous.configError) this.registerAdapter(previous.stored, apiKey)
        throw error
      }

      this.configs.delete(providerId)
      this.apiKeys.delete(providerId)
    })
  }

  startTask(providerId: string, prompt: string): { taskId: string } {
    this.assertInitialized()
    return { taskId: this.startTaskInternal(providerId, prompt) }
  }

  startBatch(providerIds: string[], prompt: string): {
    batchId: string
    tasks: Array<{ providerId: string; taskId: string }>
  } {
    this.assertInitialized()
    if (!Array.isArray(providerIds) || providerIds.length === 0 || providerIds.length > MAX_PROVIDERS) {
      throw new Error('Выберите от одного до 20 API-провайдеров.')
    }
    const uniqueIds = [...new Set(providerIds)]
    if (uniqueIds.length !== providerIds.length) throw new Error('Список провайдеров содержит дубликаты.')
    for (const providerId of uniqueIds) {
      if (typeof providerId !== 'string' || !PROVIDER_ID_PATTERN.test(providerId) || !this.runtime.get(providerId)) {
        throw new Error('Один или несколько выбранных провайдеров недоступны.')
      }
    }
    if (this.activeTasks.size + uniqueIds.length > MAX_ACTIVE_TASKS) {
      throw new Error(`Лимит параллельных задач — ${MAX_ACTIVE_TASKS}. Сейчас активно: ${this.activeTasks.size}.`)
    }
    this.validatePrompt(prompt)

    const batchId = randomUUID()
    const tasks = uniqueIds.map((providerId) => ({
      providerId,
      taskId: this.startTaskInternal(providerId, prompt, batchId),
    }))
    return { batchId, tasks }
  }

  async cancelBatch(batchId: string): Promise<{ accepted: number; rejected: number }> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(batchId)) {
      throw new Error('Некорректный идентификатор группы задач.')
    }
    const taskIds = [...this.activeTasks.entries()]
      .filter(([, task]) => task.batchId === batchId)
      .map(([taskId]) => taskId)
    if (!taskIds.length) return { accepted: 0, rejected: 0 }

    const outcomes = await Promise.all(taskIds.map((taskId) => this.cancelTask(taskId)))
    return {
      accepted: outcomes.filter((outcome) => outcome.accepted).length,
      rejected: outcomes.filter((outcome) => !outcome.accepted).length,
    }
  }

  async cancelTask(taskId: string): Promise<{ accepted: boolean; confirmed: boolean; message?: string }> {
    const active = this.activeTasks.get(taskId)
    if (!active) return { accepted: false, confirmed: false, message: 'Задача уже завершена или не найдена.' }
    active.status = 'cancelling'
    const result = await this.runtime.cancelTask(taskId)
    if (result.accepted) {
      this.emit({
        type: 'runtime-task',
        taskId,
        ...(active.batchId ? { batchId: active.batchId } : {}),
        ...(active.sourceBatchId ? { sourceBatchId: active.sourceBatchId } : {}),
        purpose: active.purpose,
        providerId: active.providerId,
        status: 'cancelling',
        updatedAt: Date.now(),
      })
    } else {
      active.status = 'running'
    }
    return result
  }

  async dispose(): Promise<void> {
    await this.mutationQueue
    await this.runtime.dispose()
    this.activeTasks.clear()
    this.completedTasks.clear()
    this.apiKeys.clear()
    this.configs.clear()
  }

  private validatePrompt(prompt: string): void {
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > MAX_PROMPT_CHARS) {
      throw new Error('Запрос пуст или превышает допустимую длину.')
    }
  }

  synthesizeBatch(providerId: string, batchId: string, originalPrompt: string): { taskId: string } {
    this.assertInitialized()
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(batchId)) {
      throw new Error('Некорректный идентификатор группы задач.')
    }
    if (!this.runtime.get(providerId)) throw new Error('Провайдер синтеза не зарегистрирован или недоступен.')
    this.validatePrompt(originalPrompt)

    const batchResults = [...this.completedTasks.values()]
      .filter((task) => task.batchId === batchId && task.purpose !== 'synthesis')
    if (!batchResults.length) throw new Error('Нет завершённых ответов для указанной группы.')

    const answers = batchResults.map((task) => ({
      providerId: task.providerId,
      label: this.configs.get(task.providerId)?.stored.label ?? task.providerId,
      status: task.status + (task.partial ? ' (partial)' : ''),
      text: task.text,
      error: task.error,
    }))
    const synthesisPrompt = buildRuntimeSynthesisPrompt(originalPrompt, answers)
    if (synthesisPrompt.length > MAX_PROMPT_CHARS) {
      throw new Error('Суммарный контекст для синтеза превышает допустимый размер.')
    }

    const taskId = this.startTaskInternal(providerId, synthesisPrompt, undefined, 'synthesis', batchId)
    return { taskId }
  }

  private startTaskInternal(
    providerId: string,
    prompt: string,
    batchId?: string,
    purpose: 'answer' | 'synthesis' = 'answer',
    sourceBatchId?: string,
  ): string {
    if (!this.runtime.get(providerId)) throw new Error('Провайдер не зарегистрирован или недоступен.')
    this.validatePrompt(prompt)
    if (this.activeTasks.size >= MAX_ACTIVE_TASKS) {
      throw new Error('Достигнут лимит параллельных задач провайдеров.')
    }

    const taskId = randomUUID()
    this.activeTasks.set(taskId, { providerId, status: 'running', batchId, purpose, sourceBatchId })
    this.emit({
      type: 'runtime-task',
      taskId,
      ...(batchId ? { batchId } : {}),
      ...(sourceBatchId ? { sourceBatchId } : {}),
      purpose,
      providerId,
      status: 'running',
      updatedAt: Date.now(),
    })
    void this.executeTask(providerId, taskId, prompt, batchId, purpose, sourceBatchId)
    return taskId
  }

  private rememberCompletedTask(event: RuntimeTaskEvent): void {
    this.completedTasks.set(event.taskId, event)
    while (this.completedTasks.size > 100) {
      const oldest = this.completedTasks.keys().next().value
      if (!oldest) break
      this.completedTasks.delete(oldest)
    }
  }

  private async executeTask(
    providerId: string,
    taskId: string,
    prompt: string,
    batchId?: string,
    purpose: 'answer' | 'synthesis' = 'answer',
    sourceBatchId?: string,
  ): Promise<void> {
    try {
      const response = await this.runtime.runTask(providerId, taskId, prompt)
      const wasCancelled = /cancel/i.test(response.message ?? '')
      const status = response.complete ? 'done' : wasCancelled ? 'cancelled' : 'error'
      const event: RuntimeTaskEvent = {
        type: 'runtime-task',
        taskId,
        ...(batchId ? { batchId } : {}),
        ...(sourceBatchId ? { sourceBatchId } : {}),
        purpose,
        providerId,
        status,
        text: response.text,
        error: response.message,
        partial: response.partial,
        updatedAt: Date.now(),
      }
      this.rememberCompletedTask(event)
      this.emit(event)
    } catch (error) {
      const event: RuntimeTaskEvent = {
        type: 'runtime-task',
        taskId,
        ...(batchId ? { batchId } : {}),
        ...(sourceBatchId ? { sourceBatchId } : {}),
        purpose,
        providerId,
        status: 'error',
        error: safeError(error),
        updatedAt: Date.now(),
      }
      this.rememberCompletedTask(event)
      this.emit(event)
    } finally {
      this.activeTasks.delete(taskId)
    }
  }

  private registerAdapter(stored: StoredProviderConfig, apiKey?: string): void {
    this.runtime.register(new OpenAICompatibleProviderAdapter({
      id: stored.id,
      label: stored.label,
      baseUrl: stored.baseUrl,
      model: stored.model,
      apiKey,
    }, this.fetchImpl))
  }

  private validateStoredConfig(value: unknown): StoredProviderConfig {
    if (!value || typeof value !== 'object') throw new Error('Обнаружена некорректная запись провайдера.')
    const raw = value as Record<string, unknown>
    const validated = validateConfig({
      id: raw.id as string,
      label: raw.label as string,
      baseUrl: raw.baseUrl as string,
      model: raw.model as string,
    })
    if (raw.encryptedApiKey !== undefined &&
      (typeof raw.encryptedApiKey !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(raw.encryptedApiKey))) {
      throw new Error('Зашифрованный API-ключ имеет неверный формат.')
    }
    return {
      id: validated.id,
      label: validated.label,
      baseUrl: validated.baseUrl,
      model: validated.model,
      ...(typeof raw.encryptedApiKey === 'string' ? { encryptedApiKey: raw.encryptedApiKey } : {}),
    }
  }

  private enqueueMutation<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.mutationQueue.then(operation)
    this.mutationQueue = result.then(() => undefined, () => undefined)
    return result
  }

  private async persist(providers: StoredProviderConfig[]): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true })
    const temporaryPath = `${this.filePath}.${process.pid}.${randomUUID()}.tmp`
    try {
      await fs.writeFile(
        temporaryPath,
        JSON.stringify({ version: 1, providers }, null, 2),
        { encoding: 'utf8', mode: 0o600, flag: 'wx' },
      )
      await fs.rename(temporaryPath, this.filePath)
    } catch (error) {
      await fs.rm(temporaryPath, { force: true }).catch(() => undefined)
      throw error
    }
  }

  private assertInitialized(): void {
    if (!this.initialized) throw new Error('Сервис провайдеров ещё не инициализирован.')
  }
}
