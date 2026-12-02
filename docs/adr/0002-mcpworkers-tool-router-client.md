# ADR 0002 — Main-process MCPWorkers Tool Router client

- **Status:** Accepted implementation boundary
- **Date:** 2026-12-02
- **Decision owners:** Multi-AI Aggregator project
- **Related decision:** DevKit ADR-0004 and MCPWorkers ADR-015

## Context

MCPWorkers Tool Router v1 is a separate loopback Streamable HTTP data-plane process. It routes to already-running, explicitly declared Worker HTTP endpoints; it does not own Worker lifecycle. Its caller records enforce a per-caller tool allowlist but do not carry project/profile identity.

DevKit owns project Agent Profiles, permission intent, approvals and caller provisioning. Multi-AI Aggregator owns model orchestration and the agent-side MCP client/tool loop. Aggregator must not duplicate DevKit's profile catalogue or create a second MCP runtime.

## Decision

1. Implement only a thin MCP SDK client in Electron Main, plus a session manager keyed by the Agent Profile ID supplied by a trusted caller.
2. Restrict endpoints to explicit `http://127.0.0.1:<port>/mcp` loopback URLs. Reject DNS names, LAN/remote addresses, HTTPS, redirects, URL credentials, query strings and fragments.
3. Accept the Tool Router caller token only as an in-memory Main-process input. Never persist it in Aggregator settings, expose it to Renderer/preload, include it in prompts or log it.
4. Keep one independent caller token/allowlist per Agent Profile. The current Tool Router caller schema has no project/profile field; Aggregator must not reuse one session or token across profiles.
5. Propagate per-call AbortSignal, correlation ID and absolute deadline. Bound serialized arguments before dispatch. Do not retry or replay calls after an unknown outcome.
6. Do not expose renderer IPC, UI or general tool execution until the trusted DevKit credential/profile handoff, explicit approval model and Plan/Code task contract are accepted.
7. Aggregator does not start, stop, install, configure or otherwise own Worker processes. MCPWorkers remains the sole Worker runtime and execution boundary.
5. Propagate per-call AbortSignal, correlation ID and absolute deadline. Accept only plain JSON-object arguments, bounded to 32 nesting levels, and cap the complete serialized MCP `tools/call` request at 1 MiB. Do not retry or replay calls after an unknown outcome.
- The session manager keeps independent clients by Agent Profile, rejects duplicate sessions and rejects reuse of one caller token across profiles for the lifetime of the process using an in-memory SHA-256 fingerprint. It does not store raw tokens or profile configuration; app-shutdown and trusted orchestration lifecycle wiring remain pending.

- The session manager keeps independent clients by Agent Profile, rejects duplicate sessions and rejects reuse of one caller token across profiles using an in-memory SHA-256 fingerprint. It does not store raw tokens or profile configuration.
- The current implementation is a Main-process protocol foundation, not a complete user-facing tool feature.
- DevKit must supply the correct profile-scoped caller token through a future trusted handoff; Aggregator does not provision or persist it.
- Fixture-backed tests validate loopback MCP initialization, discovery, tool calls, cancellation, input bounds and profile-session isolation. A real authenticated Worker pilot remains a separate release gate.
