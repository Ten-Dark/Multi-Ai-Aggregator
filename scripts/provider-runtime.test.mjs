import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { ProviderRuntime } = require('../dist-electron/main/providers/provider-runtime.js')

function adapter(id = 'sample', overrides = {}) {
  let disposeCount = 0
  return {
    getCapabilities: () => ({
      id, label: id, transport: 'official-api', availability: 'ready',
      supportsStreaming: true, supportsCancellation: true, limitations: [],
      ...overrides,
    }),
    inspectSession: async () => ({ providerId: id, status: 'authenticated', checkedAt: 123 }),
    submit: async () => ({ accepted: true }),
    collect: async () => ({ text: 'answer', complete: true }),
    cancel: async () => ({ accepted: true, confirmed: true }),
    dispose: async () => { disposeCount += 1 },
    getDisposeCount: () => disposeCount,
  }
}

test('registers adapters and returns defensive capability snapshots', () => {
  const runtime = new ProviderRuntime()
  runtime.register(adapter('deepseek', { limitations: ['prepaid API route'] }))
  const capabilities = runtime.listCapabilities()
  assert.equal(capabilities[0].id, 'deepseek')
  capabilities[0].limitations.push('mutated')
  assert.deepEqual(runtime.listCapabilities()[0].limitations, ['prepaid API route'])
})

test('rejects duplicate and invalid provider identifiers', () => {
  const runtime = new ProviderRuntime()
  runtime.register(adapter('deepseek'))
  assert.throws(() => runtime.register(adapter('deepseek')), /already registered/)
  assert.throws(() => runtime.register(adapter('DeepSeek')), /lowercase identifier/)
})

test('inspects sessions and validates provider identity', async () => {
  const runtime = new ProviderRuntime()
  runtime.register(adapter('qwen'))
  assert.deepEqual(await runtime.inspectSessions(), [
    { providerId: 'qwen', status: 'authenticated', checkedAt: 123 },
  ])

  const invalid = adapter('wrong')
  invalid.inspectSession = async () => ({ providerId: 'other', status: 'authenticated', checkedAt: 123 })
  const secondRuntime = new ProviderRuntime()
  secondRuntime.register(invalid)
  await assert.rejects(secondRuntime.inspectSessions(), /identity does not match/)
})

test('unregister disposes only the selected adapter', async () => {
  const runtime = new ProviderRuntime()
  const first = adapter('first')
  const second = adapter('second')
  runtime.register(first)
  runtime.register(second)
  assert.equal(await runtime.unregister('missing'), false)
  assert.equal(await runtime.unregister('first'), true)
  assert.equal(first.getDisposeCount(), 1)
  assert.equal(second.getDisposeCount(), 0)
  assert.equal(runtime.get('first'), undefined)
})

test('dispose is idempotent and rejects subsequent operations', async () => {
  const runtime = new ProviderRuntime()
  const instance = adapter()
  runtime.register(instance)
  await runtime.dispose()
  await runtime.dispose()
  assert.equal(instance.getDisposeCount(), 1)
  assert.throws(() => runtime.listCapabilities(), /disposed/)
  assert.throws(() => runtime.register(adapter('another')), /disposed/)
})
