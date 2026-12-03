import test from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { ToolRouterControlChannel } from '../dist-electron/main/mcp/tool-router-control-channel.js'

function createHarness() {
  const input = new PassThrough()
  const output = new PassThrough()
  const calls = []
  const sessions = {
    connect: async (profileId, options) => { calls.push(['connect', profileId, options]) },
    listTools: async () => [{ name: 'read-file' }, { name: 'search' }],
    closeProfile: async profileId => { calls.push(['disconnect', profileId]) },
    closeAll: async () => { calls.push(['close-all']) },
    getConnectedProfiles: () => ['profile-1'],
  }
  const channel = new ToolRouterControlChannel({ input, output, sessions })
  let buffer = ''
  const messages = []
  const waiters = []
  output.on('data', chunk => {
    buffer += chunk.toString()
    let index = buffer.indexOf('\n')
    while (index >= 0) {
      const line = buffer.slice(0, index)
      buffer = buffer.slice(index + 1)
      if (line) {
        const message = JSON.parse(line)
        const waiter = waiters.shift()
        if (waiter) waiter(message)
        else messages.push(message)
      }
      index = buffer.indexOf('\n')
    }
  })
  return {
    channel,
    calls,
    input,
    nextMessage: () => messages.length
      ? Promise.resolve(messages.shift())
      : new Promise(resolve => waiters.push(resolve)),
  }
}

test('Tool Router control channel connects, discovers, disconnects and returns safe status', async () => {
  const harness = createHarness()
  harness.channel.start()
  assert.deepEqual(await harness.nextMessage(), { type: 'ready', protocolVersion: 1 })

  const token = 'mcpwtr_' + 'a'.repeat(43)
  harness.input.write(JSON.stringify({
    protocolVersion: 1,
    requestId: 'connect-1',
    type: 'tool-router.connect',
    profileId: 'profile-1',
    endpoint: 'http://127.0.0.1:43128/mcp',
    callerToken: token,
  }) + '\n')
  const connected = await harness.nextMessage()
  assert.equal(connected.type, 'response')
  assert.equal(connected.ok, true)
  assert.deepEqual(connected.result, {
    profileId: 'profile-1',
    connected: true,
    toolCount: 2,
    toolNames: ['read-file', 'search'],
  })
  assert.equal(JSON.stringify(connected).includes(token), false)
  assert.equal(harness.calls[0][0], 'connect')
  assert.equal(harness.calls[0][1], 'profile-1')
  assert.equal(harness.calls[0][2].callerToken, token)

  harness.input.write(JSON.stringify({
    protocolVersion: 1,
    requestId: 'disconnect-1',
    type: 'tool-router.disconnect',
    profileId: 'profile-1',
  }) + '\n')
  const disconnected = await harness.nextMessage()
  assert.equal(disconnected.ok, true)
  assert.deepEqual(disconnected.result, { profileId: 'profile-1', disconnected: true })

  harness.input.write(JSON.stringify({
    protocolVersion: 1,
    requestId: 'status-1',
    type: 'tool-router.get-status',
  }) + '\n')
  const status = await harness.nextMessage()
  assert.deepEqual(status.result, { profileIds: ['profile-1'] })

  await harness.channel.close()
  assert.deepEqual(harness.calls.at(-1), ['close-all'])
})

test('Tool Router control channel rejects non-loopback endpoints without exposing supplied credentials', async () => {
  const harness = createHarness()
  harness.channel.start()
  await harness.nextMessage()
  const token = 'mcpwtr_' + 'b'.repeat(43)
  harness.input.write(JSON.stringify({
    protocolVersion: 1,
    requestId: 'invalid-1',
    type: 'tool-router.connect',
    profileId: 'profile-1',
    endpoint: 'http://example.com:43128/mcp',
    callerToken: token,
  }) + '\n')
  const response = await harness.nextMessage()
  assert.equal(response.ok, false)
  assert.equal(response.error.code, 'TOOL_ROUTER_CONNECT_FAILED')
  assert.equal(JSON.stringify(response).includes(token), false)
  assert.equal(harness.calls.length, 0)
  await harness.channel.close()
})


test('Tool Router control channel closes when a chunk leaves an oversized partial line', async () => {
  const harness = createHarness()
  harness.channel.start()
  await harness.nextMessage()

  const request = JSON.stringify({
    protocolVersion: 1,
    requestId: 'status-before-oversized-tail',
    type: 'tool-router.get-status',
  })
  harness.input.write(request + '\\n' + 'x'.repeat(64 * 1024 + 1))

  assert.deepEqual(harness.calls.at(-1), ['close-all'])
  await harness.channel.close()
})

test('Tool Router control channel closes an oversized line without a newline', async () => {
  const harness = createHarness()
  harness.channel.start()
  await harness.nextMessage()

  harness.input.write('x'.repeat(64 * 1024 + 1))
  assert.deepEqual(harness.calls.at(-1), ['close-all'])
  await harness.channel.close()
})

test('Tool Router control channel processes multiple complete requests from one chunk', async () => {
  const harness = createHarness()
  harness.channel.start()
  await harness.nextMessage()

  const request = id => JSON.stringify({
    protocolVersion: 1,
    requestId: id,
    type: 'tool-router.get-status',
  })
  harness.input.write(request('batch-1') + '\\n' + request('batch-2') + '\\n')

  const first = await harness.nextMessage()
  const second = await harness.nextMessage()
  assert.equal(first.requestId, 'batch-1')
  assert.equal(second.requestId, 'batch-2')
  assert.equal(first.ok, true)
  assert.equal(second.ok, true)
  await harness.channel.close()
})

test('Tool Router control channel accepts a line exactly at the byte limit', async () => {
  const harness = createHarness()
  harness.channel.start()
  await harness.nextMessage()

  const base = JSON.stringify({
    protocolVersion: 1,
    requestId: 'limit',
    type: 'tool-router.get-status',
    extra: '',
  })
  const padding = 'x'.repeat(64 * 1024 - Buffer.byteLength(base, 'utf8'))
  const line = JSON.stringify({
    protocolVersion: 1,
    requestId: 'limit',
    type: 'tool-router.get-status',
    extra: padding,
  })
  assert.equal(Buffer.byteLength(line, 'utf8'), 64 * 1024)

  harness.input.write(line + '\\n')
  const response = await harness.nextMessage()
  assert.equal(response.ok, false)
  assert.equal(response.requestId, 'limit')
  assert.equal(harness.calls.some(call => call[0] === 'close-all'), false)
  await harness.channel.close()
})
