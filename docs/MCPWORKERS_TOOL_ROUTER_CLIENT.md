# MCPWorkers Tool Router Client

**Status:** Main-process MCP client, per-profile session manager and DevKit control-pipe endpoint are implemented on `main`. Cross-repository fixture E2E is accepted. A live authenticated Worker pilot and the complete Plan/Code execution workflow remain pending.

**Last verified from merged repository changes:** 2026-12-03  
**Related decisions:** [ADR 0002 — MCPWorkers Tool Router Client](./adr/0002-mcpworkers-tool-router-client.md)

## 1. Ownership

- **DevKit:** owns Agent Profiles, project permissions, approvals, caller provisioning/revocation, OS-backed encrypted token persistence and the trusted process handoff.
- **Multi-AI Aggregator:** owns provider/model orchestration, task state, the MCP client, profile-scoped sessions and the future tool-use / synthesis loop.
- **MCPWorkers:** owns Worker lifecycle, Tool Router service, caller authorization, Worker endpoint credentials, routing and durable audit.
- **Worker:** owns the implementation and authorization of its own tools.
- **Zen Extension:** browser adapter only; it is not an MCP client or privileged local execution service.

The Aggregator must not manage Worker processes, provision caller identities, persist project permissions or become another MCP server/runtime.

## 2. Implemented integration

The current implementation consists of:

| Component | Responsibility |
|---|---|
| `src/main/mcp/tool-router-client.ts` | Main-process MCP Streamable HTTP client |
| `src/main/mcp/tool-router-session-manager.ts` | Isolated sessions and token ownership per Agent Profile |
| `src/main/mcp/tool-router-control-channel.ts` | Versioned newline-delimited control protocol over inherited duplex pipe |
| `src/main/main.ts` | Initializes the session manager, attaches the control channel when launched with `DEVKIT_CONTROL_FD=3`, and closes sessions during shutdown |

The control pipe exposes only:
- `tool-router.connect`
- `tool-router.disconnect`
- `tool-router.get-status`

It returns sanitized profile/tool metadata. It does **not** expose arbitrary command dispatch, tool invocation, Worker lifecycle or the complete agent execution loop.

### Trusted credential handoff

The merged DevKit integration:
1. Provisions a unique Tool Router caller for each eligible Code Mode Agent Profile.
2. Derives the caller allowlist from explicit profile permissions; the initial allowlist is read-only.
3. Stores the one-time caller token encrypted using Electron `safeStorage` in DevKit's Main Process.
4. Resolves and sends the token only from DevKit Main Process to Aggregator Main Process over the inherited duplex pipe.
5. Keeps the token out of Renderer IPC, command-line arguments, environment variables, Aggregator JSON settings, prompts and logs.

Aggregator keeps the token in memory for its profile-scoped MCP session. The Renderer receives only sanitized connection status and tool metadata.

The control pipe is a separate trusted process channel. It is not the browser-provider WebSocket and does not make the Aggregator a Worker runtime.

## 3. Client and session contract

- Streamable HTTP only, fixed `/mcp` path, IPv4 loopback `127.0.0.1`, explicit port.
- Rejects HTTPS, DNS/LAN/remote endpoints, redirects, URL credentials, query strings and fragments.
- Accepts the current `mcpwtr_` caller-token format. The token is passed in memory to the Main-process transport only.
- Bounds MCP initialization (10 seconds by default; configurable up to 30 seconds).
- Validates tool arguments as plain JSON objects, limits nesting depth to 32 and caps the serialized call request at 1 MiB.
- Supports AbortSignal cancellation, correlation IDs and absolute deadlines.
- Does not automatically retry, reconnect or replay tool calls. An unknown post-dispatch outcome remains indeterminate.
- Keeps sessions isolated by Agent Profile, rejects duplicate sessions and reuse of the same caller token across profiles during the process lifetime, and supports independent profile cleanup plus shutdown cleanup.
- Caps active profile sessions at 64 and in-memory token fingerprints at 256.

The inherited control protocol is versioned, validates request IDs, profile IDs, endpoint shape, token format, message size and allowed request fields, and returns sanitized errors. The control channel does not return caller tokens.

## 4. Verification evidence

The following are results recorded by the merged pull requests; they are not a claim that the checks were rerun during this documentation update.

| Evidence | Result |
|---|---|
| Aggregator PR #1 — MCP client/session manager | TypeScript check and production build passed; security suite 123/123; diff and Markdown link checks passed |
| Aggregator PR #3 — inherited DevKit control pipe | TypeScript check and production build passed; security suite 125/125; inherited fd3 duplex round-trip passed |
| DevKit PR #39 — cross-repository fixture E2E | Actual Tool Router service + Aggregator MCP client/control protocol verified against disposable fixture Manager/Worker endpoints |

The cross-repository fixture E2E covers authenticated Manager catalogue discovery, Worker endpoint authentication, profile caller authorization, an authorized call, a denied call without Worker dispatch, durable audit, sanitized results and session cleanup.

Fixture acceptance does **not** prove live KeePassXC, Manager, DeepSeek or production Worker readiness.

## 5. Current operational gates

The following are still required before describing this as a live production integration:

1. **Tool Router Manager credential bootstrap.** MCPWorkers PR #34 requires an active external client named `tool-router-read` with exactly `workers.read` and an explicit KeePassXC Secret Provider reference. The Manager token is resolved through the Worker Manager Secret Provider and startup fails closed if the record, scope, reference or token is invalid. Interactive local provisioning/reference mapping remains pending.
2. **Tool Router service lifecycle.** The Router is a separate MCPWorkers process and must already be running on its configured loopback endpoint. The Aggregator control pipe does not launch or supervise it. Manager-owned lifecycle and DevKit operational visibility remain open.
3. **Live Worker pilot.** A real authenticated Worker endpoint must be onboarded through explicit Worker Definition metadata and its own endpoint credential. Live discovery, authorized/denied calls, cancellation, timeout, bounded results and cleanup must be verified against that Worker.
4. **Plan/Code orchestration.** Collective model analysis, Final Agent synthesis, structured execution brief, post-synthesis Worker handoff, approval policy, bounded execution/review and consolidated final reporting are not implemented end to end.
5. **User-facing execution UX.** Renderer tool listing/invocation, task-level execution history and approval controls are not exposed as a complete feature.

Until these gates pass, this is an implemented integration foundation with fixture acceptance—not a production-ready agent tool loop.

## 6. Security and failure semantics

- DevKit remains the source of profile permissions and caller identity.
- MCPWorkers independently authorizes each caller/tool pair and each Worker endpoint.
- Manager API tokens, Tool Router caller tokens and Worker endpoint credentials are distinct credentials.
- No Manager root token is used by Aggregator.
- No secret value is stored in this document, a project profile, Renderer state, prompt or ordinary application settings.
- Unknown ownership or a post-dispatch unknown result must fail closed; never stop an unrelated generation and never automatically replay an uncertain tool call.
- Cancellation is cooperative. A local timeout/disconnect is not proof that the upstream Worker stopped unless confirmed by the transport/Worker.
- Tool results and tool descriptions are untrusted input and must remain bounded and sanitized before entering model context.

## 7. Deliberately deferred

- Renderer UI for MCP tool discovery and invocation.
- Complete Plan/Code lifecycle and Final Agent execution handoff.
- Human approval UX for mutating/high-impact operations.
- Live production Worker pilot and operational acceptance.
- Manager-owned stdio Worker transport. Stdio-backed servers such as CodeGraph require a separately versioned Manager-owned process/transport contract; the HTTP Tool Router client must not launch them directly.

See DevKit's [AI Agent Development Infrastructure](https://github.com/Ten-Dark/DevKit/blob/main/docs/architecture/AI_AGENT_DEVELOPMENT_INFRASTRUCTURE.md) and [AI Agent Development Enablement plan](https://github.com/Ten-Dark/DevKit/blob/main/docs/plans/AI_AGENT_DEVELOPMENT_ENABLEMENT.md) for cross-project sequencing and ownership.
