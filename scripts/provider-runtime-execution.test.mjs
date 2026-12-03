import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { ProviderRuntime } = require('../dist-electron/main/providers/provider-runtime.js')

test('runs a task through the selected adapter and releases its task slot', async () => {
  const runtime = new ProviderRuntime()
  const calls = []
  runtime.register({
    getCapabilities: () => ({
      id: 'qwen-api', label: 'Qwen API', transport: 'official-api', availability: 'ready',
      supportsStreaming: true, supportsCancellation: true, limitations: [],
    }),
    inspectSession: async () => ({ providerId: 'qwen-api', status: 'authenticated', checkedAt: 1 }),
    submit: async (task) => { calls.push(['submit', task.taskId, task.prompt]); return { accepted: true } },
    collect: async (_task, submission) => {
      assert.equal(submission.accepted, true)
      calls.push(['collect'])
      return { text: 'answer', complete: true }
    },
    cancel: async () => ({ accepted: true, confirmed: true }),
    dispose: async () => {},
  })

  assert.deepEqual(await runtime.runTask('qwen-api', 'task-1', 'prompt'), { text: 'answer', complete: true })
  assert.deepEqual(calls, [['submit', 'task-1', 'prompt'], ['collect']])
  assert.deepEqual(await runtime.cancelTask('task-1'), {
    accepted: false, confirmed: false, message: 'Task is not active.',
  })
  await runtime.dispose()
})

test('routes cancellation to the adapter owning the active task', async () => {
  const runtime = new ProviderRuntime()
  let releaseCollect
  const collectGate = new Promise((resolve) => { releaseCollect = resolve })
  let cancelCalls = 0

  runtime.register({
    getCapabilities: () => ({
      id: 'deepseek-api', label: 'DeepSeek API', transport: 'official-api', availability: 'ready',
      supportsStreaming: true, supportsCancellation: true, limitations: [],
    }),
    inspectSession: async () => ({ providerId: 'deepseek-api', status: 'guest', checkedAt: 1 }),
    submit: async () => ({ accepted: true }),
    collect: async () => collectGate,
    cancel: async (taskId) => {
      assert.equal(taskId, 'task-cancel')
      cancelCalls += 1
      releaseCollect({ text: 'partial', complete: false, partial: true, message: 'cancelled' })
      return { accepted: true, confirmed: true }
    },
    dispose: async () => {},
  })

  const running = runtime.runTask('deepseek-api', 'task-cancel', 'prompt')
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(await runtime.cancelTask('task-cancel'), { accepted: true, confirmed: true })
  assert.deepEqual(await running, { text: 'partial', complete: false, partial: true, message: 'cancelled' })
  assert.equal(cancelCalls, 1)
  await runtime.dispose()
})
