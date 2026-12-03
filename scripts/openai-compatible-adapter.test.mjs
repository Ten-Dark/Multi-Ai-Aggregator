import assert from 'node:assert/strict'
import http from 'node:http'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { OpenAICompatibleProviderAdapter } = require('../dist-electron/main/providers/openai-compatible-adapter.js')

async function withServer(handler, run) {
  const server = http.createServer(handler)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  try { await run('http://127.0.0.1:' + address.port + '/v1') }
  finally { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())) }
}

test('validates endpoint transport and configuration', () => {
  assert.throws(() => new OpenAICompatibleProviderAdapter({ baseUrl: 'http://example.com/v1', model: 'test' }), /localhost/)
  assert.throws(() => new OpenAICompatibleProviderAdapter({ baseUrl: 'https://user:pass@example.com/v1', model: 'test' }), /credentials/)
  assert.throws(() => new OpenAICompatibleProviderAdapter({ baseUrl: 'https://example.com/v1', model: '' }), /model is required/)
  const unconfigured = new OpenAICompatibleProviderAdapter({ baseUrl: '', model: '' })
  assert.equal(unconfigured.getCapabilities().availability, 'not-configured')
})

test('inspects endpoint availability without exposing credentials', async () => {
  await withServer((req, res) => {
    assert.equal(req.url, '/v1/models')
    assert.equal(req.headers.authorization, 'Bearer test-secret')
    res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"data":[]}')
  }, async (baseUrl) => {
    const adapter = new OpenAICompatibleProviderAdapter({ baseUrl, model: 'test-model', apiKey: 'test-secret' })
    const session = await adapter.inspectSession()
    assert.equal(session.status, 'authenticated')
    assert.equal(session.providerId, 'openai-compatible')
    assert.equal(session.message.includes('test-secret'), false)
    await adapter.dispose()
  })
})

test('submits OpenAI-compatible streaming request and collects SSE deltas', async () => {
  await withServer((req, res) => {
    assert.equal(req.method, 'POST')
    assert.equal(req.url, '/v1/chat/completions')
    assert.equal(req.headers.authorization, 'Bearer secret')
    let body = ''
    req.on('data', (chunk) => { body += chunk })
    req.on('end', () => {
      const parsed = JSON.parse(body)
      assert.equal(parsed.model, 'local-model')
      assert.equal(parsed.stream, true)
      assert.deepEqual(parsed.messages, [{ role: 'user', content: 'hello' }])
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.write('data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n')
      res.write('data: {"choices":[{"delta":{"content":"lo"}}]}\n\n')
      res.end('data: [DONE]\n\n')
    })
  }, async (baseUrl) => {
    const adapter = new OpenAICompatibleProviderAdapter({ baseUrl, model: 'local-model', apiKey: 'secret' })
    const task = { taskId: 'task-1', prompt: 'hello' }
    const submission = await adapter.submit(task)
    assert.equal(submission.accepted, true)
    const result = await adapter.collect(task, submission)
    assert.deepEqual(result, { text: 'Hello', complete: true })
    assert.equal((await adapter.cancel('task-1')).accepted, false)
    await adapter.dispose()
  })
})

test('does not follow redirects or reveal server error bodies', async () => {
  await withServer((req, res) => {
    res.writeHead(401, { 'Content-Type': 'text/plain' }).end('secret-token-must-not-leak')
  }, async (baseUrl) => {
    const adapter = new OpenAICompatibleProviderAdapter({ baseUrl, model: 'test', apiKey: 'secret-token-must-not-leak' })
    const result = await adapter.submit({ taskId: 'unauthorized', prompt: 'hello' })
    assert.equal(result.accepted, false)
    assert.match(result.message, /HTTP 401/)
    assert.equal(result.message.includes('secret-token-must-not-leak'), false)
    await adapter.dispose()
  })
})

test('cancels an active streaming response', async () => {
  let started
  const startedPromise = new Promise((resolve) => { started = resolve })
  await withServer((req, res) => {
    if (req.method === 'POST') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.write('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n')
      started()
    }
  }, async (baseUrl) => {
    const adapter = new OpenAICompatibleProviderAdapter({ baseUrl, model: 'test', timeoutMs: 30_000 })
    const task = { taskId: 'cancel-me', prompt: 'hello' }
    const submission = await adapter.submit(task)
    await startedPromise
    const collecting = adapter.collect(task, submission)
    await new Promise((resolve) => setTimeout(resolve, 25))
    const cancelled = await adapter.cancel(task.taskId)
    assert.equal(cancelled.accepted, true)
    const result = await collecting
    assert.equal(result.complete, false)
    assert.equal(result.partial, true)
    assert.equal(result.text, 'partial')
    await adapter.dispose()
  })
})
