import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { OpenAICompatibleProviderAdapter } = require('../dist-electron/main/providers/openai-compatible-adapter.js')
const { ProviderService } = require('../dist-electron/main/providers/provider-service.js')

async function withServer(handler, run) {
  const server = http.createServer(handler)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  try {
    await run('http://127.0.0.1:' + address.port + '/v1')
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
}

test('treats an abruptly closed SSE stream as an incomplete partial response', async () => {
  await withServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end('data: {"choices":[{"delta":{"content":"partial answer"}}]}\n\n')
  }, async (baseUrl) => {
    const adapter = new OpenAICompatibleProviderAdapter({ baseUrl, model: 'test-model' })
    const task = { taskId: 'truncated-stream', prompt: 'hello' }
    const submission = await adapter.submit(task)
    assert.equal(submission.accepted, true)

    const result = await adapter.collect(task, submission)
    assert.equal(result.complete, false)
    assert.equal(result.partial, true)
    assert.equal(result.text, 'partial answer')
    assert.match(result.message, /before the \[DONE\] marker/)
    await adapter.dispose()
  })
})

test('bounds accumulated provider output and preserves the bounded partial response', async () => {
  const oversized = 'x'.repeat(1_000_001)
  await withServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end('data: ' + JSON.stringify({ choices: [{ delta: { content: oversized } }] }) + '\n\ndata: [DONE]\n\n')
  }, async (baseUrl) => {
    const adapter = new OpenAICompatibleProviderAdapter({ baseUrl, model: 'test-model' })
    const task = { taskId: 'oversized-stream', prompt: 'hello' }
    const submission = await adapter.submit(task)
    assert.equal(submission.accepted, true)

    const result = await adapter.collect(task, submission)
    assert.equal(result.complete, false)
    assert.equal(result.partial, true)
    assert.equal(result.text.length, 1_000_000)
    assert.match(result.message, /safety limit/)
    await adapter.dispose()
  })
})

test('bounds raw SSE stream data even when it contains no generated text', async () => {
  const oversizedStream = 'x'.repeat(4_000_001)
  await withServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end(oversizedStream)
  }, async (baseUrl) => {
    const adapter = new OpenAICompatibleProviderAdapter({ baseUrl, model: 'test-model' })
    const task = { taskId: 'oversized-wire-stream', prompt: 'hello' }
    const submission = await adapter.submit(task)
    assert.equal(submission.accepted, true)

    const result = await adapter.collect(task, submission)
    assert.equal(result.complete, false)
    assert.equal(result.partial, false)
    assert.equal(result.text, '')
    assert.match(result.message, /4,000,000 character safety limit/)
    await adapter.dispose()
  })
})
