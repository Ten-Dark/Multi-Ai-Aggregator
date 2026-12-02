# MCPWorkers Tool Router Client

## Status

The Main-process MCP client and per-Agent-Profile session manager are implemented as a foundation and covered by fixture-backed tests. This is not yet a user-facing tool execution feature: no renderer IPC, UI, browser tool loop, approval flow, DevKit credential handoff or real Worker pilot is wired.
The Main-process MCP client and per-Agent-Profile session manager are implemented as a foundation and covered by 10 fixture-backed tests. This is not yet a user-facing tool execution feature: no renderer IPC, UI, browser tool loop, approval flow, DevKit credential handoff or real Worker pilot is wired.
## Ownership

- **DevKit:** owns Agent Profiles, project permissions, approvals and provisioning a distinct Tool Router caller identity/allowlist per project/profile.
- **Multi-AI Aggregator:** owns model orchestration, task state, the thin MCP client, tool-loop policy and final synthesis/reporting.
- **MCPWorkers:** owns Worker lifecycle, endpoint credentials, Tool Router authorization and execution routing.
- **Worker:** executes only its declared and authorized tools.

Aggregator must not become another MCP server/runtime, manage Worker processes, provision caller identities or persist project permissions.

## Client contract

- Bounds MCP initialization to 10 seconds by default (configurable up to 30 seconds) and supports caller cancellation while connecting.

- Streamable HTTP only, fixed `/mcp` path, IPv4 loopback `127.0.0.1`, explicit port.
- Rejects HTTPS, DNS hostnames, LAN/remote addresses, redirects, URL credentials, query strings and fragments.
- Accepts only the current `mcpwtr_` caller-token format. The token is passed in memory to the Main-process transport; it is not written to disk, returned to Renderer or logged.
- `listTools()` and `callTool()` use the MCP SDK. Calls support AbortSignal cancellation, a correlation ID and an absolute deadline.
- Arguments must be plain JSON objects, are capped at 32 levels of nesting, and the complete serialized MCP `tools/call` request is capped at 1 MiB before dispatch.
- No automatic retry or replay is performed. An unknown post-dispatch outcome must remain indeterminate.

`src/main/mcp/tool-router-session-manager.ts` keeps separate live MCP sessions by Agent Profile ID. It rejects duplicate sessions, never falls back to another profile's session, and closes profiles independently or all sessions during shutdown.

## Project/profile isolation limitation

`src/main/mcp/tool-router-session-manager.ts` keeps separate live MCP sessions by Agent Profile ID. It rejects duplicate sessions and reuse of the same caller token across profiles for the lifetime of the process (using in-memory SHA-256 fingerprints, never storing raw token values), never falls back to another profile's session, and provides independent `closeProfile()` / `closeAll()` lifecycle methods. Wiring those methods into the app shutdown and trusted orchestration lifecycle remains pending.

The caller token must arrive through a future trusted DevKit → Aggregator Main-process handoff. Do not add a renderer token field, persist the token in Aggregator JSON settings, put it in prompts, or reuse Manager API / Worker endpoint credentials.

## Deliberately deferred

- DevKit → Aggregator secure credential/profile handoff.
- Renderer IPC or UI for listing/executing tools.
- Structured Plan/Code tool-use loop, approval policy and task-level execution history.
- Real authenticated Worker pilot and cross-project end-to-end test.
- Any stdio Worker process lifecycle integration; that remains a separate MCPWorkers Manager-owned proposal.

A successful fixture test proves the client protocol and local request behavior only. It does not prove production Worker readiness or project authorization by itself.
