import test, { after } from 'node:test'
import assert from 'node:assert/strict'

// AbortSignal.timeout() does not keep Node's event loop alive. These tests use
// in-memory PassThrough streams, so retain one handle until the suite ends.
const eventLoopKeepAlive = setInterval(() => {}, 1_000)
after(() => clearInterval(eventLoopKeepAlive))
import { PassThrough } from 'node:stream'
import { ToolRouterControlChannel } from '../dist-electron/main/mcp/tool-router-control-channel.js'

function createHarness(sessionOverrides = {}, options = {}) {
  const input = new PassThrough()
  const output = new PassThrough()
  const calls = []
  const sessions = {
    connect: async (profileId, options) => { calls.push(['connect', profileId, options]) },
    listTools: async () => [{ name: 'read-file' }, { name: 'search' }],
    closeProfile: async profileId => { calls.push(['disconnect', profileId]) },
    closeAll: async () => { calls.push(['close-all']) },
    getConnectedProfiles: () => ['profile-1'],
    ...sessionOverrides,
  }
  const channel = new ToolRouterControlChannel({ input, output, sessions, ...options })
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
  harness.input.write(request + '\n' + 'x'.repeat(64 * 1024 + 1))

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
  harness.input.write(request('batch-1') + '\n' + request('batch-2') + '\n')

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

  harness.input.write(line + '\n')
  const response = await harness.nextMessage()
  assert.equal(response.ok, false)
  assert.equal(response.requestId, 'limit')
  assert.equal(harness.calls.some(call => call[0] === 'close-all'), false)
  await harness.channel.close()
})


test('disconnect aborts a pending profile initialization before its connect timeout', async () => {
  let markStarted
  const started = new Promise(resolve => { markStarted = resolve })
  let aborted = false
  const harness = createHarness({
    connect: async (_profileId, options) => {
      markStarted()
      await new Promise((_resolve, reject) => {
        const onAbort = () => {
          aborted = true
          reject(new Error('cancelled'))
        }
        options.signal.addEventListener('abort', onAbort, { once: true })
        if (options.signal.aborted) onAbort()
      })
    },
  })
  harness.channel.start()
  await harness.nextMessage()

  harness.input.write(JSON.stringify({
    protocolVersion: 1,
    requestId: 'connect-pending',
    type: 'tool-router.connect',
    profileId: 'profile-pending',
    endpoint: 'http://127.0.0.1:43128/mcp',
    callerToken: 'mcpwtr_' + 'e'.repeat(43),
  }) + '\n')
  await started

  harness.input.write(JSON.stringify({
    protocolVersion: 1,
    requestId: 'disconnect-pending',
    type: 'tool-router.disconnect',
    profileId: 'profile-pending',
  }) + '\n')

  const connectResponse = await harness.nextMessage()
  const disconnectResponse = await harness.nextMessage()
  assert.equal(aborted, true)
  assert.equal(connectResponse.requestId, 'connect-pending')
  assert.equal(connectResponse.ok, false)
  assert.equal(disconnectResponse.requestId, 'disconnect-pending')
  assert.equal(disconnectResponse.ok, true)
  await harness.channel.close()
})

test('stalled tools/list is bounded by the discovery timeout and closes the profile', async () => {
  const harness = createHarness({
    connect: async () => undefined,
    listTools: async (_profileId, signal) => await new Promise((_resolve, reject) => {
      const onAbort = () => reject(new Error('discovery aborted'))
      signal.addEventListener('abort', onAbort, { once: true })
      if (signal.aborted) onAbort()
    }),
  }, { discoveryTimeoutMs: 100 })
  harness.channel.start()
  await harness.nextMessage()

  harness.input.write(JSON.stringify({
    protocolVersion: 1,
    requestId: 'connect-discovery-timeout',
    type: 'tool-router.connect',
    profileId: 'profile-timeout',
    endpoint: 'http://127.0.0.1:43128/mcp',
    callerToken: 'mcpwtr_' + 'f'.repeat(43),
  }) + '\n')

  const response = await harness.nextMessage()
  assert.equal(response.requestId, 'connect-discovery-timeout')
  assert.equal(response.ok, false)
  assert.equal(harness.calls.some(call => call[0] === 'disconnect' && call[1] === 'profile-timeout'), true)
  await harness.channel.close()
})

test('a stalled connection for one profile does not block status or another profile', async () => {
  let markStarted
  const started = new Promise(resolve => { markStarted = resolve })
  const harness = createHarness({
    connect: async (profileId, options) => {
      if (profileId !== 'profile-a') return
      markStarted()
      await new Promise((_resolve, reject) => {
        const onAbort = () => reject(new Error('cancelled'))
        options.signal.addEventListener('abort', onAbort, { once: true })
        if (options.signal.aborted) onAbort()
      })
    },
  })
  harness.channel.start()
  await harness.nextMessage()

  harness.input.write(JSON.stringify({
    protocolVersion: 1,
    requestId: 'connect-a',
    type: 'tool-router.connect',
    profileId: 'profile-a',
    endpoint: 'http://127.0.0.1:43128/mcp',
    callerToken: 'mcpwtr_' + 'g'.repeat(43),
  }) + '\n')
  await started
  harness.input.write(JSON.stringify({
    protocolVersion: 1,
    requestId: 'connect-b',
    type: 'tool-router.connect',
    profileId: 'profile-b',
    endpoint: 'http://127.0.0.1:43128/mcp',
    callerToken: 'mcpwtr_' + 'h'.repeat(43),
  }) + '\n')
  harness.input.write(JSON.stringify({
    protocolVersion: 1,
    requestId: 'status-independent',
    type: 'tool-router.get-status',
  }) + '\n')

  const responses = await Promise.all([harness.nextMessage(), harness.nextMessage()])
  assert.deepEqual(new Set(responses.map(response => response.requestId)), new Set(['connect-b', 'status-independent']))
  assert.equal(responses.every(response => response.ok), true)
  await harness.channel.close()
})

test('conflicting connects for one profile remain serialized and duplicate connection is rejected', async () => {
  const connected = new Set()
  let harness
  harness = createHarness({
    connect: async profileId => {
      if (connected.has(profileId)) throw new Error('duplicate connection')
      connected.add(profileId)
    },
    closeProfile: async profileId => {
      connected.delete(profileId)
      harness.calls.push(['disconnect', profileId])
    },
  })
  harness.channel.start()
  await harness.nextMessage()

  const makeConnect = requestId => JSON.stringify({
    protocolVersion: 1,
    requestId,
    type: 'tool-router.connect',
    profileId: 'profile-duplicate',
    endpoint: 'http://127.0.0.1:43128/mcp',
    callerToken: 'mcpwtr_' + 'i'.repeat(43),
  }) + '\n'
  harness.input.write(makeConnect('duplicate-first') + makeConnect('duplicate-second'))

  const first = await harness.nextMessage()
  const second = await harness.nextMessage()
  assert.equal(first.requestId, 'duplicate-first')
  assert.equal(first.ok, true)
  assert.equal(second.requestId, 'duplicate-second')
  assert.equal(second.ok, false)
  assert.equal(connected.has('profile-duplicate'), true)
  await harness.channel.close()
})

test('disconnect aborts a pending tools/list discovery and leaves no profile session', async () => {
  let markStarted
  const started = new Promise(resolve => { markStarted = resolve })
  const harness = createHarness({
    connect: async () => undefined,
    listTools: async (_profileId, signal) => await new Promise((_resolve, reject) => {
      markStarted()
      const onAbort = () => reject(new Error('discovery cancelled'))
      signal.addEventListener('abort', onAbort, { once: true })
      if (signal.aborted) onAbort()
    }),
  })
  harness.channel.start()
  await harness.nextMessage()

  harness.input.write(JSON.stringify({
    protocolVersion: 1,
    requestId: 'connect-discovery',
    type: 'tool-router.connect',
    profileId: 'profile-discovery',
    endpoint: 'http://127.0.0.1:43128/mcp',
    callerToken: 'mcpwtr_' + 'j'.repeat(43),
  }) + '\n')
  await started
  harness.input.write(JSON.stringify({
    protocolVersion: 1,
    requestId: 'disconnect-discovery',
    type: 'tool-router.disconnect',
    profileId: 'profile-discovery',
  }) + '\n')

  const connectResponse = await harness.nextMessage()
  const disconnectResponse = await harness.nextMessage()
  assert.equal(connectResponse.requestId, 'connect-discovery')
  assert.equal(connectResponse.ok, false)
  assert.equal(disconnectResponse.requestId, 'disconnect-discovery')
  assert.equal(disconnectResponse.ok, true)
  assert.equal(harness.calls.filter(call => call[0] === 'disconnect' && call[1] === 'profile-discovery').length >= 1, true)
  await harness.channel.close()
})

test('pipe close aborts concurrent profile operations and waits for cleanup', async () => {
  let markBothStarted
  const bothStarted = new Promise(resolve => { markBothStarted = resolve })
  const startedProfiles = new Set()
  const abortedProfiles = new Set()
  const harness = createHarness({
    connect: async (profileId, options) => {
      startedProfiles.add(profileId)
      if (startedProfiles.size === 2) markBothStarted()
      await new Promise((_resolve, reject) => {
        const onAbort = () => {
          abortedProfiles.add(profileId)
          reject(new Error('channel closed'))
        }
        options.signal.addEventListener('abort', onAbort, { once: true })
        if (options.signal.aborted) onAbort()
      })
    },
  })
  harness.channel.start()
  await harness.nextMessage()

  const makeConnect = (requestId, profileId, suffix) => JSON.stringify({
    protocolVersion: 1,
    requestId,
    type: 'tool-router.connect',
    profileId,
    endpoint: 'http://127.0.0.1:43128/mcp',
    callerToken: 'mcpwtr_' + suffix.repeat(43),
  }) + '\n'
  harness.input.write(makeConnect('close-a', 'profile-close-a', 'k')
    + makeConnect('close-b', 'profile-close-b', 'l'))
  await bothStarted

  await harness.channel.close()
  assert.deepEqual(abortedProfiles, new Set(['profile-close-a', 'profile-close-b']))
  assert.deepEqual(harness.calls.at(-1), ['close-all'])
})

test('control request concurrency and pending queue remain bounded', async () => {
  let markEightStarted
  const eightStarted = new Promise(resolve => { markEightStarted = resolve })
  const startedProfiles = new Set()
  const abortedProfiles = new Set()
  const harness = createHarness({
    connect: async (profileId, options) => {
      startedProfiles.add(profileId)
      if (startedProfiles.size === 8) markEightStarted()
      await new Promise((_resolve, reject) => {
        const onAbort = () => {
          abortedProfiles.add(profileId)
          reject(new Error('channel closed'))
        }
        options.signal.addEventListener('abort', onAbort, { once: true })
        if (options.signal.aborted) onAbort()
      })
    },
  })
  harness.channel.start()
  await harness.nextMessage()

  const requests = Array.from({ length: 73 }, (_, index) => JSON.stringify({
    protocolVersion: 1,
    requestId: `bounded-${index}`,
    type: 'tool-router.connect',
    profileId: `profile-bounded-${index}`,
    endpoint: 'http://127.0.0.1:43128/mcp',
    callerToken: 'mcpwtr_' + String(index % 10).repeat(43),
  }) + '\n').join('')
  harness.input.write(requests)
  await eightStarted

  const overflow = await harness.nextMessage()
  assert.equal(overflow.requestId, 'bounded-72')
  assert.equal(overflow.ok, false)
  assert.equal(overflow.error.code, 'TOOL_ROUTER_CONTROL_BUSY')
  assert.equal(startedProfiles.size, 8)

  await harness.channel.close()
  assert.equal(abortedProfiles.size, 8)
})
