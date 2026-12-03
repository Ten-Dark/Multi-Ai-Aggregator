import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { ProviderService } = require('../dist-electron/main/providers/provider-service.js')

test('classifies a truncated partial response as error rather than user cancellation', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mai-provider-partial-status-'))
  const server = http.createServer((req, res) => {
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"data":[]}')
      return
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const events = []
  let resolveTerminal
  const terminal = new Promise((resolve) => { resolveTerminal = resolve })
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(value),
    decryptString: (value) => value.toString('utf8'),
  }
  const service = new ProviderService(path.join(root, 'providers.json'), storage, (event) => {
    events.push(event)
    if (['done', 'error', 'cancelled'].includes(event.status)) resolveTerminal(event)
  })

  try {
    await service.initialize()
    await service.save({
      id: 'partial-test',
      label: 'Partial test',
      baseUrl: 'http://127.0.0.1:' + address.port + '/v1',
      model: 'test-model',
    })
    const { taskId } = service.startTask('partial-test', 'hello')
    const result = await terminal
    assert.equal(result.taskId, taskId)
    assert.equal(result.status, 'error')
    assert.equal(result.partial, true)
    assert.equal(result.text, 'partial')
  } finally {
    await service.dispose().catch(() => undefined)
    await new Promise((resolve) => server.close(resolve))
    await fs.rm(root, { recursive: true, force: true })
  }
})
