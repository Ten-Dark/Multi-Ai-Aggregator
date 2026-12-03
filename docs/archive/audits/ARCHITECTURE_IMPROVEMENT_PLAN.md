# ARCHITECTURE_IMPROVEMENT_PLAN.md

**Project:** Multi-AI Aggregator  
**Project directory:** `C:\Users\Sondr\Projects\Multi-AI Aggregator`  
**Baseline commit:** `e81aec8c627ce04cfb932eada8db9595e22b6e74`  
**Date:** 2026-11-16  
**Author:** Agent 3 — QA & Architecture  
**Mode:** PLANNING ONLY (read-only, no source modifications)  
**Source documents:** `QA_ARCHITECTURE_ASSESSMENT.md`, `QA_FINDINGS_VERIFICATION.md`, `QA_IMPLEMENTATION_ROADMAP.md`

---

## 1. Architecture Overview (Current State)

```
┌─────────────────────────────────────────────────────────────┐
│ Renderer (React, src/renderer/App.tsx)                      │
│  └─ window.aggregator (contextBridge, preload/preload.cjs)  │
└─────────────────────────────────────────────────────────────┘
                        │ IPC (ipcMain.invoke/on)
┌─────────────────────────────────────────────────────────────┐
│ Electron Main (src/main/main.ts)                            │
│  ├─ window.ts (BrowserWindow, security config)              │
│  ├─ ipc.ts (IPC handlers + validation)                      │
│  └─ zen/bridge.ts (ZenBridge: WebSocket server + auth)      │
└─────────────────────────────────────────────────────────────┘
                        │ WebSocket (ws://127.0.0.1:45123-45134)
                        │   origin: moz-extension:// only
                        │   auth: bearer token (timingSafeEqual)
┌─────────────────────────────────────────────────────────────┐
│ Zen Extension Background (zen-extension/background.js)      │
│  ├─ Tab lifecycle (ensureTabs, createTab, focusWindow)      │
│  ├─ Session inspection (inspectModelSession, retries)       │
│  └─ Command dispatch (runCommand → executeAction)           │
└─────────────────────────────────────────────────────────────┘
                        │ browser.tabs.sendMessage
┌─────────────────────────────────────────────────────────────┐
│ Content Script (zen-extension/content/automation.js)        │
│  ├─ DOM automation (composer, send, read, blockers)         │
│  ├─ Adapter config (DUPLICATED from adapters.ts)            │
│  └─ Progress reporting (mai:progress)                       │
└─────────────────────────────────────────────────────────────┘
                        │ DOM interaction
┌─────────────────────────────────────────────────────────────┐
│ AI Services (chatgpt.com, chat.qwen.ai, chat.deepseek.com)  │
└─────────────────────────────────────────────────────────────┘

Alternative Playwright path:
Renderer → IPC → src/main/automation/browser-manager.ts → Playwright → AI Services
```

---

## 2. Architectural Improvements: Necessary vs Optional

### Necessary Changes (block testing, security, or correctness)

| # | Area | Finding | Current State | Required Change | Evidence | Effort | Value |
|---|------|---------|---------------|-----------------|----------|--------|-------|
| N-1 | Logging | R-02, R-07 | `scripts/_live.mjs` logs full `pairingCode` via `console.log` (lines 23, 25); `live.log` contains bearer token | Remove pairing code from all log output; log only `connected` boolean and `extensionVersion`; delete existing `live.log` | `scripts/_live.mjs` lines 23, 25; `live.log` lines 1-3 | 30 min | Critical — eliminates bearer token exposure |
| N-2 | IPC testability | R-01 | `assertModel`, `assertPrompt`, `validateSynthesisRequest` are module-private in `src/main/ipc.ts` | Export these functions for unit testing; keep validation logic inside IPC handlers | `src/main/ipc.ts` lines 8-75 | 1 hour | High — enables unit tests without Electron |
| N-3 | URL validation | R-05 | `src/main/window.ts` lines 38-40 pass `ELECTRON_RENDERER_URL` directly to `loadURL()` with no allowlist | Validate against allowlist (`http://localhost:5173`, `http://127.0.0.1:5173`, `file:`); reject all others | `src/main/window.ts` lines 38-40 | 1 hour | High — prevents renderer redirect |
| N-4 | Token rotation | R-02 | Token file `zen-bridge-token` created with `0o600` but never rotated | After fixing logging, delete token file to force regeneration on next start | `src/main/zen/bridge.ts` lines 116-127 | 15 min | High — invalidates exposed token |
| N-5 | Build verification | R-01 | No CI; no post-build test gate | Add CI pipeline that runs typecheck → unit → integration → build; gate on `*.log` containing `ws://127.0.0.1:` | No `.github/` directory | 1-2 days | High — prevents production builds with regressions |

### Optional Refactoring (improves maintainability, not blocking)

| # | Area | Finding | Current State | Suggested Change | Evidence | Effort | Value |
|---|------|---------|---------------|------------------|----------|--------|-------|
| O-1 | Adapter duplication | R-06 | `src/main/automation/adapters.ts` and `zen-extension/content/automation.js` contain identical adapter configs | Extract to shared JSON module (e.g., `src/shared/adapters.json`) imported by both; or generate extension config at build time from main config | `src/main/automation/adapters.ts`; `zen-extension/content/automation.js` | 1-2 days | Medium — prevents selector drift |
| O-2 | Error handling consistency | R-09, R-12 | Error codes inconsistent across layers (`BridgeError`, `AutomationError`, `MaiError`); `console.error` may log user data | Unify error code taxonomy; sanitize `console.error` to strip user prompts/AI response fragments | Multiple files; `src/shared/types.ts` `TaskErrorCode` | 1-2 days | Medium — improves debuggability and privacy |
| O-3 | Bridge lifecycle | — | `ZenBridge` constructs `http.Server` and `WebSocketServer` internally; hard to inject mocks | Accept optional factory parameters for `http.createServer` and `WebSocketServer` constructor | `src/main/zen/bridge.ts` lines 158-189 | 1 day | Medium — enables integration tests without real network |
| O-4 | Extension manifest | R-10 | `manifest_version: 2` with `background.scripts`, `browser_action`, `persistent: true` | Migrate to manifest v3 (`service_worker`, `action`, `host_permissions`) | `zen-extension/manifest.json` line 2 | 2-3 days | Medium — future compatibility with Zen Browser |
| O-5 | Dev-pairing mechanism | R-11 | `maybeApplyDevPairing()` reads `dev-pairing.json` from extension URL | Remove or gate behind build flag; absent in production anyway | `zen-extension/background.js` lines 105-117 | 30 min | Low — defense in depth |
| O-6 | Code signing | R-13 | `package.json` build config lacks `certificate`/`sign` fields | Configure `electron-builder` code signing for NSIS installer | `package.json` build config | 1-2 days | Low — Windows SmartScreen avoidance |
| O-7 | State management | — | Browser state (`running`, `progressModels`, `batchActive`, `synthesisActive`) scattered across `bridge.ts` and `browser-manager.ts` | Consider centralized state machine for operation lifecycle | `src/main/zen/bridge.ts`; `src/main/automation/browser-manager.ts` | 2-3 days | Low — improves observability |

---

## 3. Dependency Boundaries

### Current dependencies (from `package.json`)

**Production dependencies:**
- `playwright` 1.65.1 — browser automation (used by `browser-manager.ts`)
- `ws` ^8.23.0 — WebSocket library (used by `bridge.ts`)

**Dev dependencies:**
- `@types/node` 22.20.5, `@types/react` 19.3.0, `@types/react-dom` 19.3.0, `@types/ws` ^8.18.2
- `@vitejs/plugin-react` 6.3.0, `concurrently` 10.0.7, `cross-env` 7.0.3
- `electron` 45.3.2, `electron-builder` 26.18.0
- `react` 19.3.1, `react-dom` 19.3.1
- `typescript` 5.9.3, `vite` 8.3.8, `wait-on` 9.5.1

### Dependency boundary issues

| Issue | File | Impact | Recommendation |
|-------|------|--------|----------------|
| `ws` used directly in `bridge.ts` for both server and client | `src/main/zen/bridge.ts` | Tight coupling to `ws` API; mocking requires `jest.mock` or dependency injection | Accept `WebSocketServer` constructor as optional parameter for test injection |
| `playwright` imported in `browser-manager.ts` | `src/main/automation/browser-manager.ts` | Cannot unit-test without Playwright binary | Abstract behind interface; mock for unit tests |
| Electron `ipcMain` imported in `ipc.ts` | `src/main/ipc.ts` | Validation functions mixed with IPC registration | Separate pure validation functions into `src/main/validation.ts` for testability |
| `fs` used directly in `bridge.ts` for token file | `src/main/zen/bridge.ts` lines 116-127 | Token file path hardcoded to `dataDir/zen-bridge-token` | Accept token file path as constructor parameter for test override |

---

## 4. Type Safety Assessment

**Current state (CONFIRMED):**

| Aspect | Evidence | Assessment |
|--------|----------|------------|
| TypeScript strict mode | `tsconfig.json`: `"strict": true` | ✅ Enabled |
| `noEmit: false` | `tsconfig.json` | ✅ Build emits JS |
| `isolatedModules` | `tsconfig.json`: `"isolatedModules": true` | ✅ Safe for transpilation-only builds |
| `esModuleInterop` | `tsconfig.json`: `"esModuleInterop": true` | ✅ CommonJS/ESM interop |
| Shared types | `src/shared/types.ts` | ✅ Centralized type definitions |
| `MODEL_IDS` union type | `src/shared/types.ts` | ✅ `chatgpt` \| `qwen` \| `deepseek` |
| `TaskErrorCode` union | `src/shared/types.ts` | ✅ 8 validated error codes |
| IPC handler validation | `src/main/ipc.ts` | ✅ All handlers validate inputs |

**Type safety gaps:**

| Gap | File | Impact |
|-----|------|--------|
| Validation functions not exported | `src/main/ipc.ts` lines 8-26 | Cannot unit-test without importing IPC registration side effects |
| `ZenBridge` constructor dependencies not injectable | `src/main/zen/bridge.ts` lines 98-102 | Hard to mock `http.Server`/`WebSocketServer` in tests |
| Extension content script is plain JavaScript | `zen-extension/content/automation.js` | No type checking; selector typos fail at runtime |

**Recommended type safety improvements:**

1. Export validation functions from `src/main/ipc.ts` into a separate `src/main/validation.ts` module.
2. Add TypeScript checking for extension content script (or migrate to TypeScript with build step).
3. Add JSDoc type annotations to `zen-extension/background.js` if not migrating to TypeScript.

---

## 5. State Management Assessment

**Current distributed state:**

| State | Location | Scope | Persistence |
|-------|----------|-------|-------------|
| Pairing token | `src/main/zen/bridge.ts` `this.token` + `zen-bridge-token` file | Bridge process | Disk (0o600) |
| WebSocket socket | `src/main/zen/bridge.ts` `this.socket` | Bridge process | Memory |
| Authentication state | `src/main/zen/bridge.ts` `this.authenticated` | Bridge process | Memory |
| Pending commands | `src/main/zen/bridge.ts` `this.pending` Map | Bridge process | Memory |
| Running models | `src/main/zen/bridge.ts` `this.running` Set | Bridge process | Memory |
| Batch/synthesis locks | `src/main/zen/bridge.ts` `this.batchActive`, `this.synthesisActive` | Bridge process | Memory |
| Browser context/pages | `src/main/automation/browser-manager.ts` `this.context`, `this.pages` | Automation process | Memory |
| Extension tabs | `zen-extension/background.js` `state.tabs` | Extension | `browser.storage.local` |
| Extension pairing | `zen-extension/background.js` `maiPairing` | Extension | `browser.storage.local` |
| Extension status | `zen-extension/background.js` `maiStatus` | Extension | `browser.storage.local` |
| UI state | `src/renderer/App.tsx` React state | Renderer | Memory |

**Assessment:** State is appropriately scoped per process. No cross-process state synchronization issues identified. The `running`/`batchActive`/`synthesisActive` locks in `bridge.ts` prevent concurrent operations correctly (single-threaded event loop makes check-and-set atomic).

**Gap:** No automatic recovery from blocked states (R-09). State transitions from `blocked`/`login-required`/`manual-action` back to `logged-in` require manual user action. No watcher polls for state clearance.

---

## 6. Logging Architecture Assessment

**Current logging:**

| Location | Mechanism | Sensitivity |
|----------|-----------|-------------|
| `src/main/main.ts` | `console.error` | Low (uncaught exceptions) |
| `src/main/zen/bridge.ts` | `console.error` | Low (WebSocket server errors) |
| `src/main/automation/browser-manager.ts` | `console.error` | Medium (automation errors may include page content) |
| `src/main/window.ts` | `console.error` | Low (renderer load failures) |
| `scripts/_live.mjs` | `console.log` → `live.log` | HIGH (logs full pairing code) |
| `zen-extension/background.js` | None (no console logging) | N/A |

**Issues:**
1. `_live.mjs` logs full `pairingCode` (R-02, R-07) — must be fixed before any testing.
2. `console.error` in `browser-manager.ts` may include AI service error text or page content snippets (R-12).
3. No structured logging (no log levels, no JSON output).
4. No log rotation or size limits.

**Recommended logging architecture:**

| Level | Mechanism | Use case |
|-------|-----------|----------|
| `error` | `console.error` | Unexpected exceptions, IPC handler failures |
| `warn` | `console.warn` | Deprecated API usage, fallback paths |
| `info` | `console.info` | Lifecycle events (bridge start, connection, disconnection) |
| `debug` | `console.debug` (behind flag) | Detailed protocol traces, command payloads (no tokens) |

**Rule:** Never log `pairingCode`, `token`, `wsUrl` containing token, or user prompt/AI response text.

---

## 7. Implementation Priority by Value

| Priority | ID | Change | Finding | Effort | Value | Blocks Testing? |
|----------|----|--------|---------|--------|-------|-----------------|
| 1 | N-1 | Remove pairing code from `_live.mjs` logging | R-02, R-07 | 30 min | Critical | Yes |
| 2 | N-2 | Export IPC validation functions | R-01 | 1 hour | High | Yes |
| 3 | N-3 | Validate `ELECTRON_RENDERER_URL` | R-05 | 1 hour | High | No |
| 4 | N-4 | Rotate bridge token | R-02 | 15 min | High | No |
| 5 | N-5 | Add CI pipeline | R-01 | 1-2 days | High | No |
| 6 | O-1 | Deduplicate adapter config | R-06 | 1-2 days | Medium | No |
| 7 | O-2 | Unify error handling + sanitize logs | R-09, R-12 | 1-2 days | Medium | No |
| 8 | O-3 | Bridge dependency injection | — | 1 day | Medium | No |
| 9 | O-4 | Manifest v3 migration | R-10 | 2-3 days | Medium | No |
| 10 | O-5 | Remove dev-pairing | R-11 | 30 min | Low | No |
| 11 | O-6 | Code signing | R-13 | 1-2 days | Low | No |
| 12 | O-7 | Centralized state machine | — | 2-3 days | Low | No |

---

## 8. Consistency Check

This plan is consistent with:

- `QA_ARCHITECTURE_ASSESSMENT.md` — all 15 findings referenced accurately
- `QA_FINDINGS_VERIFICATION.md` — all findings confirmed CONFIRMED
- `QA_IMPLEMENTATION_ROADMAP.md` — phases P1-P4 align with N-/O- priorities above
- `TEST_COVERAGE_MATRIX.md` — test IDs map to source files and findings

**No source code was modified.** All recommendations are planning-only.
