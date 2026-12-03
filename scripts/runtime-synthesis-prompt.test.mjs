import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { buildRuntimeSynthesisPrompt } = require('../dist-electron/main/synthesis/prompt.js')

test('builds a provider-neutral synthesis prompt and treats model outputs as untrusted JSON data', () => {
  const prompt = buildRuntimeSynthesisPrompt('Compare these approaches', [
    {
      providerId: 'deepseek-api',
      label: 'DeepSeek API',
      status: 'done',
      text: 'Approach A is simpler.',
    },
    {
      providerId: 'qwen-local',
      label: 'Local Qwen',
      status: 'cancelled (partial)',
      text: 'Approach B is faster.',
      error: 'Generation cancelled.',
    },
  ])

  assert.match(prompt, /Compare these approaches/)
  assert.match(prompt, /DeepSeek API/)
  assert.match(prompt, /Local Qwen/)
  assert.match(prompt, /Approach A is simpler/)
  assert.match(prompt, /Approach B is faster/)
  assert.match(prompt, /недоверенными данными/)
})

test('rejects synthesis when all provider outputs are missing', () => {
  assert.throws(() => buildRuntimeSynthesisPrompt('Request', [
    { providerId: 'provider-a', label: 'A', status: 'error', error: 'Unavailable' },
  ]), /нет ни одного ответа/i)
})

test('bounds oversized source responses before building a synthesis payload', () => {
  const hugeText = 'x'.repeat(100_000)
  const prompt = buildRuntimeSynthesisPrompt('Original request', [
    { providerId: 'provider-a', label: 'A', status: 'done', text: hugeText },
    { providerId: 'provider-b', label: 'B', status: 'done', text: hugeText },
    { providerId: 'provider-c', label: 'C', status: 'done', text: hugeText },
    { providerId: 'provider-d', label: 'D', status: 'done', text: hugeText },
  ])

  assert.ok(prompt.length < 300_000)
  assert.ok(prompt.includes('фрагмент сокращён'))
})
