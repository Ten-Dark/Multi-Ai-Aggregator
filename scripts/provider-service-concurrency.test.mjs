import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { ProviderService } = require('../dist-electron/main/providers/provider-service.js')

function fakeSecureStorage() {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from('encrypted:' + value, 'utf8'),
    decryptString: (value) => value.toString('utf8').slice('encrypted:'.length),
  }
}

function profile(id) {
  return {
    id,
    label: id,
    baseUrl: 'http://127.0.0.1:1234/v1',
    model: 'test-model',
  }
}

test('serializes concurrent profile saves and removals without losing persisted updates', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mai-provider-concurrency-'))
  const filePath = path.join(root, 'providers.json')
  const service = new ProviderService(filePath, fakeSecureStorage(), () => {})

  try {
    await service.initialize()

    await Promise.all([
      service.save(profile('provider-a')),
      service.save(profile('provider-b')),
      service.save(profile('provider-c')),
      service.save(profile('provider-d')),
    ])

    const afterSaves = JSON.parse(await fs.readFile(filePath, 'utf8'))
    assert.deepEqual(
      afterSaves.providers.map((item) => item.id).sort(),
      ['provider-a', 'provider-b', 'provider-c', 'provider-d'],
    )

    await Promise.all([
      service.remove('provider-a'),
      service.remove('provider-c'),
    ])

    const afterRemovals = JSON.parse(await fs.readFile(filePath, 'utf8'))
    assert.deepEqual(
      afterRemovals.providers.map((item) => item.id).sort(),
      ['provider-b', 'provider-d'],
    )
    assert.deepEqual(
      (await service.list()).map((item) => item.id).sort(),
      ['provider-b', 'provider-d'],
    )
    await assert.rejects(fs.access(filePath + '.tmp'), { code: 'ENOENT' })
  } finally {
    await service.dispose()
    await fs.rm(root, { recursive: true, force: true })
  }
})
