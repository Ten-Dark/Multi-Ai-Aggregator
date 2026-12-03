# QA_FINDINGS_VERIFICATION.md

**Project:** Multi-AI Aggregator  
**Project directory:** `C:\Users\Sondr\Projects\Multi-AI Aggregator`  
**Baseline commit:** `e81aec8c627ce04cfb932eada8db9595e22b6e74`  
**Verification date:** 2026-11-16  
**Verification mode:** READ-ONLY inspection (no code executed, no files modified)  
**Auditor:** Agent 3 — Phase 2: QA Findings Verification (independent)  
**Source document:** `QA_ARCHITECTURE_ASSESSMENT.md`

---

## 1. Findings Verification Table

| ID | Original finding | Verification status | Evidence | Corrected severity | Required action |
|----|-----------------|-------------------|----------|-------------------|-----------------|
| R-01 | Zero automated tests; no CI/CD; no test framework | CONFIRMED | `search_files` for `*.test.*`, `*.spec.*`, `vitest`, `jest`, `.github/` — all zero matches. `scripts/` contains manual probe scripts only (`e2e-send.mjs`, `integration-zen.mjs`, `probe-*.mjs`, `smoke-*.mjs`, `_live.mjs`). None use a test runner or have assertions. | CRITICAL | Implement unit + integration + e2e test suite; add CI pipeline |
| R-02 | WebSocket pairing bearer token in `live.log` | CONFIRMED | `scripts/_live.mjs` line 23 logs `.pairing-code` text; line 25 logs full `window.aggregator.getZenConnection()` result including `pairingCode`. `live.log` lines 1–3 contain `ws://127.0.0.1:45123|[REDACTED]`. Corroborated by `MULTI_AI_INDEPENDENT_SECURITY_AUDIT.md` FINDING-021. | HIGH | Delete `live.log`; remove pairing code from `_live.mjs` logging; rotate `zen-bridge-token` |
| R-03 | DeepSeek never successfully tested (sign-in page) | CONFIRMED | `src/main/automation/adapters.ts`: DeepSeek adapter has `guestAllowed: false`, empty `contentSelectors`, empty `loggedOutSelectors`. `live.log`: `RESULT_DEEPSEEK` error (tab closed/reloaded). `probe/report.json`: DeepSeek on `/sign_in`. No successful DeepSeek interaction in any log or probe. | HIGH | Test DeepSeek with authenticated account; verify selectors; document login flow |
| R-04 | Synthesis never performed end-to-end | CONFIRMED | `live.log`: `SYNTHESIS skipped: no completed answers`. `src/main/zen/bridge.ts` `synthesize()` method exists (~lines 540-575). `src/main/automation/synthesis-prompt.ts` exists. IPC handler `aggregator:synthesize` exists in `src/main/ipc.ts`. No successful synthesis output in any log or probe. | HIGH | Perform end-to-end synthesis test; add automated synthesis test |
| R-05 | `ELECTRON_RENDERER_URL` unvalidated | CONFIRMED | `src/main/window.ts` lines 38–40: `const devServerUrl = process.env.ELECTRON_RENDERER_URL; if (devServerUrl) { void window.loadURL(devServerUrl) }`. No URL allowlist or origin check. | MEDIUM | Allowlist `http://localhost:5173`, `http://127.0.0.1:5173`, `file:`; reject all others |
| R-06 | Adapter config duplicated (main + extension content script) | CONFIRMED | `src/main/automation/adapters.ts` and `zen-extension/content/automation.js` both contain identical adapter configs (ChatGPT/Qwen/DeepSeek selectors, patterns, timeouts). No shared module or code generation. | MEDIUM | Extract to shared JSON module or generate at build time |
| R-07 | Test script `_live.mjs` logs pairing code | CONFIRMED | `scripts/_live.mjs` line 23: `log('CODE_SHOWN', (await page.locator('.pairing-code').innerText()).trim().slice(0, 45))`. Line 25: `log('CONNECTION_INFO', await page.evaluate(() => window.aggregator.getZenConnection()))`. | MEDIUM | Replace with non-sensitive status logging (`connected`, `extensionVersion` only) |
| R-08 | Test script `integration-zen.mjs` uses unsafe PowerShell interpolation | CONFIRMED | `scripts/integration-zen.mjs` lines 32–36: `execFileSync('powershell.exe', ['-NoProfile', '-Command', \`Compress-Archive -Path '${stage}\\\\*' -DestinationPath '${xpiZip}' -Force; ...\`])`. Template literal interpolates `${stage}`, `${xpiZip}`, `${xpi}` into PowerShell `-Command` string. Test-only script, not production code. | MEDIUM | Use argument arrays; parameterized `.ps1` script; validate paths |
| R-09 | No automatic recovery from persistent blocker states | CONFIRMED | `src/renderer/App.tsx`: manual retry buttons ("Повторить") for error states. `src/main/zen/bridge.ts`: no automatic re-check or backoff for `login-required`/`blocked`/`manual-action`. `src/main/automation/browser-manager.ts`: blocker detection returns errors but no automatic recovery. | MEDIUM | Add periodic re-check for blocked models; exponential backoff; notification on clearance |
| R-10 | Extension uses deprecated manifest_version 2 | CONFIRMED | `zen-extension/manifest.json` line 2: `"manifest_version": 2`. Lines 24–27: `background.scripts`, `browser_action`, `persistent: true`. | LOW | Migrate to manifest v3 (`service_worker`, `host_permissions`) |
| R-11 | `dev-pairing.json` mechanism in extension | CONFIRMED | `zen-extension/background.js` lines 105–117: `maybeApplyDevPairing()` fetches `dev-pairing.json` from `browser.runtime.getURL()` and applies its `code`. Wrapped in try/catch; inert in production (file absent). | LOW | Remove or guard in production builds |
| R-12 | `console.error` may log user data | CONFIRMED | Multiple `console.error` calls in `src/main/main.ts`, `src/main/zen/bridge.ts`, `src/main/automation/browser-manager.ts`, `src/main/window.ts`. Error messages may contain AI service error text, page content snippets, or operation details including user prompts/AI response fragments. | LOW | Sanitize error messages before logging; avoid recording user prompts/AI responses |
| R-13 | No code signing for installer | CONFIRMED | `package.json` build config (electron-builder `win`/`nsis` section) lacks `certificate` or `sign` fields. NSIS installer will be unsigned. | LOW | Add code signing configuration for distribution |
| R-14 | No install lifecycle scripts (positive) | CONFIRMED | `package.json` scripts section (lines 7–14): only `dev`, `build`, `start`, `typecheck`, `pack`, `dist`. No `preinstall`, `install`, `postinstall`, `prepare`, etc. | Informational | None required |
| R-15 | Electron security config sound (positive) | CONFIRMED | `src/main/window.ts` lines 19–25: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. Lines 33–36: `setWindowOpenHandler(() => ({ action: 'deny' }))`, `will-navigate` `event.preventDefault()`. | Informational | None required |

---

## 2. Security Verification

### R-02 — Token exposure in `live.log` (HIGH)

**Technical exploitability: CONFIRMED — locally exploitable**

- **Mechanism:** `scripts/_live.mjs` line 25 calls `window.aggregator.getZenConnection()` which returns `{ wsUrl, pairingCode, connected, extensionVersion }`. The full result is passed to `console.log` via `JSON.stringify`, which is captured by the test harness and written to `live.log`. Line 23 additionally logs `.pairing-code` element text (truncated to 45 chars).
- **Data exposed:** The complete bearer token in format `ws://127.0.0.1:PORT|TOKEN`.
- **Access required:** Local filesystem read access to `live.log` (or any process running on the same machine).
- **Capabilities granted:** Authenticate to WebSocket bridge; send prompts to ChatGPT/Qwen/DeepSeek through user's browser; read AI responses; check session state; open/focus browser tabs; trigger synthesis.
- **Remote exploitability:** NO — bridge binds to `127.0.0.1` only (`src/main/zen/bridge.ts`, `httpServer.listen(port, '127.0.0.1')`).
- **Credential access:** NO — extension does not read cookies, passwords, or session tokens (`zen-extension/background.js` has no `webRequest`, no cookie APIs).
- **Verdict:** CONFIRMED HIGH. Bearer token on disk is a genuine local security exposure.

### R-05 — `ELECTRON_RENDERER_URL` unvalidated (MEDIUM)

**Technical exploitability: CONFIRMED — conditionally exploitable**

- **Mechanism:** `src/main/window.ts` lines 38–40 read `process.env.ELECTRON_RENDERER_URL` and pass it directly to `window.loadURL()` with no validation, allowlist, or scheme restriction.
- **Access required:** Ability to set the `ELECTRON_RENDERER_URL` environment variable before Electron starts (compromised build process, malicious wrapper script, or user-controlled shell environment).
- **Capabilities granted:** A malicious renderer URL could invoke the exposed `aggregator` IPC API via `window.aggregator` (`preload/preload.cjs`): `sendAll`, `sendOne`, `synthesize`, `launchBrowser`, `copyText`, `getZenConnection`.
- **Mitigations present:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` limit renderer capabilities. `setWindowOpenHandler` denies new windows. `will-navigate` prevents navigation.
- **Verdict:** CONFIRMED MEDIUM. The sandbox limits impact but does not eliminate IPC abuse risk through a malicious renderer page.

### R-07 — Pairing code exposure in `_live.mjs` (MEDIUM)

**Technical exploitability: CONFIRMED — same impact as R-02**

- **Mechanism:** `scripts/_live.mjs` is a Playwright-driven diagnostic script that launches the Electron app, reads the pairing code from the UI (line 23), and evaluates `getZenConnection()` (line 25), logging both to `console.log`. The test harness captures `console.log` output into `live.log`.
- **Data exposed:** Full pairing code including bearer token.
- **Access required:** Local filesystem read access to `live.log`.
- **Verdict:** CONFIRMED MEDIUM. This is the direct source of the R-02 exposure. Fixing `_live.mjs` prevents recurrence.

### R-08 — PowerShell command interpolation (MEDIUM)

**Technical exploitability: CONFIRMED — conditionally exploitable in test script only**

- **Mechanism:** `scripts/integration-zen.mjs` lines 32–36 construct a PowerShell command string using template literals:
  ```javascript
  execFileSync('powershell.exe', [
    '-NoProfile',
    '-Command',
    `Compress-Archive -Path '${stage}\\\\*' -DestinationPath '${xpiZip}' -Force; Copy-Item -LiteralPath '${xpiZip}' -Destination '${xpi}' -Force`,
  ])
  ```
- **Interpolated values:** `${stage}`, `${xpiZip}`, `${xpi}` — all derived from `root`, which is currently hardcoded (`C:\Users\Sondr\AppData\Local\Temp\opencode\zen-ext-test\app-integration`).
- **Risk:** If `root` or any interpolated value becomes user-controlled or configurable, shell metacharacters (`'`, `;`, `$`, `` ` ``, `(`, `)`, `&`, `|`) could inject arbitrary PowerShell commands into the `-Command` string.
- **Scope:** Test/integration script only (`scripts/`). Not part of the shipped Electron application. Not executed in production builds.
- **Verdict:** CONFIRMED MEDIUM (test-only context). The pattern is unsafe and should be fixed before the script is reused or generalized.

### R-12 — `console.error` may log user data (LOW)

**Technical exploitability: POSSIBLE — not confirmed as actual exposure**

- **Mechanism:** Multiple `console.error` calls across the main process log error messages that may be derived from AI service responses, page content snippets, or operation details.
- **Files:** `src/main/main.ts` (uncaught exception/unhandled rejection handlers), `src/main/zen/bridge.ts` (WebSocket server errors, connection failures), `src/main/automation/browser-manager.ts` (browser launch failures, automation errors), `src/main/window.ts` (renderer load failures).
- **Data potentially exposed:** User prompt text, AI response fragments, error messages from AI services, page URLs, tab titles.
- **Exfiltration:** Logs are local only (stderr, `live.log`, etc.). No network logging endpoint identified.
- **Verdict:** CONFIRMED LOW. Potential local log exposure of user data; not confirmed as active exposure but represents a privacy risk.

---

## 3. QA Verification

### 3.1 Test framework absence — CONFIRMED

| Check | Search performed | Result |
|-------|-----------------|--------|
| Unit test files | `*.test.*`, `*.spec.*` | Zero matches |
| Test runners | `vitest`, `jest`, `mocha`, `ava` | Zero matches |
| CI configuration | `.github/` directory, workflow files | Zero matches — directory does not exist |
| Playwright test config | `playwright.config.*` | Zero matches |
| Test assertions in scripts | `scripts/*.mjs` | None — scripts are procedural probes without assertions |

**Conclusion:** No test framework is installed, configured, or used. The `scripts/` directory contains manual probe/diagnostic scripts only (executed via Node.js directly), not automated tests. `tsc --noEmit` (`typecheck` script) is the only automated quality gate.

### 3.2 DeepSeek — IMPLEMENTED but UNTESTED

**Implementation evidence:**
- `src/main/automation/adapters.ts`: DeepSeek adapter defined with URL `https://chat.deepseek.com/`, 7 composer selectors, 8 send selectors, 4 assistant selectors, 4 stop selectors, `completion: 'stable'`, `stableMs: 3500`, `guestAllowed: false`.
- `src/shared/types.ts`: `'deepseek'` is a member of `MODEL_IDS` union type.
- `src/main/ipc.ts`: `aggregator:focusModel`, `aggregator:sendOne`, `aggregator:sendAll` all validate against `MODEL_IDS` which includes `deepseek`.
- `src/main/zen/bridge.ts`: `sendOneInternal`, `sendAll`, `normalizeSessions` all iterate `MODEL_IDS` including `deepseek`.
- `zen-extension/background.js`: `MODELS = ['chatgpt', 'qwen', 'deepseek']`; `ADAPTERS.deepseek` defined; `inspectModelSession` handles DeepSeek login URL patterns (`/sign_in`, `/login`, `/signin`).
- `zen-extension/content/automation.js`: DeepSeek adapter config duplicated with selectors, `loginPageUrlPatterns: [/\\/sign_in/i, /\\/login/i, /\\/signin/i]`, `guestAllowed: false`.
- `src/renderer/App.tsx`: Renders DeepSeek response card, session chip, and synthesis selector option.

**Testing evidence:**
- `live.log`: `RESULT_DEEPSEEK` shows error (`"DeepSeek: вкладка закрыта или перезагружена во время выполнения запроса."`) — tab closed/reloaded during request.
- `probe/report.json`: DeepSeek URL is `https://chat.deepseek.com/sign_in` — on sign-in page, no textarea/composer found.
- No successful DeepSeek response data exists in any log or probe file.
- `adapters.ts`: `guestAllowed: false` for DeepSeek — guest mode not expected to work.

**Verdict:** DeepSeek is **implemented across all layers** (adapter, IPC, bridge, extension, UI) but **untested** — no successful interaction has been observed. The adapter may not work in guest mode (requires login). Selectors may be outdated.

### 3.3 Synthesis — IMPLEMENTED but UNTESTED

**Implementation evidence:**
- `src/main/zen/bridge.ts`: `synthesize(request: SynthesisRequest)` method exists (~lines 540-575). Validates request, checks mutual exclusion locks, builds synthesis prompt, sends `send` command with `purpose: 'synthesis'`, `timeoutMs: 300000`.
- `src/main/automation/synthesis-prompt.ts`: `buildSynthesisPrompt(originalPrompt, answers)` constructs a structured prompt instructing the synthesis model to combine answers, remove duplicates, identify contradictions, separate facts from assumptions. Orders answers chatgpt → qwen → deepseek. Max 30,000 chars per answer.
- `src/main/ipc.ts`: `aggregator:synthesize` handler calls `validateSynthesisRequest(request)` then `getBridge().synthesize(...)`.
- `src/renderer/App.tsx`: `handleSynthesize()` collects answers from results, calls `window.aggregator.synthesize()`, displays `synthText` or `synthError`.
- `src/shared/types.ts`: `SynthesisRequest`, `SynthesisResult`, `SynthesisAnswer` types defined.

**Testing evidence:**
- `live.log`: `SYNTHESIS skipped: no completed answers` — synthesis was attempted but skipped because no model returned a completed answer.
- No synthesis output text exists in any log or probe file.
- `MULTI_AI_FOLLOWUP_AUDIT.md` section 3.7: "Synthesis never performed."

**Verdict:** Synthesis is **implemented across all layers** but **untested end-to-end** — never successfully executed with real data.

### 3.4 ChatGPT guest functionality — IMPLEMENTATION EVIDENCE EXISTS

**Evidence of successful guest-mode interaction:**
- `probe/` directory contains DOM snapshots showing ChatGPT with `TEST_OK` response in conversation (`gpt-after-send.json`).
- `MULTI_AI_FOLLOWUP_AUDIT.md` section 3.4.2: "Classification: REAL successful interaction with ChatGPT — 'TEST_OK' response confirmed in DOM."
- `adapters.ts`: ChatGPT `guestAllowed: true`.
- `live.log`: `SESSIONS chatgpt=logged-in` — ChatGPT session was active during send-all run.

**Limitations:**
- The successful ChatGPT interaction was in a manual probe context, not an automated test.
- `live.log` send-all run showed ChatGPT result as error (tab closed/reloaded during request) — inconsistent results between probe and live run.

**Verdict:** ChatGPT guest functionality has **actual implementation evidence of working** (TEST_OK response confirmed in DOM snapshots), but results are inconsistent and not captured by automated tests.

---

## 4. Architecture Verification

### 4.1 Main / Preload / Renderer boundaries — CONFIRMED SOUND

| Boundary | Implementation | Assessment |
|----------|---------------|------------|
| Preload → Renderer | `contextBridge.exposeInMainWorld('aggregator', {...})` in `preload/preload.cjs` | Narrow API surface; no `require`, `eval`, `Function`, or direct `ipcRenderer.send` |
| Renderer → Main | `ipcRenderer.invoke` / `ipcRenderer.on` via preload | Request/response and event subscription only |
| Main window config | `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` (`src/main/window.ts` lines 19-25) | Defense-in-depth correctly configured |
| Navigation/window control | `setWindowOpenHandler(() => ({ action: 'deny' }))`, `will-navigate` `preventDefault()` (lines 33-36) | All new windows and navigation blocked |

### 4.2 IPC validation — CONFIRMED

| Handler | Validation function | File:Line |
|---------|-------------------|-----------|
| `aggregator:focusModel` | `assertModel(model)` | `src/main/ipc.ts` line ~43 |
| `aggregator:sendAll` | `assertPrompt(prompt)` | `src/main/ipc.ts` line ~48 |
| `aggregator:sendOne` | `assertModel(model)` + `assertPrompt(prompt)` | `src/main/ipc.ts` line ~53 |
| `aggregator:synthesize` | `validateSynthesisRequest(request)` | `src/main/ipc.ts` line ~58 |
| `aggregator:copyText` | `typeof text !== 'string'` check + `MAX_COPY_CHARS` clamp | `src/main/ipc.ts` line ~77 |
| `aggregator:getBrowserInfo` | None (info-only) | — |
| `aggregator:getZenConnection` | None (info-only) | — |
| `aggregator:launchBrowser` | None | — |
| `aggregator:checkSessions` | None | — |
| `app:getVersion` | None | — |

No `child_process`, `exec`, `spawn`, `eval`, `new Function`, or `shell: true` in production main-process code.

### 4.3 WebSocket lifecycle — CONFIRMED SOUND

| Aspect | Implementation | File |
|--------|---------------|------|
| Bind address | `127.0.0.1` only | `src/main/zen/bridge.ts` `httpServer.listen(port, '127.0.0.1')` |
| Port range | 45123-45134 (12 attempts) | `src/main/zen/bridge.ts` `PORT_ATTEMPTS = 12` |
| Token generation | `randomBytes(32).toString('base64url')` (256-bit) | `src/main/zen/bridge.ts` `loadOrCreateToken()` |
| Token storage | `0o600` file mode | `src/main/zen/bridge.ts` `fs.writeFileSync(..., { mode: 0o600 })` |
| Token comparison | `timingSafeEqual` (constant-time) | `src/main/zen/bridge.ts` `tokensEqual()` |
| Origin validation | `moz-extension://` prefix required | `src/main/zen/bridge.ts` `handleConnection()` |
| HTTP `/pair` endpoint | 403 for non-extension origins, no CORS | `src/main/zen/bridge.ts` `handleHttp()` |
| Auth timeout | 5000ms | `src/main/zen/bridge.ts` `AUTH_TIMEOUT_MS` |
| Heartbeat | 25000ms with `socket.terminate()` on dead peers | `src/main/zen/bridge.ts` `HEARTBEAT_MS` |
| Socket replacement | `adoptSocket()` closes old socket with code 1008 'Replaced' | `src/main/zen/bridge.ts` lines 335-352 |
| Pending command cleanup | `rejectPending()` on socket close | `src/main/zen/bridge.ts` |
| Session check deduplication | `sessionCheck` promise deduplication | `src/main/zen/bridge.ts` lines 399-405 |

**Race condition assessment:**
- Socket replacement in `adoptSocket()`: POTENTIAL RACE — in-flight commands on replaced socket may timeout. Low probability due to single-threaded event loop.
- `batchActive`/`synthesisActive`/`running` flags: NOT A RACE — check-and-set is synchronous within a single event loop tick; no `await` between check and set.
- `sessionCheck` deduplication: CORRECT — intentional promise sharing, no race.

### 4.4 Adapter interfaces and duplication — CONFIRMED DUPLICATION

- `src/main/automation/adapters.ts`: Single source of truth for adapter configs (ChatGPT, Qwen, DeepSeek).
- `zen-extension/content/automation.js`: Contains a **complete duplicated copy** of all adapter configs (selectors, patterns, timeouts, completion modes).
- **Risk:** Changes to `adapters.ts` must be manually mirrored in `automation.js`, or the two will diverge, causing selector mismatches between the Playwright automation path and the extension DOM automation path.
- **Verdict:** CONFIRMED MEDIUM maintenance risk.

### 4.5 Error recovery — CONFIRMED GOOD WITH GAPS

| Scenario | Recovery | Gap |
|----------|----------|-----|
| WebSocket disconnect | `rejectPending()` + extension schedules reconnect every 5s | None |
| Token invalid (`auth-error`) | Pairing key removed; reconnect scheduled | None |
| Tab closed during request | `AutomationError('browser', ...)`; user must reopen | No automatic tab restoration |
| CAPTCHA / age gate | `blocked`/`manual` error; user resolves manually | No automatic re-check after delay |
| Login required | `login` error; user logs in manually | No automatic re-check after delay |
| Rate limit | `site` error with message | No exponential backoff |
| Browser crash | `context.on('close')` clears state; status = `stopped` | None |
| App quit | `before-quit` → `aggregator.close()` closes all servers/sockets | None |

**Gap:** No automatic recovery from persistent blocker states (R-09 confirmed). User must manually click "Повторить" (Retry).

### 4.6 Build configuration — CONFIRMED

| Setting | Value | Assessment |
|---------|-------|------------|
| Packager | `electron-builder` 26.18.0 | Current |
| Target | NSIS, x64 | Windows only |
| `oneClick` | `false` | User chooses install directory |
| `perMachine` | `false` | User-level install |
| Code signing | Not configured | Unsigned installer (R-13) |
| Auto-update | Not configured | No `updater`/`publish` fields |
| `asarUnpack` | Playwright + playwright-core | Correct for Playwright binary extraction |
| Packaged files | `dist-electron/**/*`, `preload/**/*`, `package.json` | Minimal, correct |
| CI/CD | None | No `.github/` or CI config (R-01) |

### 4.7 Extension manifest and permissions — CONFIRMED

| Item | Value | Assessment |
|------|-------|------------|
| `manifest_version` | 2 | Deprecated (R-10) |
| `gecko.id` | `multi-ai-aggregator@local` | Correct |
| Permissions | `storage`, `tabs`, `http://127.0.0.1/*`, 3 AI domains | Appropriately scoped, no `<all_urls>` |
| Background | `background.js`, `persistent: true` | Deprecated pattern (R-10) |
| Content scripts | Match 3 AI domains only, `document_idle` | Correctly scoped |
| `dev-pairing.json` | `maybeApplyDevPairing()` lines 105-117 | Dev-only, inert in production (R-11) |

---

## 5. Corrected Severity Summary

| ID | Original severity | Verified severity | Change | Reason |
|----|------------------|-------------------|--------|--------|
| R-01 | CRITICAL | CRITICAL | None | Zero tests is a genuine blocker |
| R-02 | HIGH | HIGH | None | Bearer token on disk — confirmed |
| R-03 | HIGH | HIGH | None | DeepSeek implemented but untested — core feature |
| R-04 | HIGH | HIGH | None | Synthesis implemented but never executed — core feature |
| R-05 | MEDIUM | MEDIUM | None | Conditionally exploitable; sandbox limits impact |
| R-06 | MEDIUM | MEDIUM | None | Maintenance risk confirmed |
| R-07 | MEDIUM | MEDIUM | None | Direct source of R-02 exposure |
| R-08 | MEDIUM | MEDIUM | None | Test-only script; pattern is unsafe |
| R-09 | MEDIUM | MEDIUM | None | Manual retry exists but no automatic recovery |
| R-10 | LOW | LOW | None | Deprecated manifest; future incompatibility |
| R-11 | LOW | LOW | None | Dev-only; inert in production |
| R-12 | LOW | LOW | None | Potential, not confirmed actual exposure |
| R-13 | LOW | LOW | None | Unsigned installer confirmed |
| R-14 | Informational | Informational | None | Positive finding confirmed |
| R-15 | Informational | Informational | None | Positive finding confirmed |

**No findings were downgraded or upgraded.** All 15 findings are factually correct based on source inspection. No false positives were identified.

---

## 6. QA Verification Conclusions

1. **Test framework absence:** CONFIRMED. No test framework installed, configured, or used. Manual probe scripts only.
2. **DeepSeek:** IMPLEMENTED across all layers but UNTESTED. No successful interaction observed. `guestAllowed: false` suggests login required.
3. **Synthesis:** IMPLEMENTED across all layers but UNTESTED end-to-end. `live.log` confirms "SYNTHESIS skipped: no completed answers."
4. **ChatGPT guest:** IMPLEMENTATION EVIDENCE EXISTS (TEST_OK response in probe DOM snapshots), but results inconsistent and not captured by automated tests.

**All 15 findings from QA_ARCHITECTURE_ASSESSMENT.md are verified as factually correct.** No false positives. No findings require severity changes.

---

**End of verification report.** This document was produced through read-only inspection of the workspace. No source code was modified, no tests were executed, and no application binaries were run.
