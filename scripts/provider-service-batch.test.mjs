import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { ProviderService } = require('../dist-electron/main/providers/provider-service.js')

const secureStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (value) => Buffer.from(value),
  decryptString: (value) => value.toString('utf8'),
}

async function createServer({ keepStreaming = false } = {}) {
  const requestBodies = []
  let startedCount = 0
  let resolveStarted
  const started = new Promise((resolve) => { resolveStarted = resolve })
  const server = http.createServer((req, res) => {
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"data":[]}')
      return
    }
    if (req.url === '/v1/chat/completions') {
      let body = ''
      req.on('data', (chunk) => { body += chunk })
      req.on('end', () => {
        requestBodies.push(JSON.parse(body))
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        res.write('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n')
        startedCount += 1
        if (startedCount >= 2) resolveStarted()
        if (!keepStreaming) {
          res.end('data: {"choices":[{"delta":{"content":" result"}}]}\n\ndata: [DONE]\n\n')
        }
      })
      return
    }
    res.writeHead(404).end()
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  return {
    baseUrl: 'http://127.0.0.1:' + address.port + '/v1',
    started,
    requestBodies,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

async function waitForTerminal(events, batchId, count) {
  const deadline = Date.now() + 5000
  while (Date.now() < deadline) {
    const terminal = events.filter((event) =>
      event.batchId === batchId && ['done', 'error', 'cancelled'].includes(event.status))
    if (terminal.length >= count) return terminal
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error('Timed out waiting for batch task results.')
}

async function waitForTask(events, taskId) {
  const deadline = Date.now() + 5000
  while (Date.now() < deadline) {
    const result = events.find((event) => event.taskId === taskId && ['done', 'error', 'cancelled'].includes(event.status))
    if (result) return result
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error('Timed out waiting for runtime task result.')
}

test('starts a batch across independently selected providers and keeps each result correlated', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mai-provider-batch-'))
  const server = await createServer()
  const { requestBodies } = server
  const events = []
  const service = new ProviderService(path.join(root, 'providers.json'), secureStorage, (event) => events.push(event))

  try {
    await service.initialize()
    for (const id of ['deepseek-api', 'qwen-api', 'synthesis-api']) {
      await service.save({ id, label: id, baseUrl: server.baseUrl, model: 'test-model' })
    }

    const batch = service.startBatch(['deepseek-api', 'qwen-api'], 'same prompt')
    assert.match(batch.batchId, /^[0-9a-f-]{36}$/i)
    assert.equal(batch.tasks.length, 2)
    assert.equal(new Set(batch.tasks.map((task) => task.taskId)).size, 2)
    assert.ok(events.every((event) => event.batchId === batch.batchId))
    assert.equal(events.filter((event) => event.status === 'running').length, 2)

    const results = await waitForTerminal(events, batch.batchId, 2)
    assert.deepEqual(results.map((event) => event.providerId).sort(), ['deepseek-api', 'qwen-api'])
    assert.ok(results.every((event) => event.status === 'done' && event.text === 'partial result'))

    const synthesis = service.synthesizeBatch('synthesis-api', batch.batchId, 'original user request')
    const synthesisResult = await waitForTask(events, synthesis.taskId)
    assert.equal(synthesisResult.status, 'done')
    assert.equal(synthesisResult.purpose, 'synthesis')
    assert.equal(synthesisResult.sourceBatchId, batch.batchId)
    const synthesisRequest = requestBodies.at(-1)
    assert.match(synthesisRequest.messages[0].content, /original user request/)
    assert.match(synthesisRequest.messages[0].content, /deepseek-api/)
    assert.match(synthesisRequest.messages[0].content, /qwen-api/)
    assert.match(synthesisRequest.messages[0].content, /partial result/)
    assert.deepEqual(await service.cancelBatch(batch.batchId), { accepted: 0, rejected: 0 })
  } finally {
    await service.dispose()
    await server.close()
    await fs.rm(root, { recursive: true, force: true })
  }
})

test('cancels every active child in a batch and prevents profile mutation while tasks are running', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mai-provider-batch-cancel-'))
  const server = await createServer({ keepStreaming: true })
  const events = []
  const service = new ProviderService(path.join(root, 'providers.json'), secureStorage, (event) => events.push(event))

  try {
    await service.initialize()
    for (const id of ['first-api', 'second-api']) {
      await service.save({ id, label: id, baseUrl: server.baseUrl, model: 'test-model' })
    }

    const batch = service.startBatch(['first-api', 'second-api'], 'cancel this group')
    await server.started
    await new Promise((resolve) => setTimeout(resolve, 20))

    await assert.rejects(service.remove('first-api'), /Нельзя удалить профиль/)
    await assert.rejects(service.save({
      id: 'first-api',
      label: 'Updated',
      baseUrl: server.baseUrl,
      model: 'test-model',
    }), /Нельзя изменять профиль/)

    const cancellation = await service.cancelBatch(batch.batchId)
    assert.deepEqual(cancellation, { accepted: 2, rejected: 0 })

    const terminal = await waitForTerminal(events, batch.batchId, 2)
    assert.equal(terminal.length, 2)
    assert.ok(terminal.every((event) => event.status === 'cancelled' && event.partial === true))
    assert.ok(terminal.every((event) => event.text === 'partial'))
    assert.deepEqual(
      events.filter((event) => event.batchId === batch.batchId).map((event) => event.status).sort(),
      ['cancelled', 'cancelled', 'cancelling', 'cancelling', 'running', 'running'],
    )
  } finally {
    await service.dispose()
    await server.close()
    await fs.rm(root, { recursive: true, force: true })
  }
})
