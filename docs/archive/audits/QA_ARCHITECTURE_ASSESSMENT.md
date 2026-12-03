# QA_ARCHITECTURE_ASSESSMENT.md

**Project:** Multi-AI Aggregator  
**Project directory:** `C:\Users\Sondr\Projects\Multi-AI Aggregator`  
**Baseline commit:** `e81aec8c627ce04cfb932eada8db9595e22b6e74`  
**Assessment date:** 2026-11-16  
**Assessment mode:** READ-ONLY inspection (no code executed, no files modified)  
**Auditor:** Agent 3 — QA & Architecture Assessment (independent retry)  
**Classification:** INTERNAL — contains security-relevant findings  

---

## 1. Executive Summary

The Multi-AI Aggregator is a local Electron application (v0.1.0) that automates interaction with ChatGPT, Qwen, and DeepSeek through a Zen Browser WebExtension, a local WebSocket bridge, and Playwright-driven browser automation. The architecture is coherent and security-conscious in several areas (contextIsolation, sandboxed renderer, loopback-only WebSocket, constant-time token comparison, input validation on all IPC handlers). However, **there is no automated test suite, no CI/CD configuration, and no formal QA infrastructure.** Several HIGH-severity security findings exist in the form of a bearer token written to `live.log` on disk. Functional coverage is partial: ChatGPT and Qwen were demonstrated working in guest mode via probe data; DeepSeek was never successfully tested (on sign-in page during all probes); synthesis was never performed. Production readiness is **low** until tests are added, security findings are remediated, and end-to-end coverage is extended to DeepSeek and synthesis.

**Overall readiness rating: NOT PRODUCTION READY.**  
**Primary blocker:** Zero automated tests; HIGH-severity token exposure in logs; unverified DeepSeek and synthesis paths.

---

## 2. Current Architecture

### 2.1 High-level data flow

```
Renderer (React, src/renderer/App.tsx)
        | IPC via contextBridge (preload/preload.cjs)
        v
Electron Main (src/main/main.ts)
        | IPC handlers (src/main/ipc.ts)
        v
ZenBridge (src/main/zen/bridge.ts)
        | WebSocket (ws://127.0.0.1:45123-45134, token-authenticated)
        v
Zen Extension Background (zen-extension/background.js)
        | browser.tabs.sendMessage
        v
Content Script (zen-extension/content/automation.js)
        | DOM automation on AI service pages
        v
AI Services (chatgpt.com, chat.qwen.ai, chat.deepseek.com)
```

An alternative Playwright automation path exists:
```
Renderer -> IPC -> AggregatorBrowser (src/main/automation/browser-manager.ts)
        | Playwright launchPersistentContext (Chromium/Chrome/Edge)
        v
DOM automation on AI service pages (no Zen extension required)
```

### 2.2 Process boundaries

| Process | Responsibility | Key files |
|---------|---------------|-----------|
| **Electron Main** | App lifecycle, single-instance lock, WebSocket bridge server, IPC handler registration, window management | `src/main/main.ts`, `src/main/window.ts`, `src/main/ipc.ts`, `src/main/zen/bridge.ts` |
| **Electron Renderer** | React UI, user interaction, displays results/synthesis, initiates sends | `src/renderer/App.tsx`, `src/renderer/main.tsx`, `src/renderer/index.html` |
| **Preload** | contextBridge exposing a narrow `aggregator` API to renderer | `preload/preload.cjs` |
| **Zen Extension Background** | WebSocket client to bridge, tab lifecycle management, session inspection, command dispatch | `zen-extension/background.js` |
| **Zen Extension Content Script** | DOM automation (fill composer, click send, read assistant messages, detect blockers) | `zen-extension/content/automation.js` |
| **Playwright Browser** (alternative path) | Visible, non-headless Chromium/Chrome/Edge automation with persistent profile | `src/main/automation/browser-manager.ts` |

### 2.3 Shared types

`src/shared/types.ts` defines the contract across all layers: `ModelId` (`chatgpt` | `qwen` | `deepseek`), `SessionInfo`, `ModelResult`, `SynthesisRequest`, `SynthesisResult`, `ZenConnectionInfo`, `BrowserInfo`, `AggregatorEvent`. TypeScript `strict: true` is enabled.

### 2.4 Build configuration

- Packager: `electron-builder` v26.18.0 (NSIS installer, x64, oneClick: false, perMachine: false)
- Entry: `dist-electron/main/main.js` (compiled from `src/main/main.ts` via `tsc`)
- Renderer build: Vite, output to `dist-electron/renderer`
- Packaged files: `dist-electron/**/*`, `preload/**/*`, `package.json`
- `asarUnpack`: `node_modules/playwright/**/*`, `node_modules/playwright-core/**/*`
- No code signing configured; no auto-update/updater configured
- `package.json` scripts: `dev`, `build`, `start`, `typecheck`, `pack`, `dist`

---

## 3. Electron Security Boundaries

### 3.1 BrowserWindow configuration (CONFIRMED — sound)

File: `src/main/window.ts`, lines 19-36

| Setting | Value | Assessment |
|---------|-------|------------|
| `contextIsolation` | `true` | ✅ Enabled — preload and renderer contexts isolated |
| `nodeIntegration` | `false` | ✅ Disabled — renderer cannot access Node APIs |
| `sandbox` | `true` | ✅ Enabled — renderer runs in sandbox |
| Preload path | `path.join(app.getAppPath(), 'preload', 'preload.cjs')` | ✅ Controlled absolute path |
| `setWindowOpenHandler` | `{ action: 'deny' }` | ✅ All new windows denied |
| `will-navigate` | `event.preventDefault()` | ✅ All navigation blocked |

### 3.2 Preload script (CONFIRMED — narrow API surface)

File: `preload/preload.cjs`

Exposes `window.aggregator` with these methods:
- `getBrowserInfo`, `launchBrowser`, `checkSessions`, `focusModel`, `sendAll`, `sendOne`, `synthesize`, `copyText`, `getAppVersion`, `getZenConnection`, `onEvent`

Uses `ipcRenderer.invoke` (request/response) and `ipcRenderer.on` (event subscription) only. No `require`, `eval`, `Function`, or direct `ipcRenderer.send` exposed. No shell execution or filesystem access exposed.

### 3.3 IPC handlers (CONFIRMED — input validation present)

File: `src/main/ipc.ts`, lines 8-80

| Handler | Validation |
|---------|------------|
| `aggregator:getBrowserInfo` | None (returns info only) |
| `aggregator:getZenConnection` | None (returns info only) |
| `aggregator:launchBrowser` | None |
| `aggregator:checkSessions` | None |
| `aggregator:focusModel` | `assertModel` — validates against `MODEL_IDS` |
| `aggregator:sendAll` | `assertPrompt` — non-empty, max 300,000 chars |
| `aggregator:sendOne` | `assertModel` + `assertPrompt` |
| `aggregator:synthesize` | `validateSynthesisRequest` — full structure validation |
| `aggregator:copyText` | String type check, clamped to 2,000,000 chars |
| `app:getVersion` | None |

No `child_process`, `exec`, `spawn`, `eval`, `new Function`, or `shell: true` in production main-process code.

### 3.4 FINDING: ELECTRON_RENDERER_URL unvalidated (MEDIUM — CONFIRMED)

File: `src/main/window.ts`, lines 38-40

```typescript
const devServerUrl = process.env.ELECTRON_RENDERER_URL
if (devServerUrl) {
  void window.loadURL(devServerUrl)
}
```

No URL allowlist or origin validation. An attacker who can influence this environment variable can redirect the renderer to an arbitrary URL. The preload exposes IPC channels (`sendAll`, `sendOne`, `copyText`, `launchBrowser`) that a malicious renderer could abuse.

**Evidence:** `src/main/window.ts` lines 38-40; `package.json` `dev` script sets it to `http://localhost:5173` but code does not enforce that value.

**Impact:** Renderer redirect to malicious page; potential abuse of exposed IPC API.

**Remediation:** Restrict `loadURL` to an allowlist (`http://localhost:5173`, `http://127.0.0.1:5173`, `file:`) or remove the env-var code path for production builds.

---

## 4. Browser Extension (Zen WebExtension)

### 4.1 Manifest (CONFIRMED — manifest v2 deprecated)

File: `zen-extension/manifest.json`

- `manifest_version: 2` — deprecated; Zen/Firefox 128+ supports v3
- `browser_specific_settings.gecko.id`: `multi-ai-aggregator@local`
- Permissions: `storage`, `tabs`, `http://127.0.0.1/*`, `https://chatgpt.com/*`, `https://chat.qwen.ai/*`, `https://chat.deepseek.com/*`
- No `<all_urls>`, no remote script loading, no externally connectable declarations
- Content scripts match only the three AI domains, inject `content/automation.js` at `document_idle`
- Background: `background.js`, `persistent: true` (deprecated pattern)

### 4.2 Background script (CONFIRMED — WebSocket client + tab management)

File: `zen-extension/background.js`

- Connects via WebSocket to `ws://127.0.0.1:PORT` only (hostname validated as `127.0.0.1` or `localhost`, protocol `ws:`)
- Pairing code stored in `browser.storage.local` under `maiPairing`
- `discoverPairing()` fetches `http://127.0.0.1:PORT/pair` on ports 45123-45134 (1.2s timeout each)
- `maybeApplyDevPairing()` loads `dev-pairing.json` from extension URL (dev-only, inert in production)
- Auth: sends `{ type: 'auth', token, extensionVersion }` on WebSocket open
- Commands: `open`, `focus`, `checkSessions`, `send` (model + prompt validated)
- Session inspection: `inspectModelSession` with retry logic (3 attempts), login URL detection
- No cookie access, no password access, no `webRequest`, no `tabs.executeScript` on arbitrary pages

### 4.3 Content script (CONFIRMED — DOM automation)

File: `zen-extension/content/automation.js`

- Self-injecting IIFE, gated by hostname (`chatgpt.com`, `chat.qwen.ai`, `chat.deepseek.com`)
- Guards against double-loading via `window.__maiAutomationLoaded`
- Adapter config duplicated from `src/main/automation/adapters.ts` (CSS selectors for composer, send button, assistant messages, content, stop buttons, logged-out indicators)
- Detects blockers: CAPTCHA/challenge, age gate, login dialog, login page, error page
- Message handler: `mai:ping`, `mai:inspect`, `mai:send`
- Sends progress via `browser.runtime.sendMessage({ type: 'mai:progress', ... })`

### 4.4 Popup (CONFIRMED — status display only)

Files: `zen-extension/popup.html`, `zen-extension/popup.js`, `zen-extension/popup.css`

Displays connection status and pairing code input. Footer states the extension does not read cookies/passwords and only communicates with localhost — accurate based on code inspection.

### 4.5 FINDING: manifest_version 2 deprecated (LOW — CONFIRMED)

File: `zen-extension/manifest.json`, line 2

Manifest v2 constructs (`background.scripts`, `browser_action`, `persistent: true`) are deprecated. Zen Browser supports manifest v3. This is not exploitable by itself but represents outdated configuration and weaker CSP model.

**Remediation:** Migrate to manifest version 3 with `service_worker` background and `host_permissions`.

### 4.6 FINDING: dev-pairing.json mechanism (LOW — CONFIRMED)

File: `zen-extension/background.js`, lines 105-117

`maybeApplyDevPairing()` reads `dev-pairing.json` from `browser.runtime.getURL('dev-pairing.json')` and applies its `code` as the pairing code. Wrapped in try/catch; inert in production (file absent). If an attacker-controlled `dev-pairing.json` were placed in the extension directory, it would be automatically applied.

**Remediation:** Remove or guard the `dev-pairing.json` mechanism in production builds.

---

## 5. Zen WebSocket Bridge

### 5.1 Architecture (CONFIRMED)

File: `src/main/zen/bridge.ts`

The `ZenBridge` class runs in the Electron main process and:
- Creates an HTTP + WebSocket server on `127.0.0.1` (ports 45123-45134, 12 attempts)
- Generates a 256-bit pairing token (`randomBytes(32).toString('base64url')`)
- Stores token in `dataDir/zen-bridge-token` with mode `0o600`
- Validates WebSocket connections: origin must start with `moz-extension://`
- Requires authentication within 5000ms (`AUTH_TIMEOUT_MS`)
- Compares tokens with `timingSafeEqual` (constant-time)
- Handles commands: `open`, `focus`, `checkSessions`, `send`
- Maintains pending command map with timeouts
- Heartbeat every 25s (`HEARTBEAT_MS`) with `socket.terminate()` on dead peers
- Batch/synthesis mutual exclusion locks (`batchActive`, `synthesisActive`, `running` set)

### 5.2 Security properties (CONFIRMED — sound)

| Property | Implementation | Assessment |
|----------|---------------|------------|
| Bind address | `127.0.0.1` only | ✅ Loopback only, not network-exposed |
| Port range | 45123-45134 | ✅ Limited local range |
| Token generation | `randomBytes(32)` | ✅ 256-bit entropy |
| Token storage | `0o600` file mode | ✅ Owner-only permissions |
| Token comparison | `timingSafeEqual` | ✅ Constant-time, timing-attack resistant |
| Origin validation | `moz-extension://` prefix required | ✅ Extension-only connections |
| HTTP `/pair` endpoint | 403 for non-extension origins, no CORS | ✅ Regular web pages cannot read token |
| Auth timeout | 5000ms | ✅ Unauthenticated connections closed |
| Command validation | Action allowlist, model validation, prompt validation | ✅ Restricted action set |

### 5.3 Timeout configuration

| Constant | Value | Purpose |
|----------|-------|---------|
| `AUTH_TIMEOUT_MS` | 5000 | WebSocket authentication deadline |
| `HEARTBEAT_MS` | 25000 | WebSocket heartbeat interval |
| `CHECK_SESSIONS_TIMEOUT_MS` | 90000 | Session check command timeout |
| `RESPONSE_TIMEOUT_MS` | 240000 | AI response wait timeout |
| `SYNTHESIS_TIMEOUT_MS` | 300000 | Synthesis response wait timeout |
| `COMMAND_GRACE_MS` | 30000 | Additional grace on command timeout |

### 5.4 Race condition analysis

**POTENTIAL RACE: Socket replacement in `adoptSocket()`**

File: `src/main/zen/bridge.ts`, lines 335-352

When a new WebSocket connection authenticates, `adoptSocket()` closes the existing socket (`this.socket.close(1008, 'Replaced by a new connection')`) and replaces `this.socket`. If a command is in flight on the old socket when it is replaced, the pending command's timer will fire and reject, but there is no explicit cancellation of in-flight operations tied to socket lifecycle. This could result in a command being rejected with a timeout even though the extension might still respond.

**POTENTIAL RACE: `ensureTabs()` deduplication**

File: `zen-extension/background.js`, `ensureTabsPromise` pattern

The `ensureTabs()` function uses a promise deduplication pattern (`if (!ensureTabsPromise) { ... }`). However, if `doEnsureTabs()` throws, `ensureTabsPromise` is set to `null` in `.finally()`, allowing retries. This is generally safe but could result in duplicate tab creation if two concurrent calls race before the first resolves.

**POTENTIAL RACE: `batchActive` / `synthesisActive` flags**

File: `src/main/zen/bridge.ts`, `sendAll()`, `sendOne()`, `synthesize()`

These methods check `this.batchActive` / `this.synthesisActive` / `this.running.size` before proceeding. The check-and-set is not atomic in an async context. If two `sendAll` calls arrive on the event loop between the check and the `this.batchActive = true` assignment, both could proceed. However, JavaScript's single-threaded event loop means the synchronous check-and-set is atomic within a single tick. The risk arises only if an `await` intervenes between check and set — which it does not in the current code. **Low risk, but code review recommended.**

**CONFIRMED RACE: `sessionCheck` deduplication in `checkSessions()`**

File: `src/main/zen/bridge.ts`, lines 399-405

```typescript
if (!this.sessionCheck) {
  this.sessionCheck = this.runSessionCheck().finally(() => {
    this.sessionCheck = null
  })
}
return this.sessionCheck
```

Concurrent calls to `checkSessions()` will share the same promise — this is intentional and correct (deduplication). No race condition here.

---

## 6. LLM Adapters

### 6.1 Adapter configuration (CONFIRMED)

File: `src/main/automation/adapters.ts`

Defines `ADAPTERS: Record<ModelId, SiteAdapter>` for `chatgpt`, `qwen`, `deepseek`. Each adapter specifies:

| Field | ChatGPT | Qwen | DeepSeek |
|-------|---------|------|----------|
| URL | `chatgpt.com/` | `chat.qwen.ai/` | `chat.deepseek.com/` |
| Composer selectors | 5 | 5 | 7 |
| Send selectors | 5 | 5 | 8 |
| Assistant selectors | 2 | 4 | 4 |
| Content selectors | 3 | 2 | 0 (empty) |
| Stop selectors | 3 | 4 | 4 |
| Logged-out selectors | 2 | 1 | 0 (empty) |
| Login URL patterns | 2 | 3 | 3 |
| Login form selectors | 1 | 1 | 1 |
| Completion mode | `attribute` (`data-message-complete`) | `stable` (2500ms) | `stable` (3500ms) |
| Guest allowed | true | true | false |

DeepSeek has `guestAllowed: false` and empty `contentSelectors` and `loggedOutSelectors` — indicating it may not support guest mode and relies on different DOM detection strategies.

### 6.2 Pattern libraries (CONFIRMED)

File: `src/main/automation/adapters.ts`

| Pattern type | Count | Purpose |
|-------------|-------|---------|
| `AGE_PATTERNS` | 5 | Age confirmation dialog detection |
| `CHALLENGE_PATTERNS` | 13 | CAPTCHA / human verification / Cloudflare detection |
| `LOGIN_DIALOG_PATTERNS` | 8 | Login required dialogs (multilingual) |
| `RATE_LIMIT_PATTERNS` | 10 | Rate limit / busy responses (multilingual) |

### 6.3 Extension-side adapter duplication

File: `zen-extension/content/automation.js`

The content script contains a **duplicated copy** of the adapter configuration (selectors, patterns, completion modes). This is a maintenance risk: changes to `src/main/automation/adapters.ts` must be manually mirrored in the extension content script, or they will diverge.

**FINDING: Adapter configuration duplicated across main process and extension content script (MEDIUM — CONFIRMED)**

Files: `src/main/automation/adapters.ts` and `zen-extension/content/automation.js`

Both files define identical adapter configs (selectors, patterns, timeouts). No shared module or code generation exists. Divergence risk is high as the project evolves.

**Remediation:** Extract adapter configuration to a shared JSON module imported by both, or generate one from the other at build time.

### 6.4 DeepSeek gaps (UNVERIFIED — likely broken)

DeepSeek was on the sign-in page (`/sign_in`) during all probe sessions. `guestAllowed: false` means guest mode is not expected to work. No successful DeepSeek interaction has been observed. The adapter has empty `contentSelectors` and `loggedOutSelectors`, which may indicate incomplete implementation.

---

## 7. Response Aggregation and Synthesis

### 7.1 `sendAll` flow (CONFIRMED)

File: `src/main/zen/bridge.ts`, `sendAll()` (lines ~470-500)

1. Checks `batchActive` and `synthesisActive` flags — throws if either is true
2. Checks `running.size > 0` — throws if any model is running
3. Validates prompt non-empty
4. Sets `batchActive = true`
5. Emits `queued` status for all three models
6. Runs `Promise.all(MODEL_IDS.map(model => sendOneInternal(model, prompt)))` — parallel execution
7. Sets `batchActive = false` in `finally`

Each `sendOneInternal`:
- Adds model to `running` set and `progressModels` set
- Emits `opening` status
- Sends `send` command to extension via WebSocket with `timeoutMs: 240000`
- Waits for response, extracts `text`
- On success: emits `done` with text
- On error: emits `error` with code and optional partial text
- Removes model from `running` and `progressModels` in `finally`

### 7.2 `sendOne` flow (CONFIRMED)

Single-model variant of the above. Checks `running.has(model)` for busy state.

### 7.3 Synthesis flow (CONFIRMED — but never executed end-to-end)

File: `src/main/zen/bridge.ts`, `synthesize()` (lines ~540-575)

1. Checks `batchActive`, `synthesisActive`, `running.size > 0` — throws if any active
2. Validates `request.model` against `MODEL_IDS`
3. Validates prompt non-empty
4. Filters answers to known models
5. Requires at least one answer with non-empty text
6. Sets `synthesisActive = true`, adds model to `running`
7. Builds synthesis prompt via `buildSynthesisPrompt()`
8. Sends `send` command with `purpose: 'synthesis'` and `timeoutMs: 300000`
9. Returns synthesized text

File: `src/main/automation/synthesis-prompt.ts`

Constructs a prompt instructing the synthesis model to combine answers, remove duplicates, identify contradictions, separate facts from assumptions, and produce a compact structured response. Answers are ordered chatgpt, qwen, deepseek. Missing answers are noted. Max 30,000 chars per answer.

### 7.4 FINDING: Synthesis never performed end-to-end (HIGH — CONFIRMED via audit evidence)

File: `live.log` (runtime evidence)

```
SYNTHESIS skipped: no completed answers
```

No synthesis has ever been successfully executed. The `live.log` from a real send-all run shows all three models failed (tab closed/reloaded), so there were no completed answers to synthesize.

**Impact:** Synthesis path is untested in production conditions. Synthesis prompt construction, model response handling, and result display are unverified.

---

## 8. Error Handling and Recovery

### 8.1 Error taxonomy (CONFIRMED)

File: `src/shared/types.ts` — `TaskErrorCode`:
`login` | `manual` | `blocked` | `timeout` | `busy` | `browser` | `site` | `unknown`

File: `src/main/zen/bridge.ts` — `BridgeError` class with `code` and `partial` fields.

File: `src/main/automation/browser-manager.ts` — `AutomationError` class with same pattern.

### 8.2 Error handling by layer

| Layer | Error handling approach |
|-------|------------------------|
| IPC (`ipc.ts`) | Validation errors thrown synchronously; caught by Electron, propagated to renderer |
| Bridge (`bridge.ts`) | `BridgeError` with code/partial; pending commands rejected with timeout; all pending rejected on socket close |
| Extension (`background.js`) | `makeError`/`errorPayload` with code/message/partial; all actions wrapped in try/catch |
| Content script (`automation.js`) | `MaiError` with code/partial; all message handlers return `{ok, text}` or `{ok:false, error}` |
| Browser manager (`browser-manager.ts`) | `AutomationError`; navigation race retry (4 attempts); blocker detection with specific error codes |
| Renderer (`App.tsx`) | `cleanError()` strips IPC error prefixes; global error state; per-model error display |

### 8.3 Recovery mechanisms

| Scenario | Recovery behavior |
|----------|-------------------|
| WebSocket disconnect | `rejectPending()` with `BridgeError('browser', ...)`; extension schedules reconnect every 5s |
| Token invalid (`auth-error`) | Pairing key removed from storage; reconnect scheduled |
| Tab closed during request | `AutomationError('browser', ...)`; user instructed to reopen and retry |
| CAPTCHA / age gate | `blocked`/`manual` error; user must resolve manually in browser, then retry |
| Login required | `login` error; user must log in, then retry |
| Rate limit | `site` error with rate limit message |
| Browser crash | `context.on('close')` clears context/pages/running set; status set to `stopped` |
| App quit | `before-quit` handler calls `aggregator.close()` which closes all WebSocket clients, servers, and HTTP server |

### 8.4 FINDING: No automatic recovery from persistent blocker states (MEDIUM — CONFIRMED)

When a model is in `login-required`, `blocked`, or `manual-action` state, the app does not automatically retry. The user must manually resolve the blocker in the browser and click "Повторить" (Retry). There is no backoff strategy, no automatic re-check after a delay, and no notification when a blocker state may have cleared.

### 8.5 FINDING: `console.error` may log user data (LOW — CONFIRMED)

Files: `src/main/main.ts`, `src/main/zen/bridge.ts`, `src/main/automation/browser-manager.ts`

Multiple `console.error` calls log error messages that may contain AI service error text, page content snippets, or operation details. These could include user prompt text or AI response fragments if an error occurs during processing. Logs are local only (not network-exfiltrated), but `live.log` has demonstrated that local logs can contain sensitive data.

---

## 9. Testing Infrastructure

### 9.1 Test files (CONFIRMED — NONE EXIST)

| Search | Result |
|--------|--------|
| `*.test.*` | No matches |
| `*.spec.*` | No matches |
| `vitest` config | No matches |
| `jest` config | No matches |
| `.github/` (CI) | No matches |
| `playwright.config.*` | No matches (Playwright is a dependency but not configured for testing) |

### 9.2 Test scripts (exist but are NOT automated tests)

File: `scripts/` directory contains:

| Script | Purpose | Type |
|--------|---------|------|
| `e2e-send.mjs` | End-to-end send to all three models | Manual probe script |
| `integration-zen.mjs` | Package extension XPI, launch Zen, run integration | Manual integration script |
| `probe.mjs`, `probe-qwen.mjs`, `probe-deepseek2.mjs`, `probe-send.mjs`, `probe-send2.mjs`, `probe-stream.mjs` | DOM probing, selector verification | Manual probe scripts |
| `smoke.e2e.mjs`, `smoke-packaged.mjs` | Smoke tests for session chips | Manual smoke scripts |
| `_live.mjs` | Live diagnostic logging (logs pairing code!) | Diagnostic script |

These are **not** automated unit/integration tests. They are manual probes executed via Node.js. None are integrated into a test runner, none have assertions, none run on CI.

### 9.3 Type checking

- `tsc -p tsconfig.json --noEmit` (`typecheck` script) — TypeScript strict mode
- This is the only automated quality gate. It catches type errors but not runtime behavior.

### 9.4 Build artifacts

- `dist-electron/` — compiled main/renderer/shared output (exists)
- `release/win-unpacked/` — packaged app (exists)
- `release/multi-ai-aggregator-zen.xpi` — packaged extension (exists)
- `release/builder-debug.yml` — electron-builder debug config (exists)

### 9.5 FINDING: Zero automated test coverage (CRITICAL — CONFIRMED)

There are no unit tests, no integration tests, no end-to-end tests in a test framework. No CI pipeline. No test assertions. The only verification is manual probe scripts and `tsc` type checking.

**Impact:** Any change to IPC, WebSocket protocol, adapter selectors, or synthesis logic can introduce regressions with no detection mechanism. Production builds cannot be validated before release.

---

## 10. Build and Packaging

### 10.1 Configuration (CONFIRMED)

File: `package.json` (build section, lines 35-65)

```json
"build": {
  "productName": "Multi-AI Aggregator",
  "appId": "com.local.multiaggregator",
  "directories": { "output": "release" },
  "files": ["dist-electron/**/*", "preload/**/*", "package.json"],
  "asarUnpack": ["node_modules/playwright/**/*", "node_modules/playwright-core/**/*"],
  "win": { "target": [{"target": "nsis", "arch": ["x64"]}] },
  "nsis": { "oneClick": false, "perMachine": false, "allowToChangeInstallationDirectory": true }
}
```

### 10.2 Gaps

| Item | Status |
|------|--------|
| Code signing | ❌ Not configured (unsigned NSIS installer) |
| Auto-update | ❌ Not configured |
| Publish configuration | ❌ Not configured |
| CI/CD pipeline | ❌ No `.github/` or CI config |
| Build verification tests | ❌ No post-build test step |
| Notarization (macOS) | N/A (Windows-only target) |

### 10.3 FINDING: No code signing (LOW — CONFIRMED)

The NSIS installer will be unsigned. Windows SmartScreen may warn users. Users cannot verify authenticity via Authenticode.

---

## 11. Identified Risks and Technical Debt

### Risk Classification Summary

| ID | Severity | Confidence | Status | Summary |
|----|----------|------------|--------|---------|
| R-01 | CRITICAL | CONFIRMED | Confirmed defect | Zero automated tests; no CI/CD; no test framework |
| R-02 | HIGH | CONFIRMED | Confirmed defect | WebSocket pairing bearer token in `live.log` |
| R-03 | HIGH | CONFIRMED | Unverified functionality | DeepSeek never successfully tested (sign-in page) |
| R-04 | HIGH | CONFIRMED | Unverified functionality | Synthesis never performed end-to-end |
| R-05 | MEDIUM | CONFIRMED | Confirmed defect | `ELECTRON_RENDERER_URL` unvalidated |
| R-06 | MEDIUM | CONFIRMED | Confirmed defect | Adapter config duplicated (main + extension content script) |
| R-07 | MEDIUM | CONFIRMED | Confirmed defect | Test script `_live.mjs` logs pairing code |
| R-08 | MEDIUM | CONFIRMED | Confirmed defect | Test script `integration-zen.mjs` uses unsafe PowerShell interpolation |
| R-09 | MEDIUM | CONFIRMED | Potential risk | No automatic recovery from persistent blocker states |
| R-10 | LOW | CONFIRMED | Confirmed defect | Extension uses deprecated manifest_version 2 |
| R-11 | LOW | CONFIRMED | Potential risk | `dev-pairing.json` mechanism in extension |
| R-12 | LOW | CONFIRMED | Potential risk | `console.error` may log user data |
| R-13 | LOW | CONFIRMED | Confirmed defect | No code signing for installer |
| R-14 | Informational | CONFIRMED | Confirmed defect | No `.env`, `.npmrc`, or install lifecycle scripts (positive) |
| R-15 | Informational | CONFIRMED | Confirmed strength | Electron security config (contextIsolation, sandbox, nodeIntegration:false) is sound |

### Detailed findings

**R-01 — Zero automated tests (CRITICAL)**

- **Evidence:** Search for `*.test.*`, `*.spec.*`, `vitest`, `jest`, `.github/` — all returned no matches. `scripts/` contains manual probe scripts only.
- **Explanation:** No unit, integration, or e2e tests exist in any test framework. No CI pipeline runs on commit.
- **Impact:** Regressions undetectable before production builds. Every change is unvalidated.
- **Remediation:** Implement unit tests for IPC validation, bridge logic, synthesis prompt construction; integration tests for WebSocket protocol; e2e tests with Playwright for all three adapters.

**R-02 — Pairing token in `live.log` (HIGH)**

- **Evidence:** `MULTI_AI_INDEPENDENT_SECURITY_AUDIT.md` FINDING-021; `live.log` lines 1-3 contain `ws://127.0.0.1:45123|[REDACTED]`; `scripts/_live.mjs` lines 23, 25 log pairing code and full `getZenConnection()` result.
- **Explanation:** Bearer token written to disk in plaintext. Grants access to WebSocket bridge (send prompts, read responses, check sessions).
- **Impact:** Local attacker with filesystem read access can control the browser automation bridge.
- **Remediation:** Delete `live.log`; remove pairing code from `_live.mjs` logging; rotate token by deleting `zen-bridge-token` file.

**R-03 — DeepSeek untested (HIGH)**

- **Evidence:** `MULTI_AI_FOLLOWUP_AUDIT.md` section 3.7; `live.log` shows `RESULT_DEEPSEEK` error; `probe/report.json` shows DeepSeek on `/sign_in`; `adapters.ts` has `guestAllowed: false`.
- **Explanation:** DeepSeek was on the sign-in page during all probes. No successful DeepSeek interaction has been observed.
- **Impact:** DeepSeek adapter may not work at all. Selectors may be outdated. Login flow unsupported.
- **Remediation:** Test DeepSeek with authenticated account; verify selectors; implement or document login flow.

**R-04 — Synthesis never performed (HIGH)**

- **Evidence:** `live.log`: `SYNTHESIS skipped: no completed answers`; no synthesis output exists in any log or probe.
- **Explanation:** Synthesis path (prompt construction, model invocation, result display) has never been exercised with real data.
- **Impact:** Core feature (single synthesized answer from three models) is unverified.
- **Remediation:** Perform end-to-end synthesis test after successful send-all; add automated synthesis test.

**R-05 — `ELECTRON_RENDERER_URL` unvalidated (MEDIUM)**

- **Evidence:** `src/main/window.ts` lines 38-40; `MULTI_AI_INDEPENDENT_SECURITY_AUDIT.md` FINDING-006.
- **Explanation:** No URL allowlist. Arbitrary URL can be loaded in renderer.
- **Impact:** Renderer redirect; IPC API abuse via malicious page.
- **Remediation:** Allowlist `http://localhost:5173`, `http://127.0.0.1:5173`, `file:`; reject all others.

**R-06 — Adapter config duplication (MEDIUM)**

- **Evidence:** `src/main/automation/adapters.ts` and `zen-extension/content/automation.js` both contain identical adapter configs.
- **Explanation:** No shared module. Divergence risk as project evolves.
- **Impact:** Selector drift between main process and extension content script; adapters may stop working silently.
- **Remediation:** Extract to shared JSON or generate at build time.

**R-07 — `_live.mjs` logs pairing code (MEDIUM)**

- **Evidence:** `scripts/_live.mjs` lines 23, 25.
- **Explanation:** Diagnostic script logs full pairing code to `console.log`, captured in `live.log`.
- **Impact:** Token exposure (see R-02).
- **Remediation:** Replace with non-sensitive status logging (`connected`, `extensionVersion` only).

**R-08 — Unsafe PowerShell interpolation (MEDIUM)**

- **Evidence:** `scripts/integration-zen.mjs` lines 32-36; `MULTI_AI_INDEPENDENT_SECURITY_AUDIT.md` FINDING-019.
- **Explanation:** Template literal with `${stage}`, `${xpiZip}`, `${xpi}` interpolated into `powershell.exe -Command` string. Shell metacharacter injection possible if values become user-controlled.
- **Impact:** Arbitrary PowerShell command execution if script is generalized or inputs are controllable.
- **Remediation:** Use argument arrays; parameterized `.ps1` script; validate paths.

**R-09 — No automatic blocker recovery (MEDIUM)**

- **Evidence:** `src/main/zen/bridge.ts` error handling; `src/main/automation/browser-manager.ts` blocker detection; `App.tsx` retry UI.
- **Explanation:** When a model is in `login-required`, `blocked`, or `manual-action`, no automatic retry or re-check occurs.
- **Impact:** User must manually resolve and retry; poor UX; potential missed recovery when blocker clears.
- **Remediation:** Add periodic re-check for blocked models; exponential backoff; notification when blocker clears.

**R-10 — Extension manifest v2 (LOW)**

- **Evidence:** `zen-extension/manifest.json` line 2.
- **Explanation:** Deprecated manifest version; weaker CSP.
- **Impact:** Future incompatibility with Zen Browser.
- **Remediation:** Migrate to manifest v3.

**R-11 — `dev-pairing.json` mechanism (LOW)**

- **Evidence:** `zen-extension/background.js` lines 105-117.
- **Explanation:** Dev-only pairing auto-apply; inert in production but could be exploited if extension directory is writable.
- **Impact:** Local pairing code override.
- **Remediation:** Remove from production builds.

**R-12 — `console.error` may log user data (LOW)**

- **Evidence:** Multiple `console.error` calls across main process files.
- **Explanation:** Error messages may contain user prompts or AI response fragments.
- **Impact:** Local log exposure of user data.
- **Remediation:** Sanitize error messages before logging.

**R-13 — No code signing (LOW)**

- **Evidence:** `package.json` build config lacks `win.certificate`.
- **Explanation:** Unsigned NSIS installer.
- **Impact:** SmartScreen warnings; no authenticity verification.
- **Remediation:** Add code signing for distribution.

---

## 12. Production Readiness

| Dimension | Status | Evidence |
|-----------|--------|----------|
| Architecture | Sound | Clear process boundaries, validated IPC, loopback-only WebSocket |
| Security | NEEDS WORK | Token in `live.log` (HIGH); unvalidated renderer URL (MEDIUM); no code signing (LOW) |
| Functional coverage | PARTIAL | ChatGPT ✅ (guest), Qwen ⚠️ (guest, session check fragile), DeepSeek ❌ (sign-in), Synthesis ❌ (never performed) |
| Testing | NONE | Zero automated tests; no CI |
| Error handling | GOOD | Comprehensive error taxonomy, recovery mechanisms, blocker detection |
| Build/packaging | BASIC | NSIS x64, no signing, no auto-update |
| Extension | PROTOTYPE | Manifest v2, persistent background, dev-pairing mechanism |
| Documentation | Good | Multiple audit/forensic/security reports exist |

**Verdict: NOT PRODUCTION READY.**

Blockers:
1. Zero automated tests — no way to validate changes before production builds
2. HIGH-severity token exposure in `live.log`
3. DeepSeek and synthesis paths unverified

---

## 13. Prioritized QA Strategy

### Testing strategy principle: Catch problems BEFORE production builds

Every test below specifies: what it verifies, why it matters, how to test, expected result, and whether it requires a real browser.

### Phase 0: Pre-conditions (must be done before any testing)

| # | Action | Why |
|---|--------|-----|
| P-01 | Delete `live.log` and all `.log` files containing pairing codes | Remove exposed bearer token |
| P-02 | Fix `_live.mjs` to not log `pairingCode` | Prevent recurrence |
| P-03 | Validate `ELECTRON_RENDERER_URL` against allowlist | Prevent renderer redirect |
| P-04 | Add `.gitignore` entry for `zen-bridge-token` | Prevent token committed to repo |

### Phase 1: Unit tests (no real browser required, isolated Node.js environment)

| Test ID | What it verifies | Why it matters | How to test | Expected result | Real browser? |
|---------|-----------------|----------------|-------------|-----------------|---------------|
| T-1-01 | `assertModel` rejects invalid model IDs | IPC model validation is first line of defense | Call with `undefined`, `null`, `'invalid'`, `'chatgpt'` | Throws for invalid; passes for `chatgpt`/`qwen`/`deepseek` | No |
| T-1-02 | `assertPrompt` rejects empty and oversized prompts | Prevents empty/abusive prompts to AI services | Call with `''`, `'   '`, 300001-char string, valid prompt | Throws for invalid; passes for valid | No |
| T-1-03 | `validateSynthesisRequest` validates full structure | Synthesis requests must be well-formed | Call with missing fields, wrong types, valid request | Throws for invalid; returns normalized request for valid | No |
| T-1-04 | `tokensEqual` uses constant-time comparison | Prevents timing attacks on token auth | Compare equal/unequal strings of same/different lengths | Returns `true`/`false` without timing variance | No |
| T-1-05 | `parseMessage` returns null for invalid JSON | Malformed WebSocket messages must not crash bridge | Call with valid JSON, invalid JSON, non-object JSON | Returns object for valid; `null` for invalid | No |
| T-1-06 | `isTaskErrorCode` validates error codes | Only known error codes are accepted | Call with valid codes, `'unknown'`, invalid strings | Returns `true` for valid; `false` for invalid | No |
| T-1-07 | `buildSynthesisPrompt` constructs correct prompt | Synthesis prompt must include all answers in order | Call with answers for all 3 models, missing answers, empty answers | Returns prompt with answer blocks; missing noted | No |
| T-1-08 | `clampTimeout` enforces bounds | Timeouts must be within safe range | Call with 0, 10000, 1000000, `NaN` | Returns clamped values within [30000, 330000] | No |
| T-1-09 | `normalizeSessions` maps unknown status to `error` | Extension session data must be validated | Call with valid sessions, missing models, invalid statuses | Returns normalized array with `error` for invalid | No |
| T-1-10 | IPC handler validation rejects bad arguments | All IPC inputs validated before reaching bridge | Call handlers with invalid types via mock | Throws validation errors | No |

### Phase 2: Integration tests (no real browser required; mock WebSocket/extension)

| Test ID | What it verifies | Why it matters | How to test | Expected result | Real browser? |
|---------|-----------------|----------------|-------------|-----------------|---------------|
| T-2-01 | WebSocket authentication flow | Token auth is the bridge's security boundary | Mock WebSocket server; send auth with valid/invalid token | Valid token → `auth-ok`; invalid → `auth-error` + close | No |
| T-2-02 | Origin validation rejects non-extension origins | Only Zen extension may connect | Attempt connection with `http://` origin | Connection closed with code 1008 | No |
| T-2-03 | Command timeout rejects pending commands | Unresponsive extension must not hang forever | Mock WebSocket; send command, don't respond; wait for timeout | Promise rejects with `BridgeError('timeout', ...)` | No |
| T-2-04 | Socket replacement rejects pending commands | Replaced socket must not leave commands hanging | Authenticate two sockets sequentially; check pending commands on first | First socket's pending commands rejected | No |
| T-2-05 | `batchActive` / `synthesisActive` mutual exclusion | Concurrent operations must be serialized | Call `sendAll` while `synthesisActive` is true | Second call throws | No |
| T-2-06 | `sendAll` emits `queued` then `done`/`error` for all models | Progress events must be emitted for UI | Mock extension responses; call `sendAll` | Three `queued` events, then three `done`/`error` events | No |
| T-2-07 | `sendOne` rejects if model already running | Prevents duplicate requests to same model | Call `sendOne` twice concurrently for same model | Second call throws or returns busy error | No |
| T-2-08 | HTTP `/pair` endpoint returns 403 for non-extension origins | Regular web pages cannot read pairing token | Send HTTP request with `Origin: https://evil.com` | Returns 403, no CORS headers | No |
| T-2-09 | HTTP `/pair` endpoint returns token for extension origin | Extension must be able to discover bridge | Send HTTP request with `Origin: moz-extension://...` | Returns 200 with `wsUrl` and `token` | No |
| T-2-10 | Heartbeat terminates dead sockets | Stale connections must be cleaned up | Mock WebSocket; stop responding to pings | Socket terminated after missed heartbeats | No |

### Phase 3: End-to-end tests (REAL BROWSER required — Playwright)

| Test ID | What it verifies | Why it matters | How to test | Expected result | Real browser? |
|---------|-----------------|----------------|-------------|-----------------|---------------|
| T-3-01 | Launch browser with persistent profile | Browser automation must start reliably | Call `launchBrowser()` via IPC | Browser info status `running` | YES |
| T-3-02 | Check sessions for all three models | Session detection must identify login state | Call `checkSessions()` after browser launch | Returns 3 `SessionInfo` with accurate statuses | YES |
| T-3-03 | Send prompt to ChatGPT and receive response | Core adapter functionality | Call `sendOne('chatgpt', 'test prompt')` | Returns `ModelResult` with status `done` and non-empty text | YES |
| T-3-04 | Send prompt to Qwen and receive response | Core adapter functionality | Call `sendOne('qwen', 'test prompt')` | Returns `ModelResult` with status `done` and non-empty text | YES |
| T-3-05 | Send prompt to DeepSeek and receive response | DeepSeek never successfully tested | Call `sendOne('deepseek', 'test prompt')` with logged-in account | Returns `ModelResult` with status `done` and non-empty text | YES |
| T-3-06 | `sendAll` sends to all three models in parallel | Parallel execution must work | Call `sendAll('test prompt')` | Returns 3 `ModelResult` entries; all `done` or appropriate errors | YES |
| T-3-07 | Focus model tab brings it to front | Tab focus must work | Call `focusModel('qwen')` | Qwen tab becomes active | YES |
| T-3-08 | Detect login-required state | Login detection must work | Use model without authenticated session | Session status `login-required` | YES |
| T-3-09 | Detect CAPTCHA/challenge blocker | Blocker detection must work | Navigate to page with CAPTCHA (if available) | Session status `blocked` | YES |
| T-3-10 | Detect age gate | Age gate detection must work | Navigate to Qwen with age dialog | Session status `manual-action` | YES |
| T-3-11 | Synthesis with answers from all three models | Core synthesis feature | Call `synthesize()` with 3 answers | Returns `SynthesisResult` with non-empty text | YES |
| T-3-12 | Synthesis with missing answers | Synthesis must handle partial data | Call `synthesize()` with 1-2 answers | Returns result; notes missing models | YES |
| T-3-13 | Copy text to clipboard | Clipboard feature must work | Call `copyText('test')` | Text in clipboard | YES |
| T-3-14 | WebSocket reconnect after disconnect | Recovery must work | Close extension WebSocket; wait | Bridge status returns to `starting`/`connecting`; reconnects | YES |
| T-3-15 | Token rotation invalidates old pairing | Security: old tokens must not work | Delete token file; restart bridge; try old token | Old token rejected with `auth-error` | YES |

### Phase 4: Pre-production gate (no code execution; review only)

| Test ID | What it verifies | Why it matters | How to test | Expected result | Real browser? |
|---------|-----------------|----------------|-------------|-----------------|---------------|
| T-4-01 | TypeScript strict mode passes | Type safety gate | Run `tsc --noEmit` | Zero type errors | No |
| T-4-02 | No sensitive values in logs | Security: tokens must not be logged | Grep all `*.log`, `scripts/*.mjs`, source for `pairingCode`, `ws://127.0.0.1:` | Zero matches | No |
| T-4-03 | Electron security settings unchanged | Defense-in-depth | Review `src/main/window.ts` `webPreferences` | `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` | No |
| T-4-04 | No `child_process` in production code | No shell execution in app | Grep `src/` for `child_process`, `exec`, `spawn` | Zero matches in production code | No |
| T-4-05 | Build produces all expected artifacts | Packaging must work | Run `npm run build` + `electron-builder --dir` | `dist-electron/`, `release/` contain expected files | No |

### Test environment requirements

- **Real browser:** Tests T-3-01 through T-3-15 require a real browser (Chrome/Edge via Playwright, or Zen with extension). These cannot be run in isolation.
- **Isolated:** Tests T-1-01 through T-1-10 and T-2-01 through T-2-10 can run in a plain Node.js environment with mocked WebSocket/IPC.
- **Pre-production:** T-4-01 through T-4-05 are code review / static analysis only.

---

## 14. Implementation Roadmap

### Priority 1: Critical — Must be done before any production build

| Order | Task | Effort | Dependencies |
|-------|------|--------|--------------|
| 1 | Delete `live.log` and all `.log` files containing pairing codes | 15 min | None |
| 2 | Fix `_live.mjs` to not log `pairingCode` or full `getZenConnection()` | 30 min | None |
| 3 | Rotate WebSocket bridge token (delete `zen-bridge-token` file) | 15 min | Task 1-2 |
| 4 | Validate `ELECTRON_RENDERER_URL` against allowlist in `src/main/window.ts` | 1 hour | None |
| 5 | Implement unit test suite (Jest or Vitest) for IPC validation, bridge logic, synthesis prompt | 2-3 days | TypeScript configured |
| 6 | Implement integration tests for WebSocket protocol with mocked server | 2-3 days | Task 5 |
| 7 | Implement end-to-end Playwright tests for ChatGPT, Qwen, DeepSeek send flows | 3-5 days | Browser installed; authenticated accounts |
| 8 | Implement end-to-end Playwright test for synthesis | 1-2 days | Task 7 |
| 9 | Add CI pipeline (GitHub Actions) running typecheck + unit + integration tests on every commit | 1-2 days | Tasks 5-6 |
| 10 | Add pre-production gate: no build if tests fail | 1 day | CI pipeline |

**Estimated total: 1-2 weeks**

### Priority 2: High — Must be done before public release

| Order | Task | Effort | Dependencies |
|-------|------|--------|--------------|
| 11 | Fix DeepSeek adapter: verify selectors, implement login flow or document `guestAllowed: false` | 1-2 days | Test account |
| 12 | Deduplicate adapter configuration (shared module or build-time generation) | 1-2 days | None |
| 13 | Add automatic blocker recovery: periodic re-check for `login-required`/`blocked`/`manual-action` states | 2-3 days | None |
| 14 | Sanitize `console.error` to avoid logging user data | 1 day | None |
| 15 | Add e2e test for DeepSeek with authenticated session | 1-2 days | Task 11 |
| 16 | Add e2e test for blocker detection (CAPTCHA, age gate, login) | 1-2 days | None |

**Estimated total: 1-2 weeks**

### Priority 3: Medium — Should be done before broad distribution

| Order | Task | Effort | Dependencies |
|-------|------|--------|--------------|
| 17 | Migrate Zen extension to manifest v3 (`service_worker`, `host_permissions`) | 2-3 days | None |
| 18 | Remove `dev-pairing.json` mechanism from production builds | 30 min | None |
| 19 | Add code signing configuration for NSIS installer | 1-2 days | Signing certificate |
| 20 | Add auto-update configuration (electron-builder `updater`) | 1-2 days | Update server |
| 21 | Fix unsafe PowerShell interpolation in `scripts/integration-zen.mjs` | 1 hour | None |

**Estimated total: 1 week**

### Priority 4: Low — Nice to have

| Order | Task | Effort |
|-------|------|--------|
| 22 | Add clipboard copy confirmation or explicit-selection-only semantics | 1 day |
| 23 | Add exponential backoff for reconnection | 1 day |
| 24 | Add build verification tests (post-build smoke test) | 1 day |
| 25 | Add performance benchmarks for send/synthesis latency | 1 day |

---

## Appendix A: Evidence Index

| File | Role | Key findings |
|------|------|--------------|
| `package.json` | Project manifest + build config | Electron 45.3.2, TypeScript 5.9.3, Vite 8.3.8, React 19.3.1, Playwright 1.65.1, ws ^8.23.0; no test scripts; no CI |
| `tsconfig.json` | TypeScript config | `strict: true`, `rootDir: src`, `outDir: dist-electron` |
| `src/main/main.ts` | Electron main entry | Single instance lock, ZenBridge, IPC registration, window lifecycle |
| `src/main/window.ts` | BrowserWindow config | contextIsolation:true, sandbox:true, nodeIntegration:false; unvalidated `ELECTRON_RENDERER_URL` |
| `src/main/ipc.ts` | IPC handlers | Input validation on all handlers; `assertModel`, `assertPrompt`, `validateSynthesisRequest` |
| `src/main/zen/bridge.ts` | WebSocket bridge | Token auth, origin validation, heartbeat, command queue, sendAll/sendOne/synthesize |
| `src/main/automation/adapters.ts` | Site adapters | ChatGPT/Qwen/DeepSeek selectors and patterns; duplicated in extension content script |
| `src/main/automation/browser-manager.ts` | Playwright automation | launchPersistentContext, session checks, prompt sending, answer reading, blocker detection |
| `src/main/automation/synthesis-prompt.ts` | Synthesis prompt builder | Combines answers with instructions; max 30000 chars per answer |
| `src/shared/types.ts` | Shared types | ModelId, SessionInfo, ModelResult, SynthesisRequest, ZenConnectionInfo, AggregatorEvent |
| `src/renderer/App.tsx` | React UI | Query panel, responses grid, synthesis panel, pairing panel, session chips |
| `preload/preload.cjs` | Preload script | contextBridge exposing `aggregator` API |
| `zen-extension/manifest.json` | Extension manifest | manifest_version: 2; permissions for 3 AI domains + localhost |
| `zen-extension/background.js` | Extension background | WebSocket client, tab management, session inspection, command dispatch |
| `zen-extension/content/automation.js` | Content script | DOM automation; duplicated adapter config; blocker detection |
| `live.log` | Runtime log | Contains pairing token (HIGH severity finding) |
| `MULTI_AI_INDEPENDENT_SECURITY_AUDIT.md` | Security audit | 25 findings; HIGH: token in live.log; MEDIUM: unvalidated renderer URL, unsafe PowerShell |
| `MULTI_AI_FOLLOWUP_AUDIT.md` | Follow-up audit | Confirms DeepSeek untested, synthesis never performed; ChatGPT/Qwen working in guest mode |
| `SECURITY_INCIDENT_REMEDIATION_REPORT.md` | Incident report | Host environment compromised: `aplysiopurpurin` env var with malicious PowerShell payload |
| `SECURITY_REMEDIATION_PLAN.md` | Remediation plan | Prioritized fixes for FINDING-021, FINDING-022, FINDING-006, FINDING-019 |
| `WINDOWS_FORENSIC_REVIEW.md` | Forensic review | Host not trustworthy; payload execution not established |
| `WINDOWS_TARGETED_FORENSIC_INVESTIGATION_REPORT.md` | Targeted forensic | Strengthened evidence of suspicious activity; `gfw-install-*.exe` files; large `.tmp` files |

## Appendix B: Legend

- **CONFIRMED:** Verified by reading source code, configuration, or audit reports.
- **UNVERIFIED:** Cannot be confirmed without executing code or running tests.
- **POTENTIAL RACE:** Identified through code review; not confirmed by execution.
- **Real browser:** Requires Playwright-driven Chrome/Edge or Zen with extension installed.
- **Isolated:** Can run in plain Node.js with mocks; no browser required.

---

**End of report.** This document was produced through read-only inspection of the workspace at `C:\Users\Sondr\Projects\Multi-AI Aggregator`. No source code was modified, no tests were executed, and no application binaries were run.
