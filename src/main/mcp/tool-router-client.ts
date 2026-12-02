import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {
  CallToolResultSchema,
  type CallToolResult,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js'

const DEFAULT_CONNECT_TIMEOUT_MS = 10_000
const MAX_CONNECT_TIMEOUT_MS = 30_000
const MAX_TOOL_ARGUMENT_DEPTH = 32
const MAX_TOOL_ARGUMENT_BYTES = 1_048_576
const MAX_TOOL_REQUEST_BYTES = 1_048_576
const MAX_TOOL_NAME_CHARS = 128
const MAX_CORRELATION_ID_CHARS = 128
const CALLER_TOKEN_PATTERN = /^mcpwtr_[A-Za-z0-9_-]{43}$/

export interface ToolRouterClientOptions {
  endpoint: string
  callerToken: string
  signal?: AbortSignal
  connectTimeoutMs?: number
}

export interface ToolRouterCallOptions {
  signal?: AbortSignal
  correlationId?: string
  deadlineAt?: number
}

export interface ToolRouterMcpClient {
  listTools(signal?: AbortSignal): Promise<Tool[]>
  callTool(
    name: string,
    args: Record<string, unknown>,
    options?: ToolRouterCallOptions,
  ): Promise<CallToolResult>
  close(): Promise<void>
}

function createAbortError(): Error {
  const error = new Error('Tool Router operation was cancelled.')
  error.name = 'AbortError'
  return error
}

function assertLoopbackEndpoint(value: string): URL {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('Tool Router endpoint must be a valid absolute URL.')
  }

  const port = Number(url.port)
  if (
    url.protocol !== 'http:' ||
    url.hostname.toLowerCase() !== '127.0.0.1' ||
    !url.port ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65_535 ||
    url.pathname !== '/mcp' ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    url.search.length > 0 ||
    url.hash.length > 0
  ) {
    throw new Error('Tool Router endpoint must be http://127.0.0.1:<port>/mcp without credentials, query or fragment.')
  }

  return url
}

function assertCallerToken(value: string): void {
  if (!CALLER_TOKEN_PATTERN.test(value)) {
    throw new Error('Tool Router caller token has an invalid format.')
  }
}

function assertJsonDepth(value: unknown, depth = 0, ancestors = new Set<object>()): void {
  if (value === null || typeof value !== 'object') return
  if (depth > MAX_TOOL_ARGUMENT_DEPTH) {
    throw new Error(`Tool arguments exceed the ${MAX_TOOL_ARGUMENT_DEPTH}-level nesting limit.`)
  }
  if (ancestors.has(value)) throw new Error('Tool arguments must not contain circular references.')
  ancestors.add(value)
  for (const child of Object.values(value)) assertJsonDepth(child, depth + 1, ancestors)
  ancestors.delete(value)
}

function assertToolArguments(value: unknown): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Tool arguments must be a JSON object.')
  }
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) {
    throw new Error('Tool arguments must be a plain JSON object.')
  }

  assertJsonDepth(value)
  let serialized: string
  try {
    serialized = JSON.stringify(value)
  } catch {
    throw new Error('Tool arguments must be serializable JSON.')
  }
  if (Buffer.byteLength(serialized, 'utf8') > MAX_TOOL_ARGUMENT_BYTES) {
    throw new Error(`Tool arguments exceed the ${MAX_TOOL_ARGUMENT_BYTES}-byte limit.`)
  }
}

function assertCallMetadata(options: ToolRouterCallOptions | undefined): void {
  if (options?.correlationId !== undefined) {
    if (
      typeof options.correlationId !== 'string' ||
      options.correlationId.length === 0 ||
      options.correlationId.length > MAX_CORRELATION_ID_CHARS ||
      /[\u0000-\u001f\u007f]/.test(options.correlationId)
    ) {
      throw new Error('Tool correlation ID is invalid.')
    }
  }
  if (options?.deadlineAt !== undefined) {
    if (!Number.isSafeInteger(options.deadlineAt) || options.deadlineAt <= Date.now()) {
      throw new Error('Tool deadline has expired or is invalid.')
    }
  }
}

async function connectWithAbort(
  client: Client,
  transport: StreamableHTTPClientTransport,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) throw createAbortError()

  const connectPromise = client.connect(transport)
  if (!signal) {
    await connectPromise
    return
  }

  let onAbort: (() => void) | undefined
  const abortPromise = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(createAbortError())
    signal.addEventListener('abort', onAbort, { once: true })
    if (signal.aborted) onAbort()
  })

  try {
    await Promise.race([connectPromise, abortPromise])
  } catch (error) {
    await transport.close().catch(() => undefined)
    await client.close().catch(() => undefined)
    void connectPromise.catch(() => undefined)
    throw error
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort)
  }
}

class ToolRouterMcpClientImpl implements ToolRouterMcpClient {
  private closed = false

  constructor(
    private readonly client: Client,
    private readonly transport: StreamableHTTPClientTransport,
  ) {}

  async listTools(signal?: AbortSignal): Promise<Tool[]> {
    this.assertOpen()
    if (signal?.aborted) throw createAbortError()
    const response = await this.client.listTools(undefined, signal ? { signal } : undefined)
    return response.tools
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
    options: ToolRouterCallOptions = {},
  ): Promise<CallToolResult> {
    this.assertOpen()
    if (options.signal?.aborted) throw createAbortError()
    if (
      typeof name !== 'string' ||
      name.trim().length === 0 ||
      name !== name.trim() ||
      name.length > MAX_TOOL_NAME_CHARS ||
      /[\u0000-\u001f\u007f]/.test(name)
    ) {
      throw new Error('Tool name is invalid.')
    }
    assertToolArguments(args)
    assertCallMetadata(options)

    const metadata = {
      ...(options.correlationId ? { 'mcpworkers/correlationId': options.correlationId } : {}),
      ...(options.deadlineAt ? { 'mcpworkers/deadlineAt': options.deadlineAt } : {}),
    }
    const params = {
      name,
      arguments: args,
      ...(Object.keys(metadata).length > 0 ? { _meta: metadata } : {}),
    }
    const requestEnvelope = {
      jsonrpc: '2.0',
      id: '0'.repeat(32),
      method: 'tools/call',
      params,
    }
    if (Buffer.byteLength(JSON.stringify(requestEnvelope), 'utf8') > MAX_TOOL_REQUEST_BYTES) {
      throw new Error(`Serialized MCP tool request exceeds the ${MAX_TOOL_REQUEST_BYTES}-byte limit.`)
    }

    return await this.client.callTool(
      params,
      CallToolResultSchema,
      options.signal ? { signal: options.signal } : undefined,
    ) as CallToolResult
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    await this.client.close().catch(async (error: unknown) => {
      await this.transport.close().catch(() => undefined)
      throw error
    })
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('Tool Router client is closed.')
  }
}

export async function connectToolRouterClient(
  options: ToolRouterClientOptions,
): Promise<ToolRouterMcpClient> {
  const endpoint = assertLoopbackEndpoint(options.endpoint)
  assertCallerToken(options.callerToken)

  const connectTimeoutMs = options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS
  if (!Number.isSafeInteger(connectTimeoutMs) || connectTimeoutMs < 100 || connectTimeoutMs > MAX_CONNECT_TIMEOUT_MS) {
    throw new Error(`Tool Router connection timeout must be between 100 and ${MAX_CONNECT_TIMEOUT_MS} milliseconds.`)
  }
  const timeoutSignal = AbortSignal.timeout(connectTimeoutMs)
  const connectionSignal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal

  const transport = new StreamableHTTPClientTransport(endpoint, {
    requestInit: {
      headers: { Authorization: `Bearer ${options.callerToken}` },
      redirect: 'error',
    },
    redirectPolicy: 'same-origin',
    reconnectionOptions: {
      maxReconnectionDelay: 1_000,
      initialReconnectionDelay: 100,
      reconnectionDelayGrowFactor: 1,
      maxRetries: 0,
    },
  })
  const client = new Client(
    { name: 'multi-ai-aggregator', version: '0.1.4' },
    { capabilities: {} },
  )

  try {
    await connectWithAbort(client, transport, connectionSignal)
    return new ToolRouterMcpClientImpl(client, transport)
  } catch (error) {
    await transport.close().catch(() => undefined)
    await client.close().catch(() => undefined)
    if (timeoutSignal.aborted && !options.signal?.aborted) {
      throw new Error('Tool Router connection timed out.')
    }
    throw error
  }
}
