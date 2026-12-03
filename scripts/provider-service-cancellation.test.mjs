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

test('service cancellation emits a terminal cancelled event and preserves partial output', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mai-provider-cancel-'))
  let signalStarted
  const started = new Promise((resolve) => { signalStarted = resolve })
  const server = http.createServer((req, res) => {
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"data":[]}')
      return
    }
    if (req.url === '/v1/chat/completions') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.write('data: {"choices":[{"delta":{"content":"partial output"}}]}\n\n')
      signalStarted()
      return
    }
    res.writeHead(404).end()
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const baseUrl = 'http://127.0.0.1:' + address.port + '/v1'

  try {
    const events = []
    let resolveTerminal
    const terminal = new Promise((resolve) => { resolveTerminal = resolve })
    const service = new ProviderService(path.join(root, 'providers.json'), secureStorage, (event) => {
      events.push(event)
      if (['done', 'error', 'cancelled'].includes(event.status)) resolveTerminal(event)
    })
    await service.initialize()
    await service.save({
      id: 'cancel-test',
      label: 'Cancellation test',
      baseUrl,
      model: 'test-model',
    })

    const { taskId } = service.startTask('cancel-test', 'cancel this task')
    await started
    await new Promise((resolve) => setTimeout(resolve, 30))
    const cancellation = await service.cancelTask(taskId)
    assert.equal(cancellation.accepted, true)
    const result = await terminal
    assert.equal(result.taskId, taskId)
    assert.equal(result.status, 'cancelled')
    assert.equal(result.partial, true)
    assert.equal(result.text, 'partial output')
    assert.deepEqual(events.map((event) => event.status), ['running', 'cancelling', 'cancelled'])
    await service.dispose()
  } finally {
    await new Promise((resolve) => server.close(resolve))
    await fs.rm(root, { recursive: true, force: true })
  }
})
