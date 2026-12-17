import { createHash } from 'node:crypto'
import {
  connectToolRouterClient,
  type ToolRouterCallOptions,
  type ToolRouterClientOptions,
  type ToolRouterMcpClient,
} from './tool-router-client.js'
import type { CallToolResult, Tool } from '@modelcontextprotocol/sdk/types.js'

const PROFILE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/
const MAX_PROFILE_SESSIONS = 64
const MAX_TOKEN_FINGERPRINTS = 256

interface PendingConnection {
  controller: AbortController
  completion: Promise<void>
}

function assertProfileId(profileId: string): void {
  if (typeof profileId !== 'string' || !PROFILE_ID_PATTERN.test(profileId)) {
    throw new Error('Agent Profile ID is invalid.')
  }
}

function fingerprintToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

export class ToolRouterSessionManager {
  private readonly sessions = new Map<string, ToolRouterMcpClient>()
  private readonly pending = new Map<string, PendingConnection>()
  private readonly tokenOwners = new Map<string, string>()
  private closed = false

  async connect(profileId: string, options: ToolRouterClientOptions): Promise<void> {
    this.assertOpen()
    assertProfileId(profileId)
    if (this.sessions.has(profileId) || this.pending.has(profileId)) {
      throw new Error('A Tool Router session already exists for this Agent Profile.')
    }
    if (this.sessions.size + this.pending.size >= MAX_PROFILE_SESSIONS) {
      throw new Error(`Tool Router profile session limit (${MAX_PROFILE_SESSIONS}) has been reached.`)
    }
    if (options.signal?.aborted) throw new Error('Tool Router connection was cancelled.')
    if (typeof options.callerToken !== 'string') throw new Error('Tool Router caller token is required.')

    const tokenFingerprint = fingerprintToken(options.callerToken)
    const tokenOwner = this.tokenOwners.get(tokenFingerprint)
    if (tokenOwner && tokenOwner !== profileId) {
      throw new Error('A Tool Router caller token cannot be shared across Agent Profiles.')
    }
    const reservedTokenFingerprint = !tokenOwner
    if (reservedTokenFingerprint && this.tokenOwners.size >= MAX_TOKEN_FINGERPRINTS) {
      throw new Error(`Tool Router token fingerprint limit (${MAX_TOKEN_FINGERPRINTS}) has been reached.`)
    }
    // Reserve before the first await so concurrent profiles cannot claim the same token.
    this.tokenOwners.set(tokenFingerprint, profileId)

    const controller = new AbortController()
    const abortFromCaller = () => controller.abort()
    options.signal?.addEventListener('abort', abortFromCaller, { once: true })
    if (options.signal?.aborted) abortFromCaller()
    const pending: PendingConnection = { controller, completion: Promise.resolve() }
    this.pending.set(profileId, pending)

    const operation = (async () => {
      const client = await connectToolRouterClient({ ...options, signal: controller.signal })
      if (this.closed || controller.signal.aborted) {
        await client.close()
        throw new Error('Tool Router connection was cancelled.')
      }
      this.sessions.set(profileId, client)
    })()
    pending.completion = operation.then(() => undefined, () => undefined)

    let connected = false
    try {
      await operation
      connected = true
    } finally {
      options.signal?.removeEventListener('abort', abortFromCaller)
      if (this.pending.get(profileId) === pending) this.pending.delete(profileId)
      // A failed handshake must not permanently consume capacity. Keep reservations
      // from earlier successful sessions to prevent cross-profile token replay.
      if (
        !connected
        && reservedTokenFingerprint
        && this.tokenOwners.get(tokenFingerprint) === profileId
      ) {
        this.tokenOwners.delete(tokenFingerprint)
      }
    }
  }

  getConnectedProfiles(): string[] {
    this.assertOpen()
    return [...this.sessions.keys()].sort()
  }

  async listTools(profileId: string, signal?: AbortSignal): Promise<Tool[]> {
    return await this.requireSession(profileId).listTools(signal)
  }

  async callTool(
    profileId: string,
    name: string,
    args: Record<string, unknown>,
    options?: ToolRouterCallOptions,
  ): Promise<CallToolResult> {
    return await this.requireSession(profileId).callTool(name, args, options)
  }

  async closeProfile(profileId: string): Promise<void> {
    assertProfileId(profileId)
    const pending = this.pending.get(profileId)
    pending?.controller.abort()
    await pending?.completion

    const client = this.sessions.get(profileId)
    this.sessions.delete(profileId)
    await client?.close()
  }

  async closeAll(): Promise<void> {
    if (this.closed) return
    this.closed = true
    const pending = [...this.pending.values()]
    for (const connection of pending) connection.controller.abort()
    await Promise.all(pending.map((connection) => connection.completion))

    const clients = [...this.sessions.values()]
    this.sessions.clear()
    const results = await Promise.allSettled(clients.map((client) => client.close()))
    const failures = results.flatMap((result) => result.status === 'rejected' ? [result.reason] : [])
    if (failures.length > 0) throw new AggregateError(failures, 'One or more Tool Router sessions failed to close.')
  }

  private requireSession(profileId: string): ToolRouterMcpClient {
    this.assertOpen()
    assertProfileId(profileId)
    const client = this.sessions.get(profileId)
    if (!client) throw new Error('No Tool Router session is connected for this Agent Profile.')
    return client
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('Tool Router session manager is closed.')
  }
}
