import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'

const require = createRequire(import.meta.url)
const { connectToolRouterClient } = require('../dist-electron/main/mcp/tool-router-client.js')
const { ToolRouterSessionManager } = require('../dist-electron/main/mcp/tool-router-session-manager.js')
const validToken = `mcpwtr_${'A'.repeat(43)}`

async function createFixtureServer({ expectedToken = validToken, toolName = 'ping', toolText = 'pong' } = {}) {
  const mcpServer = new McpServer({ name: 'tool-router-fixture', version: '1.0.0' })
  let waitStartedResolve
  const waitStarted = new Promise((resolve) => { waitStartedResolve = resolve })
  let waitInvocations = 0

  mcpServer.registerTool(toolName, { description: 'Returns a fixed fixture response.' }, async () => ({
    content: [{ type: 'text', text: toolText }],
  }))
  mcpServer.registerTool('wait', { description: 'Waits until the request is cancelled.' }, async (_args, extra) => {
    waitInvocations += 1
    waitStartedResolve()
    await new Promise((resolve) => {
      extra.signal.addEventListener('abort', resolve, { once: true })
    })
    return { content: [{ type: 'text', text: 'cancelled' }] }
  })

  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID() })
  await mcpServer.connect(transport)

  const server = createServer((request, response) => {
    if (request.url !== '/mcp') {
      response.writeHead(404).end()
      return
    }
    if (request.headers.authorization !== `Bearer ${expectedToken}`) {
      response.writeHead(401).end()
      return
    }
    void transport.handleRequest(request, response)
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  assert.ok(address && typeof address === 'object')

  return {
    endpoint: `http://127.0.0.1:${address.port}/mcp`,
    waitStarted,
    get waitInvocations() { return waitInvocations },
    async close() {
      await transport.close().catch(() => undefined)
      await mcpServer.close().catch(() => undefined)
      await new Promise((resolve) => server.close(() => resolve()))
    },
  }
}

test('connects to a loopback Tool Router, lists tools and calls a tool', async () => {
  const fixture = await createFixtureServer()
  const client = await connectToolRouterClient({ endpoint: fixture.endpoint, callerToken: validToken })

  try {
    const tools = await client.listTools()
    assert.deepEqual(tools.map((tool) => tool.name).sort(), ['ping', 'wait'])

    const result = await client.callTool('ping', {}, {
      correlationId: 'task-123:tool-1',
      deadlineAt: Date.now() + 10_000,
    })
    assert.equal(result.isError, undefined)
    assert.equal(result.content[0].text, 'pong')
  } finally {
    await client.close()
    await client.close()
    await fixture.close()
  }
})

test('rejects non-loopback, non-HTTP and non-MCP endpoints before connecting', async () => {
  for (const endpoint of [
    'https://127.0.0.1:43128/mcp',
    'http://localhost:43128/mcp',
    'http://192.168.1.10:43128/mcp',
    'http://127.0.0.1:43128/other',
    'http://127.0.0.1:43128/mcp?redirect=https://example.com',
    'http://user:pass@127.0.0.1:43128/mcp',
    'http://127.0.0.1/mcp',
  ]) {
    await assert.rejects(connectToolRouterClient({ endpoint, callerToken: validToken }))
  }
})

test('rejects malformed caller tokens without sending a request', async () => {
  await assert.rejects(
    connectToolRouterClient({ endpoint: 'http://127.0.0.1:43128/mcp', callerToken: 'not-a-token' }),
    /caller token has an invalid format/i,
  )
})

test('does not connect when the caller token is rejected by Tool Router', async () => {
  const fixture = await createFixtureServer()
  const wrongToken = `mcpwtr_${'B'.repeat(43)}`
  await assert.rejects(connectToolRouterClient({ endpoint: fixture.endpoint, callerToken: wrongToken }))
  await fixture.close()
})

test('propagates cancellation to the Worker request without retrying', async () => {
  const fixture = await createFixtureServer()
  const client = await connectToolRouterClient({ endpoint: fixture.endpoint, callerToken: validToken })
  const controller = new AbortController()
  const call = client.callTool('wait', {}, { signal: controller.signal, correlationId: 'cancel-test' })

  try {
    await fixture.waitStarted
    controller.abort()
    await assert.rejects(call)
    assert.equal(fixture.waitInvocations, 1)
  } finally {
    await client.close()
    await fixture.close()
  }
})

test('aborts a pending MCP initialization and releases the client transport', async () => {
  const server = createServer(() => undefined)
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const controller = new AbortController()
  const connection = connectToolRouterClient({
    endpoint: `http://127.0.0.1:${address.port}/mcp`,
    callerToken: validToken,
    signal: controller.signal,
  })

  try {
    await new Promise((resolve) => setTimeout(resolve, 50))
    controller.abort()
    await assert.rejects(connection, /cancelled/i)
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(() => resolve()))
  }
})

test('times out a stalled Tool Router initialization and closes its transport', async () => {
  const server = createServer(() => undefined)
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  assert.ok(address && typeof address === 'object')

  try {
    await assert.rejects(
      connectToolRouterClient({
        endpoint: `http://127.0.0.1:${address.port}/mcp`,
        callerToken: validToken,
        connectTimeoutMs: 100,
      }),
      /connection timed out/i,
    )
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(() => resolve()))
  }
})

test('closing an Agent Profile aborts its pending Tool Router handshake', async () => {
  const server = createServer(() => undefined)
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const manager = new ToolRouterSessionManager()
  const connection = manager.connect('project-pending', {
    endpoint: `http://127.0.0.1:${address.port}/mcp`,
    callerToken: validToken,
  })

  try {
    await new Promise((resolve) => setTimeout(resolve, 50))
    await manager.closeProfile('project-pending')
    await assert.rejects(connection, /cancelled/i)
    await assert.rejects(manager.listTools('project-pending'), /No Tool Router session/i)
  } finally {
    await manager.closeAll()
    server.closeAllConnections()
    await new Promise((resolve) => server.close(() => resolve()))
  }
})


test('rejects invalid call metadata and oversized/non-object arguments before dispatch', async () => {
  const fixture = await createFixtureServer()
  const client = await connectToolRouterClient({ endpoint: fixture.endpoint, callerToken: validToken })

  try {
    await assert.rejects(client.callTool('ping', []))
    await assert.rejects(client.callTool('ping', { value: 'x'.repeat(1_048_577) }))
    await assert.rejects(client.callTool('ping', { value: 'x'.repeat(1_048_577) }))
    await assert.rejects(client.callTool('ping', { value: 'x'.repeat(1_048_500) }), /serialized MCP tool request exceeds/i)
    const deepArguments = {}
    let nested = deepArguments
    for (let depth = 0; depth < 34; depth += 1) {
      nested.child = {}
      nested = nested.child
    }
    await assert.rejects(client.callTool('ping', deepArguments), /nesting limit/i)
    await assert.rejects(client.callTool('ping', {}, { deadlineAt: Date.now() - 1 }))
    await assert.rejects(client.callTool('ping', {}, { correlationId: 'bad\ncorrelation' }))
  } finally {
    await client.close()
    await fixture.close()
  }
})

test('isolates Tool Router sessions and caller tokens by Agent Profile', async () => {
  const tokenA = `mcpwtr_${'C'.repeat(43)}`
  const tokenB = `mcpwtr_${'D'.repeat(43)}`
  const fixtureA = await createFixtureServer({ expectedToken: tokenA, toolName: 'profile_a_tool', toolText: 'profile-a' })
  const fixtureB = await createFixtureServer({ expectedToken: tokenB, toolName: 'profile_b_tool', toolText: 'profile-b' })
  const manager = new ToolRouterSessionManager()

  try {
    await manager.connect('project-a', { endpoint: fixtureA.endpoint, callerToken: tokenA })
    await manager.connect('project-b', { endpoint: fixtureB.endpoint, callerToken: tokenB })
    await assert.rejects(manager.connect('project-a', { endpoint: fixtureB.endpoint, callerToken: tokenB }))
    await assert.rejects(manager.connect('project-c', { endpoint: fixtureB.endpoint, callerToken: tokenA }), /cannot be shared across Agent Profiles/i)

    const toolsA = await manager.listTools('project-a')
    const toolsB = await manager.listTools('project-b')
    assert.deepEqual(toolsA.map((tool) => tool.name).sort(), ['profile_a_tool', 'wait'])
    assert.deepEqual(toolsB.map((tool) => tool.name).sort(), ['profile_b_tool', 'wait'])

    const resultA = await manager.callTool('project-a', 'profile_a_tool', {})
    const resultB = await manager.callTool('project-b', 'profile_b_tool', {})
    assert.equal(resultA.content[0].text, 'profile-a')
    assert.equal(resultB.content[0].text, 'profile-b')
    await assert.rejects(manager.listTools('unknown-project'), /No Tool Router session/i)

    await manager.closeProfile('project-a')
    await assert.rejects(manager.listTools('project-a'), /No Tool Router session/i)
    await assert.rejects(manager.connect('project-c', { endpoint: fixtureA.endpoint, callerToken: tokenA }), /cannot be shared across Agent Profiles/i)
    assert.equal((await manager.listTools('project-b')).length, 2)

    await manager.closeAll()
    await assert.rejects(manager.listTools('project-b'), /session manager is closed/i)
  } finally {
    await manager.closeAll()
    await fixtureA.close()
    await fixtureB.close()
  }
})

test('releases failed handshake reservations while preserving concurrent profile isolation', async () => {
  const server = createServer(() => undefined)
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const manager = new ToolRouterSessionManager()
  const connection = manager.connect('pending-profile', {
    endpoint: `http://127.0.0.1:${address.port}/mcp`,
    callerToken: validToken,
  })
  let fixture

  try {
    await new Promise((resolve) => setTimeout(resolve, 50))
    await assert.rejects(
      manager.connect('other-profile', {
        endpoint: `http://127.0.0.1:${address.port}/mcp`,
        callerToken: validToken,
      }),
      /cannot be shared across Agent Profiles/i,
    )

    await manager.closeProfile('pending-profile')
    await assert.rejects(connection, /cancelled/i)

    fixture = await createFixtureServer()
    await manager.connect('retry-profile', {
      endpoint: fixture.endpoint,
      callerToken: validToken,
    })
    assert.deepEqual(manager.getConnectedProfiles(), ['retry-profile'])
  } finally {
    await manager.closeAll()
    server.closeAllConnections()
    await new Promise((resolve) => server.close(() => resolve()))
    await fixture?.close()
  }
})

test('failed handshakes do not exhaust the token fingerprint capacity', async () => {
  const fixture = await createFixtureServer()
  const manager = new ToolRouterSessionManager()

  try {
    for (let index = 0; index < 256; index += 1) {
      const token = `mcpwtr_${index.toString(36).padStart(43, 'B')}`
      await assert.rejects(manager.connect(`failed-profile-${index}`, {
        endpoint: fixture.endpoint,
        callerToken: token,
      }))
    }

    await manager.connect('recovered-profile', {
      endpoint: fixture.endpoint,
      callerToken: validToken,
    })
    assert.deepEqual(manager.getConnectedProfiles(), ['recovered-profile'])
  } finally {
    await manager.closeAll()
    await fixture.close()
  }
})

test('handles concurrent tool calls through one Agent Profile session', async () => {
  const fixture = await createFixtureServer()
  const manager = new ToolRouterSessionManager()

  try {
    await manager.connect('concurrent-profile', { endpoint: fixture.endpoint, callerToken: validToken })
    const results = await Promise.all(Array.from({ length: 64 }, (_, index) => manager.callTool('concurrent-profile', 'ping', {}, {
      correlationId: `concurrent-load-${index}`,
      deadlineAt: Date.now() + 15_000,
    })))

    assert.equal(results.length, 64)
    assert.ok(results.every((result) => result.isError === undefined && result.content[0]?.text === 'pong'))
  } finally {
    await manager.closeAll()
    await fixture.close()
  }
})
