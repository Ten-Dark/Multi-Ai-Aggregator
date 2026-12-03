import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { ProviderService } = require('../dist-electron/main/providers/provider-service.js')

function fakeSecureStorage() {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from('encrypted:' + value, 'utf8'),
    decryptString: (value) => {
      const decoded = value.toString('utf8')
      if (!decoded.startsWith('encrypted:')) throw new Error('invalid encrypted value')
      return decoded.slice('encrypted:'.length)
    },
  }
}

async function withServer(run) {
  const requests = []
  const server = http.createServer((req, res) => {
    requests.push({ method: req.method, url: req.url, authorization: req.headers.authorization })
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"data":[]}')
      return
    }
    if (req.url === '/v1/chat/completions') {
      let body = ''
      req.on('data', (chunk) => { body += chunk })
      req.on('end', () => {
        const parsed = JSON.parse(body)
        assert.equal(parsed.model, 'test-model')
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        res.write('data: {"choices":[{"delta":{"content":"Service "}}]}\n\n')
        res.end('data: {"choices":[{"delta":{"content":"works"}}]}\n\ndata: [DONE]\n\n')
      })
      return
    }
    res.writeHead(404).end()
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  try {
    await run('http://127.0.0.1:' + address.port + '/v1', requests)
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
}

test('persists profiles with encrypted keys and runs requests through the shared runtime', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mai-provider-service-'))
  const filePath = path.join(root, 'providers.json')
  const storage = fakeSecureStorage()

  try {
    await withServer(async (baseUrl, requests) => {
      const events = []
      let resolveTerminal
      const terminal = new Promise((resolve) => { resolveTerminal = resolve })
      const service = new ProviderService(filePath, storage, (event) => {
        events.push(event)
        if (event.status === 'done' || event.status === 'error' || event.status === 'cancelled') resolveTerminal(event)
      })
      await service.initialize()

      const profiles = await service.save({
        id: 'local-test',
        label: 'Local test endpoint',
        baseUrl,
        model: 'test-model',
        apiKey: 'secret-provider-key',
      })
      assert.equal(profiles.length, 1)
      assert.equal(profiles[0].hasApiKey, true)
      assert.equal('apiKey' in profiles[0], false)

      const secondProfiles = await service.save({
        id: 'qwen-compatible',
        label: 'Second API profile',
        baseUrl,
        model: 'test-model',
      })
      assert.equal(secondProfiles.length, 2)
      assert.deepEqual(secondProfiles.map((profile) => profile.id).sort(), ['local-test', 'qwen-compatible'])

      const persisted = await fs.readFile(filePath, 'utf8')
      assert.equal(persisted.includes('secret-provider-key'), false)

      const inspected = await service.inspect()
      assert.equal(inspected[0].providerId, 'local-test')
      assert.equal(inspected[0].status, 'authenticated')
      assert.ok(requests.some((request) => request.url === '/v1/models' && request.authorization === 'Bearer secret-provider-key'))

      const { taskId } = service.startTask('local-test', 'run a test prompt')
      const result = await terminal
      assert.equal(result.taskId, taskId)
      assert.equal(result.status, 'done')
      assert.equal(result.text, 'Service works')
      assert.equal(events[0].status, 'running')
      assert.equal(requests.at(-1).url, '/v1/chat/completions')

      await service.dispose()

      const reloaded = new ProviderService(filePath, storage, () => {})
      await reloaded.initialize()
      const reloadedProfiles = await reloaded.list()
      assert.equal(reloadedProfiles[0].id, 'local-test')
      assert.equal(reloadedProfiles.length, 2)
      assert.equal(reloadedProfiles.find((profile) => profile.id === 'local-test').hasApiKey, true)
      const reloadedSession = await reloaded.inspect()
      assert.equal(reloadedSession[0].status, 'authenticated')
      assert.ok(requests.some((request) => request.url === '/v1/models' && request.authorization === 'Bearer secret-provider-key'))
      await reloaded.remove('local-test')
      assert.deepEqual((await reloaded.list()).map((profile) => profile.id), ['qwen-compatible'])
      await reloaded.dispose()
    })
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test('does not overwrite a corrupt provider configuration during failed initialization', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mai-provider-corrupt-config-'))
  const filePath = path.join(root, 'providers.json')
  const corruptContent = '{"version":1,"providers":[not-valid-json]}'
  await fs.writeFile(filePath, corruptContent, 'utf8')

  const service = new ProviderService(filePath, fakeSecureStorage(), () => {})
  try {
    await assert.rejects(service.initialize(), /Не удалось прочитать локальную конфигурацию/)
    await assert.rejects(service.list(), /ещё не инициализирован/)
    await assert.rejects(service.save({
      id: 'recovery',
      label: 'Recovery',
      baseUrl: 'http://127.0.0.1:1234/v1',
      model: 'test-model',
    }), /ещё не инициализирован/)
    assert.equal(await fs.readFile(filePath, 'utf8'), corruptContent)
  } finally {
    await service.dispose()
    await fs.rm(root, { recursive: true, force: true })
  }
})

test('rejects insecure remote endpoints and malformed provider IDs', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mai-provider-validation-'))
  const service = new ProviderService(path.join(root, 'providers.json'), fakeSecureStorage(), () => {})
  try {
    await service.initialize()
    await assert.rejects(service.save({
      id: 'remote',
      label: 'Remote',
      baseUrl: 'http://example.com/v1',
      model: 'test-model',
    }), /HTTPS/)
    await assert.rejects(service.save({
      id: 'Invalid ID',
      label: 'Remote',
      baseUrl: 'https://example.com/v1',
      model: 'test-model',
    }), /ID/)
    await service.dispose()
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test('serializes concurrent profile saves and removals into a reloadable snapshot', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mai-provider-concurrent-mutations-'))
  const filePath = path.join(root, 'providers.json')
  const service = new ProviderService(filePath, fakeSecureStorage(), () => {})
  const profile = (id, label = id) => ({
    id,
    label,
    baseUrl: 'http://127.0.0.1:1234/v1',
    model: 'test-model',
  })

  try {
    await service.initialize()
    const persist = service.persist.bind(service)
    service.persist = async (providers) => {
      await new Promise((resolve) => setTimeout(resolve, 10))
      return persist(providers)
    }

    await Promise.all([
      service.save(profile('alpha')),
      service.save(profile('beta')),
      service.save(profile('gamma')),
      service.remove('beta'),
      service.save(profile('alpha', 'Alpha updated')),
    ])

    const persisted = JSON.parse(await fs.readFile(filePath, 'utf8'))
    assert.deepEqual(persisted.providers.map((provider) => provider.id).sort(), ['alpha', 'gamma'])
    assert.equal(persisted.providers.find((provider) => provider.id === 'alpha').label, 'Alpha updated')
    assert.deepEqual((await fs.readdir(root)).filter((name) => name.endsWith('.tmp')), [])

    const reloaded = new ProviderService(filePath, fakeSecureStorage(), () => {})
    await reloaded.initialize()
    assert.deepEqual((await reloaded.list()).map((provider) => provider.id).sort(), ['alpha', 'gamma'])
    await reloaded.dispose()
  } finally {
    await service.dispose()
    await fs.rm(root, { recursive: true, force: true })
  }
})
