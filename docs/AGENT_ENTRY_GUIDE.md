# Multi-AI Aggregator — Agent Entry Point

**Status:** Maintained project navigation and operational context for AI agents and contributors  
**Last reviewed:** 2026-12-01  
**Audience:** ChatGPT, delegated agents, developers, reviewers and maintainers

> Read this file first. It is the compact entry point, not a substitute for source code, tests, accepted ADRs or specialist contracts. Follow its links and inspect only the files needed for the current task.

## 1. Fast start

For each task:

1. Read this guide and the relevant specialist document linked below.
2. Check `git status --short --branch`, `git diff --stat`, and the exact files you intend to change.
3. Preserve all pre-existing user changes and untracked files. Never use `git reset`, `git checkout --`, `git clean`, `git add .` or `git add -A` as routine shortcuts.
4. Implement the smallest useful vertical slice. Do not start a broad audit for a narrow task.
5. Run focused tests, then the relevant project checks.
6. Update the owning documentation when implementation, contracts, status or operational knowledge changes.
7. Report exact files, checks and outcomes; distinguish automated tests from real-browser/provider validation.

**Current working-copy warning (2026-12-01):** the local `main` branch has a substantial pre-existing, uncommitted Provider Runtime/API-provider worktree, including modified README/package/IPC/preload/types/UI files, new provider runtime sources/tests, and local audit/forensic artifacts. Treat these as user-owned changes. Inspect before editing; do not stage or commit them unless explicitly instructed. Forensic material under `docs/archive/forensics/` and audit reports under `docs/archive/audits/` must remain untouched.

## 2. Product purpose and system map

Multi-AI Aggregator is a local Electron application for orchestrating AI providers through two distinct integration paths:

| Area | Responsibility | Current status |
|---|---|---|
| Electron Main | Owns task lifecycle, provider services, browser bridge, IPC validation and application lifecycle | Implemented |
| Renderer | React UI for model requests, batches, synthesis, browser connectors and API provider profiles | Implemented; current API-provider UI changes are in the working tree |
| Preload | Narrow, validated `contextBridge` API; no Node integration in Renderer | Implemented |
| Zen Extension | Browser-side adapter for supported web-chat tabs; communicates over authenticated loopback WebSocket | Current browser extension implementation |
| Zen Bridge / Connector Registry | Pairing, connector identity, heartbeat, task routing, provider-to-connector affinity and cancellation | Implemented for Zen |
| Browser Discovery | Read-only process/profile-candidate discovery, Windows provider and OS provider abstraction | Windows production path implemented; Unix activation deferred |
| Provider Runtime | Adapter contract and generic documented OpenAI-compatible API/local endpoint execution | New additive implementation present in current uncommitted worktree; verify before treating as released |
| MCPWorkers | Separate project intended to own Worker lifecycle and the future MCP tool data plane | Not embedded in this repository; Aggregator MCP client/tool dispatcher is not implemented |
| Existing LocalMCP / LocalMCP Tunnel | User-owned development tooling | Explicitly out of scope; do not inspect, reconfigure, restart, migrate or remove |

### Important distinction: “workers” and provider adapters

This repository does not currently contain a generic MCP Worker process manager. The folder `src/main/providers/` contains in-process AI **provider adapters** and their orchestration service; it is not MCPWorkers and does not launch arbitrary local MCP servers. The browser web-chat path is implemented separately by `src/main/zen/` and `zen-extension/`.

## 3. Architecture and ownership boundaries

### Browser web-chat path

`Renderer → validated preload API → Electron Main / ZenBridge → authenticated loopback WebSocket → Zen Extension background → provider content automation → existing browser tab`

- Main owns task IDs, batch membership, lifecycle transitions and terminal-state arbitration.
- Extension owns per-task automation controllers and tab routing.
- Content scripts interact with provider pages.
- Renderer presents state; it must not invent or prematurely commit task status.
- Browser process discovery does not prove extension connectivity, tab presence or provider authentication.

### OpenAI-compatible API/local-runtime path

`Renderer → validated IPC → Electron Main / ProviderService → ProviderRuntime → OpenAICompatibleProviderAdapter → configured HTTPS API or loopback endpoint`

- This is additive and separate from the free web-chat sessions.
- Remote endpoints require HTTPS; plain HTTP is restricted to loopback.
- API keys are encrypted with Electron `safeStorage`; raw secrets must never enter Renderer state, logs or diagnostics.
- The adapter currently uses documented `/models` and `/chat/completions` endpoints with SSE collection.
- Do not claim tool/function calling, multimodal support, incremental Renderer streaming or web-session reuse unless later implementation and tests establish them.

### MCP tool-use target (not implemented)

MCPWorkers is a separate repository and is intended to own Worker process lifecycle and the future MCP data plane. Aggregator-side MCP client, scoped tool dispatcher, approval flow and model/tool continuation loop remain planned. Do not implement a second local MCP runtime inside this application and do not treat MCPWorkers control-plane APIs as an MCP `tools/call` transport.

## 4. Authoritative source map

| Task / question | Start here |
|---|---|
| Repository layout, generated files and cleanup boundaries | [Project Structure](PROJECT_STRUCTURE.md) |
| Full documentation index | [Documentation Index](README.md) |
| Browser integration target, invariants and migration boundary | [Browser Integration Architecture](BROWSER_INTEGRATION_ARCHITECTURE.md) |
| Browser implementation stages and acceptance criteria | [Browser Integration Roadmap](BROWSER_INTEGRATION_ROADMAP.md) |
| Accepted browser architecture decision | [ADR 0001](adr/0001-user-browser-first-integration.md) |
| Main/Extension task lifecycle and cancellation contract | [Cancellation Protocol](CANCELLATION_PROTOCOL.md) |
| Provider Runtime planning and historical direction | [Provider Runtime Architecture](PROVIDER_RUNTIME_ARCHITECTURE.md), [Provider Runtime Roadmap](PROVIDER_RUNTIME_ROADMAP.md) |
| Current generic API/local endpoint behavior | [OpenAI-Compatible Provider Profiles](OPENAI_COMPATIBLE_PROVIDER.md) |
| DeepSeek integration boundary and rejected approaches | [DeepSeek Integration Status](DEEPSEEK_INTEGRATION_STATUS.md) |
| Readiness evidence and browser automation blockers | [Provider Runtime Readiness Baseline](PROVIDER_RUNTIME_BASELINE.md) |
| Zen XPI build/update/pairing | [Zen Extension Packaging](ZEN_EXTENSION_PACKAGING.md) |
| Build, diagnostics and release | [Scripts Guide](../scripts/README.md), [Release Process](RELEASE_PROCESS.md) |

Historical audits and forensic records under `docs/archive/` are evidence from particular snapshots, not the current source of truth. Prefer current source, tests, accepted ADRs and maintained specialist docs.

## 5. Implementation entry points

### Electron application

- `src/main/main.ts` — application startup/shutdown; constructs ZenBridge and ProviderService.
- `src/main/ipc.ts` — Main IPC handlers and trusted-sender validation.
- `preload/preload.cjs` — narrow Renderer API and event validation.
- `src/shared/types.ts` — shared IPC/event/configuration contracts.
- `src/renderer/App.tsx`, `src/renderer/styles.css` — application UI composition and styling.

### Browser integration

- `src/main/zen/bridge.ts` — WebSocket bridge, task dispatch, batch operations, cancellation and synthesis routing.
- `src/main/zen/connector-registry.ts` — connector identity, connection ownership, heartbeat and provider affinity.
- `src/main/zen/protocol.ts` — bridge protocol contracts.
- `src/main/browser/browser-discovery.ts` — browser discovery service and platform provider registry.
- `src/main/browser/unix-browser-discovery.ts` — retained Unix discovery implementation; not active in the current Windows production runtime.
- `zen-extension/background.js` — extension bridge and task routing.
- `zen-extension/content/` — provider-page automation.
- `zen-extension/manifest.json` — extension version and permissions.

### API/local Provider Runtime

- `src/main/providers/provider-runtime.ts` — transport-neutral provider adapter contract and runtime registry.
- `src/main/providers/openai-compatible-adapter.ts` — documented OpenAI-compatible HTTP/SSE adapter.
- `src/main/providers/provider-service.ts` — profile persistence, secure key handling, task/batch orchestration and synthesis.
- `src/main/synthesis/prompt.ts` — synthesis prompt construction.
- `src/renderer/components/RuntimeProvidersPanel.tsx` — API provider profile and batch UI.

### Tests and scripts

- `scripts/*.test.mjs` — Node test-runner unit/integration/security suites.
- `scripts/smoke-runtime-providers.mjs` — isolated Electron UI smoke for API/local Provider Runtime; explicit opt-in required.
- `scripts/build-zen-extension.mjs` — reproducible XPI build and package checks.
- `scripts/e2e-send.mjs`, `scripts/integration-zen.mjs`, `scripts/_live.mjs` — live-provider diagnostics; never run without explicit user authorization and required safety flags.

## 6. Current status snapshot

This is a navigation snapshot, not a release declaration. Re-check the current Git tree and tests before relying on any status.

### Established in maintained docs / prior verification

- Zen bridge supports multiple extension connector instances with independent ownership, heartbeat/reconnect handling and provider-level connector affinity.
- Main owns task lifecycle and cancellation arbitration; late events must not overwrite terminal task states.
- Windows browser process discovery is implemented and path-independent; process discovery remains separate from extension/session readiness.
- Unix discovery activation and native macOS/Linux production validation are explicitly deferred until after the Windows production release.
- The browser automation path has unresolved real authenticated provider E2E validation. Deterministic tests do not establish live provider compatibility.
- CI is Windows-based because the current extension packaging script uses Windows PowerShell. Keep CI spend at $0; do not add paid runners/services.

### Present in the inspected working tree on 2026-12-01 (uncommitted)

Validation performed against this working tree on 2026-12-01: `npm run typecheck` passed; `npm run test:security` passed **139/139** tests; `git diff --check` passed; the opt-in `smoke:runtime` passed with an isolated temporary Electron profile, including profile creation, API batch execution and batch synthesis. This does not establish live-provider E2E or a packaged installer/release.

A follow-up reliability slice tightened the OpenAI-compatible SSE adapter: EOF without `[DONE]` is an incomplete error, response accumulation is capped at 1,000,000 characters and raw SSE input at 4,000,000 characters, and bounded partial text survives timeout/stream errors. ProviderService no longer labels every partial result as user cancellation; only an explicit cancellation outcome receives `cancelled` status.

- A generic OpenAI-compatible Provider Runtime with profile management, secure API-key storage, individual and batch tasks, cancellation and batch synthesis has been added across Main, preload/IPC, shared types and Renderer.
- Dedicated tests and an opt-in isolated runtime smoke script are present.
- Documentation for API/local endpoint profiles and the doxdk DeepSeek desktop wrapper has been added.
- These changes are not yet a verified release or published commit. Run checks against the current tree and inspect diffs before making further changes.

### Not implemented / not established

- A general Aggregator MCP client and MCP `tools/call` dispatcher.
- A complete autonomous model → plan → approved tool execution → feedback → verification loop.
- Browser-neutral connector abstraction and production connectors for browser families beyond the current Zen implementation.
- Real authenticated provider E2E parity across all supported web-chat providers and browser profiles.
- Tool/function calling and multimodal support in the OpenAI-compatible adapter.

## 7. Priority work queue

Use this ordering as the default until current tests or the user explicitly reprioritize it:

1. **Stabilize and verify the current API/local Provider Runtime worktree.** Inspect the complete diff; run typecheck, provider-focused suites, full automated tests and the isolated runtime smoke with its explicit opt-in. Fix only demonstrated defects. Confirm secret redaction, profile persistence, cancellation races, batch correlation and synthesis context bounds.
2. **Update the API provider documentation from verified behavior.** Keep the free web-chat versus billed API distinction explicit. Record limitations and tests, not aspirations.
3. **Reassess browser web-chat readiness separately.** Close the documented P1 gaps with deterministic DOM-level tests and user-authorized real-browser checks. Do not submit prompts to live accounts without explicit consent.
4. **Resume browser-neutral connector work only after the current production path is stable.** Preserve Zen parity and Main-owned task/cancellation semantics.
5. **MCPWorkers integration is a separate planned workstream.** First establish the external MCPWorkers transport contract; then add a least-privilege Aggregator client and bounded tool dispatcher. Do not bypass the missing data-plane contract.

## 8. Routine commands and validation

Run from the repository root (Windows / PowerShell unless noted):

```powershell
npm ci
npm run typecheck
npm run test:security
npm run build:extension
npm run pack
npm run dist
```

For the new API/local Provider Runtime UI smoke, the script requires an explicit isolated-profile opt-in:

```powershell
$env:MAI_ALLOW_ISOLATED_RUNTIME_SMOKE = "1"
npm run smoke:runtime
```

Do not confuse `npm run test:security` (automated tests) with a full security audit or live-provider E2E. `npm run build` is part of the test script. Use `git diff --check` after edits. Use `npm audit --omit=dev` for the production dependency audit when dependency state is part of the task.

### Live diagnostics safety

- Never run live send scripts unless the user explicitly authorizes real provider prompts in that turn.
- App-launching scripts may affect local app state; use only the isolated smoke path when specified.
- Do not inspect browser cookie databases, decrypt browser credentials, copy cookies, or scrape private browser storage.
- Do not modify the user's normal Zen profile or installed extension without explicit consent.
- Never put pairing tokens, API keys, cookies, passwords, prompts or provider responses into logs, screenshots, commits or docs.

## 9. Change-management invariants

- Preserve user working-tree changes and forensic artifacts.
- Stage explicit file paths only; never `git add .` or `git add -A`.
- Do not commit unrelated user changes. Do not push unless explicitly requested.
- Use Conventional Commits for scoped, verified changes.
- Keep the browser path and API/local Provider Runtime as separate transports.
- No blind resubmission when submission outcome is unknown.
- Cancellation is cooperative; it cannot retract a prompt already accepted by a remote provider.
- No secret exposure to Renderer or logs; validate all IPC and external payloads in Main.
- No unsupported claim of browser, provider, OS or MCP capability.
- Accepted ADRs and current source/tests outrank proposals and historical audits.

## 10. Agent handoff format

Every implementation handoff should state:

1. **Changed:** exact files and behavior.
2. **Verified:** exact commands and pass/fail counts.
3. **Not verified:** live browser/provider, packaged or OS scope not exercised.
4. **Working tree:** pre-existing changes preserved; exact files staged/committed if applicable.
5. **Next:** one concrete next task, with blockers.
