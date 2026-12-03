import { app, clipboard, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { MODEL_IDS, type ModelId, type SynthesisRequest } from '../shared/types.js'
import { getMainWindow } from './window.js'
import type { ZenBridge } from './zen/bridge.js'
import type { BrowserDiscoveryService } from './browser/browser-discovery.js'
import { isTaskId } from './zen/protocol.js'
import { isTrustedIpcSender } from './ipc-security.js'
import type { RuntimeProviderConfigInput } from '../shared/types.js'
import type { ProviderService } from './providers/provider-service.js'

const MAX_PROMPT_CHARS = 300_000
const MAX_COPY_CHARS = 2_000_000
const MAX_SYNTHESIS_INPUT_CHARS = 280_000
const MAX_SYNTHESIS_ANSWERS = 3
const MAX_SYNTHESIS_ERROR_CHARS = 2_000

function assertTrustedSender(event: IpcMainInvokeEvent): void {
  const window = getMainWindow()
  const frame = event.senderFrame

  if (
    !window ||
    window.isDestroyed() ||
    !isTrustedIpcSender({
      senderMatchesWindow: event.sender === window.webContents,
      frameExists: Boolean(frame),
      isMainFrame: Boolean(frame && frame.parent === null),
      frameUrl: frame?.url ?? '',
      currentUrl: window.webContents.getURL(),
      isPackaged: app.isPackaged,
    })
  ) {
    throw new Error('Недоверенный источник IPC-вызова.')
  }
}


function assertModel(value: unknown): asserts value is ModelId {
  if (typeof value !== 'string' || !MODEL_IDS.includes(value as ModelId)) {
    throw new Error('Неизвестная модель.')
  }
}

function assertPrompt(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('Запрос пуст.')
  }
  if (value.length > MAX_PROMPT_CHARS) {
    throw new Error(`Запрос слишком длинный (максимум ${MAX_PROMPT_CHARS.toLocaleString('ru-RU')} символов).`)
  }
}

function validateSynthesisRequest(value: unknown): SynthesisRequest {
  if (!value || typeof value !== 'object') throw new Error('Некорректный запрос синтеза.')

  const request = value as Record<string, unknown>
  assertModel(request.model)
  assertPrompt(request.prompt)

  if (!Array.isArray(request.answers) || request.answers.length === 0) {
    throw new Error('Не переданы ответы для синтеза.')
  }
  if (request.answers.length > MAX_SYNTHESIS_ANSWERS) {
    throw new Error('Слишком много ответов для синтеза.')
  }

  const seenModels = new Set<ModelId>()
  let totalChars = request.prompt.length
  const answers = request.answers.map((rawAnswer) => {
    if (!rawAnswer || typeof rawAnswer !== 'object') {
      throw new Error('Некорректный ответ модели.')
    }

    const answer = rawAnswer as Record<string, unknown>
    assertModel(answer.model)
    if (seenModels.has(answer.model)) throw new Error('Повторяющаяся модель в ответах.')
    seenModels.add(answer.model)

    if (answer.text !== undefined && typeof answer.text !== 'string') {
      throw new Error('Некорректный текст ответа.')
    }
    if (answer.error !== undefined && typeof answer.error !== 'string') {
      throw new Error('Некорректное описание ошибки.')
    }
    if (typeof answer.error === 'string' && answer.error.length > MAX_SYNTHESIS_ERROR_CHARS) {
      throw new Error('Описание ошибки модели слишком длинное.')
    }

    totalChars += (typeof answer.text === 'string' ? answer.text.length : 0)
    totalChars += (typeof answer.error === 'string' ? answer.error.length : 0)

    return {
      model: answer.model,
      text: answer.text as string | undefined,
      error: answer.error as string | undefined,
    }
  })

  if (totalChars > MAX_SYNTHESIS_INPUT_CHARS) {
    throw new Error('Суммарный объём данных для синтеза слишком велик.')
  }

  return { model: request.model, prompt: request.prompt, answers }
}

export function registerAggregatorIpc(
  getBridge: () => ZenBridge,
  browserDiscovery: BrowserDiscoveryService,
  providerService: ProviderService,
): void {
  ipcMain.handle('aggregator:getRuntimeProviders', async (event) => {
    assertTrustedSender(event)
    return providerService.list()
  })

  ipcMain.handle('aggregator:inspectRuntimeProviders', async (event) => {
    assertTrustedSender(event)
    return providerService.inspect()
  })

  ipcMain.handle('aggregator:saveRuntimeProvider', async (event, config: unknown) => {
    assertTrustedSender(event)
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      throw new Error('Некорректная конфигурация провайдера.')
    }
    return providerService.save(config as RuntimeProviderConfigInput)
  })

  ipcMain.handle('aggregator:removeRuntimeProvider', async (event, providerId: unknown) => {
    assertTrustedSender(event)
    if (typeof providerId !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(providerId)) {
      throw new Error('Некорректный ID провайдера.')
    }
    await providerService.remove(providerId)
  })

  ipcMain.handle('aggregator:startRuntimeProviderTask', async (event, providerId: unknown, prompt: unknown) => {
    assertTrustedSender(event)
    if (typeof providerId !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(providerId)) {
      throw new Error('Некорректный ID провайдера.')
    }
    assertPrompt(prompt)
    return providerService.startTask(providerId, prompt)
  })

  ipcMain.handle('aggregator:startRuntimeProviderBatch', async (event, providerIds: unknown, prompt: unknown) => {
    assertTrustedSender(event)
    if (!Array.isArray(providerIds) || providerIds.length < 1 || providerIds.length > 20 ||
        providerIds.some((providerId) => typeof providerId !== 'string')) {
      throw new Error('Некорректный список API-провайдеров.')
    }
    assertPrompt(prompt)
    return providerService.startBatch(providerIds, prompt)
  })

  ipcMain.handle('aggregator:cancelRuntimeProviderBatch', async (event, batchId: unknown) => {
    assertTrustedSender(event)
    if (!isTaskId(batchId)) throw new Error('Некорректный идентификатор группы задач.')
    return providerService.cancelBatch(batchId)
  })

  ipcMain.handle('aggregator:synthesizeRuntimeBatch', async (event, providerId: unknown, batchId: unknown, originalPrompt: unknown) => {
    assertTrustedSender(event)
    if (typeof providerId !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(providerId)) {
      throw new Error('Некорректный ID провайдера синтеза.')
    }
    if (!isTaskId(batchId)) throw new Error('Некорректный идентификатор группы задач.')
    assertPrompt(originalPrompt)
    return providerService.synthesizeBatch(providerId, batchId, originalPrompt)
  })

  ipcMain.handle('aggregator:cancelRuntimeProviderTask', async (event, taskId: unknown) => {
    assertTrustedSender(event)
    if (!isTaskId(taskId)) throw new Error('Некорректный идентификатор задачи.')
    return providerService.cancelTask(taskId)
  })

  ipcMain.handle('aggregator:getBrowserDiscovery', async (event) => {
    assertTrustedSender(event)
    return browserDiscovery.discover()
  })

  ipcMain.handle('aggregator:getBrowserInfo', async (event) => {
    assertTrustedSender(event)
    return getBridge().getBrowserInfo()
  })

  ipcMain.handle('aggregator:getZenConnection', async (event) => {
    assertTrustedSender(event)
    return getBridge().getZenConnection()
  })

  ipcMain.handle('aggregator:setActiveConnector', async (event, instanceId: unknown) => {
    assertTrustedSender(event)
    if (typeof instanceId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(instanceId)) {
      throw new Error('Некорректный идентификатор профиля браузера.')
    }
    return getBridge().setActiveConnector(instanceId)
  })

  ipcMain.handle('aggregator:setProviderConnector', async (event, model: unknown, instanceId: unknown) => {
    assertTrustedSender(event)
    assertModel(model)
    if (instanceId !== null && (typeof instanceId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(instanceId))) {
      throw new Error('Некорректный идентификатор профиля браузера.')
    }
    return getBridge().setProviderConnector(model, instanceId as string | null)
  })

  ipcMain.handle('aggregator:launchBrowser', async (event) => {
    assertTrustedSender(event)
    return getBridge().openBrowser()
  })

  ipcMain.handle('aggregator:checkSessions', async (event) => {
    assertTrustedSender(event)
    return getBridge().checkSessions()
  })

  ipcMain.handle('aggregator:focusModel', async (event, model: unknown) => {
    assertTrustedSender(event)
    assertModel(model)
    await getBridge().focusModel(model)
  })

  ipcMain.handle('aggregator:sendAll', async (event, prompt: unknown) => {
    assertTrustedSender(event)
    assertPrompt(prompt)
    return getBridge().sendAll(prompt)
  })

  ipcMain.handle('aggregator:sendOne', async (event, model: unknown, prompt: unknown) => {
    assertTrustedSender(event)
    assertModel(model)
    assertPrompt(prompt)
    return getBridge().sendOne(model, prompt)
  })

  ipcMain.handle('aggregator:cancelTask', async (event, taskId: unknown) => {
    assertTrustedSender(event)
    if (!isTaskId(taskId)) throw new Error('Некорректный идентификатор задачи.')
    return getBridge().cancelTask(taskId)
  })

  ipcMain.handle('aggregator:cancelBatch', async (event, batchId: unknown) => {
    assertTrustedSender(event)
    if (!isTaskId(batchId)) throw new Error('Некорректный идентификатор группы задач.')
    return getBridge().cancelBatch(batchId)
  })

  ipcMain.handle('aggregator:synthesize', async (event, request: unknown) => {
    assertTrustedSender(event)
    return getBridge().synthesize(validateSynthesisRequest(request))
  })

  ipcMain.handle('aggregator:copyText', async (event, text: unknown) => {
    assertTrustedSender(event)
    if (typeof text !== 'string') throw new Error('Некорректный текст для копирования.')
    clipboard.writeText(text.slice(0, MAX_COPY_CHARS))
  })

  ipcMain.handle('app:getVersion', async (event) => {
    assertTrustedSender(event)
    return app.getVersion()
  })
}
