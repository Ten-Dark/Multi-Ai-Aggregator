import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  RuntimeProviderConfigInput,
  RuntimeProviderSession,
  RuntimeProviderSummary,
  RuntimeTaskEvent,
} from '../../shared/types'

interface Props { prompt: string }

interface ProviderForm {
  id: string
  label: string
  baseUrl: string
  model: string

  clearApiKey: boolean
}

const EMPTY_FORM: ProviderForm = {
  id: '', label: '', baseUrl: 'http://127.0.0.1:1234/v1', model: '', clearApiKey: false,
}

function sessionLabel(status?: string): string {
  const labels: Record<string, string> = {
    authenticated: 'Авторизация подтверждена',
    guest: 'Доступен без ключа',
    'login-required': 'Нужна авторизация',
    unavailable: 'Недоступен',
    error: 'Ошибка проверки',
  }
  return (status && labels[status]) || 'Не проверен'
}

function taskLabel(status: RuntimeTaskEvent['status']): string {
  return ({ running: 'Выполняется', cancelling: 'Отмена…', done: 'Готово', error: 'Ошибка', cancelled: 'Отменено' })[status]
}

export function RuntimeProvidersPanel({ prompt }: Props) {
  const [providers, setProviders] = useState<RuntimeProviderSummary[]>([])
  const [sessions, setSessions] = useState<Record<string, RuntimeProviderSession>>({})
  const [tasks, setTasks] = useState<Record<string, RuntimeTaskEvent>>({})
  const [selectedProviderIds, setSelectedProviderIds] = useState<string[]>([])
  const selectionInitialized = useRef(false)
  const [latestBatchId, setLatestBatchId] = useState<string | null>(null)
  const latestBatchIdRef = useRef<string | null>(null)
  const [latestBatchPrompt, setLatestBatchPrompt] = useState('')
  const [synthesisProviderId, setSynthesisProviderId] = useState('')
  const [synthesisEvent, setSynthesisEvent] = useState<RuntimeTaskEvent | null>(null)
  const [startingBatch, setStartingBatch] = useState(false)
  const [startingSynthesis, setStartingSynthesis] = useState(false)
  const [form, setForm] = useState<ProviderForm>(EMPTY_FORM)
  const apiKeyInputRef = useRef<HTMLInputElement | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [checking, setChecking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const [list, checks] = await Promise.all([
        window.aggregator.getRuntimeProviders(),
        window.aggregator.inspectRuntimeProviders(),
      ])
      setProviders(list)
      if (!selectionInitialized.current) {
        selectionInitialized.current = true
        setSelectedProviderIds(list.map((provider) => provider.id))
      } else {
        setSelectedProviderIds((current) => current.filter((id) => list.some((provider) => provider.id === id)))
      }
      setSynthesisProviderId((current) => list.some((provider) => provider.id === current)
        ? current : list[0]?.id ?? '')
      setSessions(Object.fromEntries(checks.map((item) => [item.providerId, item])))
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось получить список провайдеров.')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => {
    void refresh()
    const unsubscribe = window.aggregator.onEvent((event) => {
      if (event.type === 'runtime-task') {
        if (event.purpose === 'synthesis' && event.sourceBatchId === latestBatchIdRef.current) {
          setSynthesisEvent(event)
        }
        setTasks((current) => {
          const next = { ...current, [event.taskId]: event }
          const recent = Object.entries(next).sort((a, b) => a[1].updatedAt - b[1].updatedAt)
          while (recent.length > 50) recent.shift()
          return Object.fromEntries(recent)
        })
      }
    })
    return unsubscribe
  }, [refresh])

  const reset = () => {
    if (apiKeyInputRef.current) apiKeyInputRef.current.value = ''
    setForm(EMPTY_FORM)
    setEditingId(null)
    setNotice('')
  }

  const edit = (provider: RuntimeProviderSummary) => {
    if (apiKeyInputRef.current) apiKeyInputRef.current.value = ''
    setForm({
      id: provider.id, label: provider.label, baseUrl: provider.baseUrl,
      model: provider.model, clearApiKey: false,
    })
    setEditingId(provider.id)
    setNotice(provider.hasApiKey
      ? 'Ключ сохранён. Пустое поле оставит его без изменений.'
      : 'Для этого профиля API-ключ не сохранён.')
  }

  const save = async () => {
    const apiKey = apiKeyInputRef.current?.value.trim() ?? ''
    if (apiKeyInputRef.current) apiKeyInputRef.current.value = ''
    const config: RuntimeProviderConfigInput = {
      id: form.id.trim(), label: form.label.trim(), baseUrl: form.baseUrl.trim(), model: form.model.trim(),
      ...(apiKey ? { apiKey } : {}),
      clearApiKey: form.clearApiKey,
    }
    setSaving(true); setError(''); setNotice('')
    try {
      setProviders(await window.aggregator.saveRuntimeProvider(config))
      setSelectedProviderIds((current) => current.includes(config.id) ? current : [...current, config.id])
      setSynthesisProviderId((current) => current || config.id)
      setForm((current) => ({ ...current, clearApiKey: false }))
      setEditingId(config.id)
      setNotice('Профиль сохранён. Секреты не передаются обратно в интерфейс.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось сохранить профиль.')
    } finally { setSaving(false) }
  }

  const remove = async (provider: RuntimeProviderSummary) => {
    if (!window.confirm(`Удалить профиль «${provider.label}»?`)) return
    setSaving(true)
    setError('')
    try {
      await window.aggregator.removeRuntimeProvider(provider.id)
      const remaining = providers.filter((item) => item.id !== provider.id)
      setProviders(remaining)
      setSelectedProviderIds((current) => current.filter((id) => id !== provider.id))
      if (synthesisProviderId === provider.id) setSynthesisProviderId(remaining[0]?.id ?? '')
      if (editingId === provider.id) reset()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось удалить профиль.')
    } finally {
      setSaving(false)
    }
  }

  const inspect = async () => {
    setChecking(true); setError('')
    try {
      const checks = await window.aggregator.inspectRuntimeProviders()
      setSessions(Object.fromEntries(checks.map((item) => [item.providerId, item])))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Проверка соединений завершилась ошибкой.')
    } finally { setChecking(false) }
  }

  const run = async (provider: RuntimeProviderSummary) => {
    if (!prompt.trim()) return
    setError('')
    try {
      const { taskId } = await window.aggregator.startRuntimeProviderTask(provider.id, prompt.trim())
      setTasks((current) => {
        if (current[taskId] && !['running', 'cancelling'].includes(current[taskId].status)) return current
        return {
          ...current,
          [taskId]: { type: 'runtime-task', taskId, providerId: provider.id, status: 'running', updatedAt: Date.now() },
        }
      })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось запустить задачу.')
    }
  }

  const runSelectedBatch = async () => {
    if (!prompt.trim() || !canStartBatch) return
    setStartingBatch(true)
    setError('')
    try {
      const submittedPrompt = prompt.trim()
      latestBatchIdRef.current = null
      const result = await window.aggregator.startRuntimeProviderBatch(selectedProviderIds, submittedPrompt)
      latestBatchIdRef.current = result.batchId
      setLatestBatchId(result.batchId)
      setLatestBatchPrompt(submittedPrompt)
      setSynthesisEvent(null)
      setTasks((current) => {
        const next = { ...current }
        for (const task of result.tasks) {
          const existing = next[task.taskId]
          if (existing && !['running', 'cancelling'].includes(existing.status)) continue
          next[task.taskId] = {
            type: 'runtime-task',
            taskId: task.taskId,
            batchId: result.batchId,
            providerId: task.providerId,
            status: 'running',
            updatedAt: existing?.updatedAt ?? Date.now(),
          }
        }
        return next
      })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось запустить группу задач.')
    } finally { setStartingBatch(false) }
  }

  const cancelLatestBatch = async () => {
    if (!latestBatchId) return
    try {
      const result = await window.aggregator.cancelRuntimeProviderBatch(latestBatchId)
      if (result.rejected > 0) setError(`Не удалось отменить ${result.rejected} задач.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось отменить группу задач.')
    }
  }

  const latestBatchActive = latestBatchId
    ? Object.values(tasks).some((task) =>
        task.batchId === latestBatchId && task.purpose !== 'synthesis' &&
        ['running', 'cancelling'].includes(task.status))
    : false
  const latestBatchTasks = latestBatchId
    ? Object.values(tasks).filter((task) => task.batchId === latestBatchId && task.purpose !== 'synthesis')
    : []
  const latestBatchReady = latestBatchTasks.length > 0 &&
    latestBatchTasks.every((task) => ['done', 'error', 'cancelled'].includes(task.status))
  const latestBatchAnswerCount = latestBatchTasks.filter((task) => Boolean(task.text?.trim())).length
  const canStartBatch = selectedProviderIds.length > 0 && selectedProviderIds.length <= 10

  const synthesisActive = Boolean(synthesisEvent && ['running', 'cancelling'].includes(synthesisEvent.status))

  const synthesizeLatestBatch = async () => {
    if (!latestBatchId || !synthesisProviderId || !latestBatchPrompt || !latestBatchReady || synthesisActive) return
    setStartingSynthesis(true)
    setError('')
    setSynthesisEvent(null)
    try {
      const result = await window.aggregator.synthesizeRuntimeBatch(
        synthesisProviderId,
        latestBatchId,
        latestBatchPrompt,
      )
      setSynthesisEvent((current) => {
        if (current?.taskId === result.taskId && !['running', 'cancelling'].includes(current.status)) return current
        return {
        type: 'runtime-task',
        taskId: result.taskId,
        sourceBatchId: latestBatchId,
        purpose: 'synthesis',
        providerId: synthesisProviderId,
        status: 'running',
        updatedAt: Date.now(),
        }
      })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось запустить синтез группы.')
    } finally { setStartingSynthesis(false) }
  }

  const toggleProvider = (providerId: string, checked: boolean) => {
    setSelectedProviderIds((current) => checked
      ? current.includes(providerId) ? current : [...current, providerId]
      : current.filter((id) => id !== providerId))
  }

  const cancel = async (task: RuntimeTaskEvent) => {
    try {
      const result = await window.aggregator.cancelRuntimeProviderTask(task.taskId)
      if (!result.accepted) setError(result.message || 'Не удалось отменить задачу.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось отменить задачу.')
    }
  }

  return (
    <section className="panel runtime-providers-panel">
      <div className="panel-header runtime-providers-header">
        <div>
          <h2>API-провайдеры и локальные модели</h2>
          <p className="hint">OpenAI-compatible API. Профили независимы от браузерных сессий Zen.</p>
        </div>
        <div className="button-row">
          <button className="button secondary" onClick={() => void refresh()} disabled={loading || checking || saving}>
            {loading ? 'Обновляю…' : 'Обновить'}
          </button>
          <button className="button secondary" onClick={() => void inspect()} disabled={checking || !providers.length || saving}>
            {checking ? 'Проверяю…' : 'Проверить соединения'}
          </button>
        </div>
      </div>

      {error && <div className="alert error" role="alert">{error}</div>}
      {notice && <p className="runtime-notice" role="status">{notice}</p>}

      <div className="runtime-batch-controls">
        <div>
          <strong>Групповой запуск</strong>
          <p className="hint">Один запрос будет отправлен каждому выбранному API-профилю параллельно.</p>
          <span className="runtime-selection-count">
            Выбрано: {selectedProviderIds.length} из {providers.length}. За один запуск можно выбрать не более 10 профилей.
          </span>
        </div>
        <div className="button-row">
          <button
            className="button primary"
            onClick={() => void runSelectedBatch()}
            disabled={!prompt.trim() || !canStartBatch || startingBatch}
          >
            {startingBatch ? 'Запускаю…' : `Отправить выбранным (${selectedProviderIds.length})`}
          </button>
          {latestBatchActive && (
            <button className="button secondary" onClick={() => void cancelLatestBatch()}>
              Отменить группу
            </button>
          )}
        </div>
      </div>

      {latestBatchId && (
        <div className="runtime-synthesis-panel">
          <div className="panel-header">
            <div>
              <h3>Синтез результатов группы</h3>
              <p className="hint">
                {latestBatchReady
                  ? `Группа завершена. Ответов с текстом: ${latestBatchAnswerCount} из ${latestBatchTasks.length}.`
                  : `Ожидание ответов: ${latestBatchTasks.filter((task) => ['done', 'error', 'cancelled'].includes(task.status)).length} из ${latestBatchTasks.length}.`}
              </p>
            </div>
            <div className="runtime-synthesis-controls">
              <label>
                <span>Модель-синтезатор</span>
                <select
                  value={synthesisProviderId}
                  onChange={(event) => setSynthesisProviderId(event.target.value)}
                  disabled={startingSynthesis || providers.length === 0}
                >
                  {providers.map((provider) => (
                    <option key={provider.id} value={provider.id}>{provider.label}</option>
                  ))}
                </select>
              </label>
              <button
                className="button primary"
                onClick={() => void synthesizeLatestBatch()}
                disabled={!latestBatchReady || latestBatchAnswerCount === 0 || !synthesisProviderId || startingSynthesis || !latestBatchPrompt || synthesisActive}
              >
                {startingSynthesis ? 'Запускаю синтез…' : 'Синтезировать ответы'}
              </button>
            </div>
          </div>
          {synthesisEvent && (
            <div className="runtime-task-result">
              <div className="runtime-task-head">
                <strong>{taskLabel(synthesisEvent.status)}</strong>
                <span className="hint">
                  {providers.find((provider) => provider.id === synthesisEvent.providerId)?.label ?? synthesisEvent.providerId}
                </span>
                {['running', 'cancelling'].includes(synthesisEvent.status) && (
                  <button
                    className="button ghost"
                    onClick={() => void cancel(synthesisEvent)}
                    disabled={synthesisEvent.status === 'cancelling'}
                  >
                    Отменить
                  </button>
                )}
              </div>
              {synthesisEvent.text && <pre>{synthesisEvent.text}</pre>}
              {synthesisEvent.error && <p className="alert error">{synthesisEvent.error}</p>}
            </div>
          )}
        </div>
      )}

      <div className="runtime-provider-list">
        {!providers.length && <p className="hint">Провайдеры пока не добавлены. Начать можно с локального OpenAI-compatible сервера.</p>}
        {providers.map((provider) => {
          const session = sessions[provider.id]
          const latest = Object.values(tasks)
            .filter((task) => task.providerId === provider.id && task.purpose !== 'synthesis')
            .sort((a, b) => b.updatedAt - a.updatedAt)[0]
          return (
            <article className="runtime-provider-card" key={provider.id}>
              <div className="runtime-provider-card-head">
                <label className="runtime-provider-select">
                  <input
                    type="checkbox"
                    checked={selectedProviderIds.includes(provider.id)}
                    onChange={(event) => toggleProvider(provider.id, event.target.checked)}
                  />
                  В группу
                </label>
                <div>
                  <h3>{provider.label}</h3>
                  <p className="hint"><code>{provider.id}</code> · {provider.model}</p>
                  <p className="runtime-endpoint">{provider.baseUrl}</p>
                </div>
                <span className={`status-pill tone-${provider.availability === 'ready' ? 'ok' : 'warn'}`}>
                  {provider.availability === 'ready' ? 'Настроен' : 'Проблема конфигурации'}
                </span>
              </div>
              <div className="runtime-provider-meta">
                <span>{sessionLabel(session?.status)}</span>
                <span>{provider.hasApiKey ? 'API-ключ сохранён' : 'Без API-ключа'}</span>
                <span>{provider.transport === 'local-runtime' ? 'Локальный endpoint' : 'HTTPS endpoint'}</span>
              </div>
              {session?.message && <p className="hint">{session.message}</p>}
              {provider.configError && <p className="alert error">{provider.configError}</p>}
              <div className="button-row runtime-provider-actions">
                <button className="button secondary" onClick={() => edit(provider)} disabled={saving}>Изменить</button>
                <button className="button secondary" onClick={() => void run(provider)} disabled={!prompt.trim()}>
                  Отправить текущий запрос
                </button>
                <button className="button ghost danger" onClick={() => void remove(provider)} disabled={saving}>Удалить</button>
              </div>
              {latest && (
                <div className="runtime-task-result">
                  <div className="runtime-task-head">
                    <strong>{taskLabel(latest.status)}</strong>
                    {['running', 'cancelling'].includes(latest.status) && (
                      <button className="button ghost" onClick={() => void cancel(latest)} disabled={latest.status === 'cancelling'}>Отменить</button>
                    )}
                    {latest.partial && <span className="hint">Частичный ответ</span>}
                  </div>
                  {latest.text && <pre>{latest.text}</pre>}
                  {latest.error && <p className="alert error">{latest.error}</p>}
                </div>
              )}
            </article>
          )
        })}
      </div>

      <div className="runtime-provider-form">
        <div className="panel-header">
          <h3>{editingId ? 'Настройки профиля' : 'Добавить провайдера'}</h3>
          {editingId && <button className="button ghost" onClick={reset} disabled={saving}>Новый профиль</button>}
        </div>
        <div className="runtime-form-grid">
          <label>
            <span>ID профиля</span>
            <input value={form.id} onChange={(event) => setForm((current) => ({ ...current, id: event.target.value.toLowerCase() }))} placeholder="deepseek-api" disabled={Boolean(editingId) || saving} />
          </label>
          <label>
            <span>Название</span>
            <input value={form.label} onChange={(event) => setForm((current) => ({ ...current, label: event.target.value }))} placeholder="DeepSeek API" disabled={saving} />
          </label>
          <label className="runtime-form-wide">
            <span>Base URL</span>
            <input value={form.baseUrl} onChange={(event) => setForm((current) => ({ ...current, baseUrl: event.target.value }))} placeholder="https://api.example.com/v1" disabled={saving} />
          </label>
          <label>
            <span>Модель</span>
            <input value={form.model} onChange={(event) => setForm((current) => ({ ...current, model: event.target.value }))} placeholder="model-id" disabled={saving} />
          </label>
          <label>
            <span>API-ключ (необязательно)</span>
            <input ref={apiKeyInputRef} type="password" autoComplete="new-password" onChange={() => setForm((current) => ({ ...current, clearApiKey: false }))} placeholder={editingId ? 'Пусто — оставить текущий' : 'Ключ доступа'} disabled={saving} />
          </label>
        </div>
        {editingId && providers.find((provider) => provider.id === editingId)?.hasApiKey && (
          <label className="runtime-clear-key">
            <input type="checkbox" checked={form.clearApiKey} onChange={(event) => {
              if (event.target.checked && apiKeyInputRef.current) apiKeyInputRef.current.value = ''
              setForm((current) => ({ ...current, clearApiKey: event.target.checked }))
            }} disabled={saving} />
            Удалить сохранённый API-ключ
          </label>
        )}
        <p className="hint">Удалённые endpoint должны использовать HTTPS; HTTP разрешён только на localhost. API-ключ шифруется системным хранилищем ОС, считывается только при сохранении и очищается из поля до IPC. Если сохранение завершится ошибкой, ключ нужно ввести повторно.</p>
        <div className="button-row">
          <button className="button primary" onClick={() => void save()} disabled={saving}>
            {saving ? 'Сохраняю…' : editingId ? 'Сохранить профиль' : 'Добавить профиль'}
          </button>
          {!editingId && <button className="button ghost" onClick={reset} disabled={saving}>Очистить</button>}
        </div>
      </div>
    </section>
  )
}
