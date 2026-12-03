# STATIC SECURITY AUDIT — Multi-AI Aggregator

**Project:** Multi-AI Aggregator  
**Project directory:** `C:\Users\Sondr\Projects\Multi-AI Aggregator`  
**Audit type:** Independent static application security audit (READ-ONLY)  
**Mode:** READ-ONLY — no code modifications, no dependency installation, no npm commands, no application execution, no scripts, no binaries, no browser sessions  
**Auditor:** Independent application security auditor  
**Report date:** 2026-11-16  
**Current date:** November 16, 2026

---

## Executive Summary

This is a read-only static security audit of the Multi-AI Aggregator project — a local Electron/Vite/React application with a Zen Browser WebExtension that automates interaction with ChatGPT, Qwen, and DeepSeek through local browser automation (Playwright) and a local WebSocket bridge between the Electron main process and the Zen extension.

**No malicious code, remote code execution, credential theft, or indicators of compromise were found in the project source code.** The project appears to be a legitimate local AI aggregation tool.

However, **several security weaknesses were identified**, the most significant being:

1. **HIGH** — The WebSocket pairing bearer token is written to `live.log` on disk in plaintext, granting local access to the browser automation bridge.
2. **MEDIUM** — `process.env.ELECTRON_RENDERER_URL` is passed to `window.loadURL()` with no URL validation, enabling renderer redirect to arbitrary URLs.
3. **MEDIUM** — Test script `scripts/integration-zen.mjs` interpolates variables into `powershell.exe -Command` strings (shell injection pattern), and spawns `zen.exe` / runs `taskkill`.
4. **LOW** — Zen extension uses deprecated `manifest_version: 2`.
5. **LOW** — `dev-pairing.json` auto-apply mechanism exists in extension background script (dev-only, inert in production).

Existing security controls (contextIsolation, nodeIntegration: false, sandbox, origin validation, constant-time token comparison, token file mode 0o600, IPC input validation) are **actually enforced** in the source code and are working as designed.

---

## Scope

### In scope
- `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.mts`
- `src/main/**` (Electron main process, IPC, Zen bridge, automation)
- `src/renderer/**` (React renderer)
- `src/shared/types.ts`
- `preload/preload.cjs` (Electron preload script)
- `zen-extension/**` (manifest, background, content script, popup)
- `scripts/**` (build/test/integration scripts)
- Root-level `.ps1` forensic scripts
- Log files present on disk (read only, secrets not reproduced)

### Out of scope
- Host Windows operating system (not assessed)
- `node_modules/` contents (not inspected directly; assessed via lockfile metadata)
- Compiled/build artifacts in `dist-electron/` and `release/`
- Remote endpoints (not contacted)
- Runtime behavior (project code was not executed)

---

## Existing Security Controls — Enforcement Verification

| Control | Location | Enforced? | Evidence |
|---------|----------|-----------|----------|
| `contextIsolation: true` | `src/main/window.ts:20` | **YES** | `webPreferences.contextIsolation: true` |
| `nodeIntegration: false` | `src/main/window.ts:21` | **YES** | `webPreferences.nodeIntegration: false` |
| `sandbox: true` | `src/main/window.ts:22` | **YES** | `webPreferences.sandbox: true` |
| Preload path control | `src/main/window.ts:23` | **YES** | Absolute path via `path.join(app.getAppPath(), ...)` |
| `setWindowOpenHandler(deny)` | `src/main/window.ts:33` | **YES** | All new windows denied |
| `will-navigate` prevention | `src/main/window.ts:34-36` | **YES** | `event.preventDefault()` on all navigation |
| IPC input validation | `src/main/ipc.ts:8-75` | **YES** | `assertModel`, `assertPrompt`, `validateSynthesisRequest` |
| WebSocket origin restriction | `src/main/zen/bridge.ts:269-274` | **YES** | `origin.startsWith('moz-extension://')` |
| HTTP `/pair` origin gating | `src/main/zen/bridge.ts:257-260` | **YES** | 403 for non-extension origins, no CORS |
| Constant-time token compare | `src/main/zen/bridge.ts:80-85` | **YES** | `timingSafeEqual` |
| Token file mode 0o600 | `src/main/zen/bridge.ts:124-125` | **YES** | `fs.writeFileSync(..., { mode: 0o600 })` |
| Pairing URL validation | `zen-extension/background.js:parsePairing` | **YES** | `ws:` protocol, hostname `127.0.0.1`/`localhost` only |
| Auth timeout (5s) | `src/main/zen/bridge.ts:279-281` | **YES** | `setTimeout` closes unauthenticated socket |
| Heartbeat (25s) | `src/main/zen/bridge.ts:heartbeat` | **YES** | `setInterval` with `socket.terminate()` |
| ELECTRON_RENDERER_URL validation | `src/main/window.ts:38-40` | **NO** | Passed to `loadURL` with no allowlist |
| Pairing token not logged | `scripts/_live.mjs:23,25` | **NO** | Full `pairingCode` logged to `console.log` |

---

## Findings

---

### FINDING-001 — Full WebSocket pairing bearer token exposed in `live.log`

- **File path:** `C:\Users\Sondr\Projects\Multi-AI Aggregator\live.log` (lines 1-3)
- **Code location:** `scripts/_live.mjs` lines 23 and 25
- **Vulnerability description:** The file `live.log` contains the complete WebSocket pairing bearer token in plaintext:
  - Line 1: `CODE_SHOWN ws://127.0.0.1:45123|[REDACTED]`
  - Line 3: `CONNECTION_INFO {"wsUrl":"ws://127.0.0.1:45123","pairingCode":"ws://127.0.0.1:45123|[REDACTED]","connected":true,...}`
  
  The `_live.mjs` test script logs the pairing code via `log('CODE_SHOWN', ...)` (reads `.pairing-code` UI text, truncated to 45 chars) and `log('CONNECTION_INFO', ...)` (logs the full result of `window.aggregator.getZenConnection()`, which includes the complete untruncated `pairingCode`).
  
  The pairing code format is `ws://127.0.0.1:PORT|TOKEN`. This is a bearer credential granting access to the local WebSocket bridge, which can: send prompts to ChatGPT/Qwen/DeepSeek through the user's browser, read AI responses, check session state, open/focus browser tabs, and trigger synthesis.
  
  The token does NOT grant access to credentials, cookies, or passwords (the extension explicitly does not read those), and the bridge is localhost-only (not remotely reachable), but the token's presence in a log file is insecure storage of a bearer credential.
- **Exploitation prerequisites:** Local file-system read access to `live.log` (any local process or user with read permissions). The bridge must be running (token must be active).
- **Potential impact:** A local actor can obtain the pairing token and control the browser automation bridge — send/read AI conversations through the user's authenticated sessions. Cannot exfiltrate credentials or cookies. Cannot be exploited remotely (localhost-only).
- **Severity:** HIGH
- **Confirmed or theoretical:** CONFIRMED (directly observed in `live.log` and `_live.mjs`)
- **Recommended remediation:**
  1. Delete `live.log` and any other log files containing pairing codes.
  2. Modify `_live.mjs` to omit `pairingCode`/`wsUrl` from log output (log only `connected` boolean and `extensionVersion`).
  3. Rotate the bridge token by deleting `zen-bridge-token` in the app's `userData` directory after remediation.
  4. Add a project-wide rule: never log `pairingCode`, `token`, or `wsUrl` containing a token.

---

### FINDING-002 — Unvalidated `ELECTRON_RENDERER_URL` enables arbitrary renderer URL loading

- **File path:** `C:\Users\Sondr\Projects\Multi-AI Aggregator\src\main\window.ts` (lines 38-40)
- **Code location:** `createWindow()` function
- **Vulnerability description:** `createWindow()` reads `process.env.ELECTRON_RENDERER_URL` and, if set, calls `window.loadURL(devServerUrl)` with no URL validation, allowlisting, or scheme restriction. The `dev` script in `package.json` sets this to `http://localhost:5173`, but the code does not enforce that value. Any value can be supplied through the environment.
  
  While `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true` limit renderer capabilities, the preload (`preload/preload.cjs`) still exposes the `aggregator` IPC API, which includes `sendAll`, `sendOne`, `synthesize`, `launchBrowser`, `copyText`, and `getZenConnection`. A malicious renderer URL could abuse these IPC channels.
- **Exploitation prerequisites:** Ability to influence the `ELECTRON_RENDERER_URL` environment variable (e.g., via a compromised build process, malicious wrapper script, or user-controlled shell environment). The renderer must (re)load after the variable is set.
- **Potential impact:** Renderer redirect to an attacker-controlled page; potential abuse of exposed IPC API (sendAll, sendOne, copyText, launchBrowser, getZenConnection).
- **Severity:** MEDIUM
- **Confirmed or theoretical:** CONFIRMED (source code shows no validation)
- **Recommended remediation:** Restrict `loadURL` to an allowlist of trusted origins (`http://localhost:5173`, `http://127.0.0.1:5173` for dev; `file:` for production). Ignore `ELECTRON_RENDERER_URL` in production builds. Log a warning when a rejected value is supplied.

---

### FINDING-003 — PowerShell command string interpolation in test script

- **File path:** `C:\Users\Sondr\Projects\Multi-AI Aggregator\scripts/integration-zen.mjs` (lines 32-36)
- **Code location:** `execFileSync('powershell.exe', ['-NoProfile', '-Command', ...])`
- **Vulnerability description:** The integration test script constructs a PowerShell command string using template literals with `${stage}`, `${xpiZip}`, and `${xpi}` interpolated directly into the `-Command` parameter:
  ```javascript
  execFileSync('powershell.exe', [
    '-NoProfile',
    '-Command',
    `Compress-Archive -Path '${stage}\\\\*' -DestinationPath '${xpiZip}' -Force; Copy-Item -LiteralPath '${xpiZip}' -Destination '${xpi}' -Force`,
  ])
  ```
  If any interpolated value contains shell metacharacters (single quotes, semicolons, parentheses, `$`, `@`, backticks), an attacker could inject arbitrary PowerShell commands. While the current values are hardcoded paths, the pattern is unsafe and becomes exploitable if the script is generalized or made configurable.
- **Exploitation prerequisites:** Control over `stage`, `xpiZip`, or `xpi` variables (currently hardcoded but derived from `root` path). The script must be executed.
- **Potential impact:** Arbitrary PowerShell command execution if path variables are attacker-controlled or can be influenced.
- **Severity:** MEDIUM
- **Confirmed or theoretical:** CONFIRMED (template-literal interpolation into PowerShell `-Command` string observed in source)
- **Recommended remediation:** Replace inline PowerShell command strings with parameterized `.ps1` script files invoked via `execFileSync('powershell.exe', ['-NoProfile', '-File', scriptPath, '-Stage', stage, ...])` using argument arrays. Validate all path variables before use. Avoid template-literal construction of shell commands.

---

### FINDING-004 — `_live.mjs` logs pairing code (source of FINDING-001)

- **File path:** `C:\Users\Sondr\Projects\Multi-AI Aggregator\scripts/_live.mjs` (lines 23, 25)
- **Code location:** `log()` calls in the main test flow
- **Vulnerability description:** `_live.mjs` explicitly logs the pairing code:
  - Line 23: `log('CODE_SHOWN', (await page.locator('.pairing-code').innerText()).trim().slice(0, 45))` — logs `.pairing-code` UI text (full pairing code truncated to 45 chars).
  - Line 25: `log('CONNECTION_INFO', await page.evaluate(() => window.aggregator.getZenConnection()))` — logs the complete return value including full untruncated `pairingCode`.
  
  The `log()` helper (line 5) writes to `console.log`, which is captured into `live.log`. This is the direct path by which the bearer token reached disk.
- **Exploitation prerequisites:** The `_live.mjs` script must be executed; `live.log` must be readable by a local actor.
- **Potential impact:** Pairing token written to logs (see FINDING-001). Local actor can control the WebSocket bridge.
- **Severity:** MEDIUM
- **Confirmed or theoretical:** CONFIRMED (source code and `live.log` both confirm)
- **Recommended remediation:** Replace sensitive log calls with non-sensitive diagnostics:
  - Line 23: `log('CODE_SHOWN', 'pairing-code-displayed')`
  - Line 25: Log only `{ connected: Boolean, extensionVersion: string }`; omit `wsUrl` and `pairingCode`.

---

### FINDING-005 — Test script spawns `zen.exe` and runs `taskkill`

- **File path:** `C:\Users\Sondr\Projects\Multi-AI Aggregator\scripts/integration-zen.mjs` (lines 62-66, 107)
- **Code location:** `spawn('D:\\programs\\browsers\\zen.exe', ...)` and `execFileSync('taskkill', ['/PID', String(zen.pid), '/T', '/F'], ...)`
- **Vulnerability description:** The test script spawns `zen.exe` via `child_process.spawn` with a hardcoded path (`D:\\programs\\browsers\\zen.exe`), then terminates it with `taskkill /PID /T /F`. This is test-only code and not part of the production Electron application. However, if the script were ever run in a production context or modified maliciously, it could execute arbitrary processes. The hardcoded path is environment-specific and not validated before spawning.
- **Exploitation prerequisites:** The script must be executed; the `zen.exe` path must exist or be controllable.
- **Potential impact:** Unintended process execution; termination of user processes via `taskkill`.
- **Severity:** MEDIUM
- **Confirmed or theoretical:** CONFIRMED (spawn and taskkill calls observed in source)
- **Recommended remediation:** Restrict test scripts to CI/test contexts only. Validate executable paths before spawning. Use `shell: false` (default for `execFileSync`) and argument arrays.

---

### FINDING-006 — Zen extension uses deprecated `manifest_version: 2`

- **File path:** `C:\Users\Sondr\Projects\Multi-AI Aggregator\zen-extension/manifest.json` (line 2, lines 24-27)
- **Code location:** `manifest.json`
- **Vulnerability description:** The extension declares `"manifest_version": 2` with `background.scripts` and `browser_action`, which are manifest v2 constructs. Zen Browser (Firefox 128+) supports manifest v3. Manifest v2 is deprecated and has a weaker security model (no `host_permissions` array, different CSP enforcement for background scripts). This is not directly exploitable but represents outdated configuration that may become incompatible with future Zen Browser versions.
- **Exploitation prerequisites:** None (configuration issue, not a direct vulnerability).
- **Potential impact:** Future incompatibility with Zen Browser; weaker CSP model than manifest v3.
- **Severity:** LOW
- **Confirmed or theoretical:** CONFIRMED
- **Recommended remediation:** Migrate to manifest version 3 with `service_worker` background, `action`, and `host_permissions`.

---

### FINDING-007 — `dev-pairing.json` auto-apply mechanism (dev-only)

- **File path:** `C:\Users\Sondr\Projects\Multi-AI Aggregator\zen-extension/background.js` (lines 105-117)
- **Code location:** `maybeApplyDevPairing()` function
- **Vulnerability description:** `maybeApplyDevPairing()` reads `dev-pairing.json` from the extension's own URL (`browser.runtime.getURL('dev-pairing.json')`) and applies its `code` as the pairing code. This is wrapped in try/catch and only runs when no pairing exists. In production builds the file is absent, so it is inert. However, if a `dev-pairing.json` with an attacker-controlled pairing code were placed in the extension directory, it would be automatically applied at extension startup.
- **Exploitation prerequisites:** Write access to the extension directory to plant a malicious `dev-pairing.json`. Extension must be started with no existing pairing.
- **Potential impact:** Local pairing code override; attacker could force the extension to connect to an attacker-controlled bridge (if the attacker also controls the bridge at the specified ws://127.0.0.1:PORT).
- **Severity:** LOW
- **Confirmed or theoretical:** CONFIRMED (code path exists; inert in production but present)
- **Recommended remediation:** Remove or guard the `dev-pairing.json` mechanism in production builds. Remove `dev-pairing.json` from the extension package.

---

### FINDING-008 — `copyText` writes to clipboard (user-initiated, but IPC-exposed)

- **File path:** `C:\Users\Sondr\Projects\Multi-AI Aggregator\src/main/ipc.ts` (lines 77-80)
- **Code location:** `aggregator:copyText` IPC handler
- **Vulnerability description:** The `aggregator:copyText` handler calls `clipboard.writeText(text.slice(0, MAX_COPY_CHARS))` with `MAX_COPY_CHARS = 2_000_000`. This is user-initiated via the UI copy buttons. However, if the renderer were compromised (e.g., via FINDING-002 redirect), an attacker could invoke this IPC handler to write arbitrary text (up to 2 MB) to the clipboard. Clipboard contents could then be pasted elsewhere by the user, enabling social engineering or data exfiltration via clipboard.
- **Exploitation prerequisites:** Renderer compromise (e.g., via FINDING-002) or malicious IPC invocation from a compromised renderer process.
- **Potential impact:** Clipboard manipulation; potential social engineering via clipboard content; large data (up to 2 MB) can be written to clipboard.
- **Severity:** LOW
- **Confirmed or theoretical:** CONFIRMED (IPC handler exposes clipboard.writeText)
- **Recommended remediation:** This is inherent to the "copy" feature. Consider adding user confirmation or limiting to text the user explicitly selected. Reduce `MAX_COPY_CHARS` to a more reasonable limit.

---

### FINDING-009 — `console.error` may expose error messages containing user data

- **File path:** Multiple files: `src/main/main.ts`, `src/main/zen/bridge.ts`, `src/main/automation/browser-manager.ts`
- **Code location:** Multiple `console.error` calls throughout main process source
- **Vulnerability description:** Error handlers use `console.error` which may include error messages derived from AI service responses, page content snippets, or internal state. These are written to Electron process stderr/logs, not to a network endpoint, but could include user prompt text or AI response fragments if an error occurs during processing. For example, `browser-manager.ts` includes error messages in returned `ModelResult` objects and logs them.
- **Exploitation prerequisites:** Local access to Electron process logs/stderr. An error must occur during processing of user data.
- **Potential impact:** Local log exposure of partial user prompts or AI responses.
- **Severity:** LOW
- **Confirmed or theoretical:** CONFIRMED (console.error calls observed; error messages may contain user data)
- **Recommended remediation:** Sanitize error messages before logging; avoid recording user prompt or AI response text in logs. Use generic error messages in `console.error`.

---

### FINDING-010 — `AGGREGATOR_ZEN_PORT` environment variable can override bridge port

- **File path:** `C:\Users\Sondr\Projects\Multi-AI Aggregator\src/main/zen/bridge.ts` (lines 139, 158)
- **Code location:** `start()` and `getZenConnection()` functions
- **Vulnerability description:** Both `start()` and `getZenConnection()` read `process.env.AGGREGATOR_ZEN_PORT` to override the default port (45123). If an attacker can set this variable, they could influence which port the bridge listens on. Since the bridge binds only to 127.0.0.1 and requires token authentication, the practical impact is limited, but it changes the pairing code displayed to the user and could cause port confusion.
- **Exploitation prerequisites:** Ability to set `AGGREGATOR_ZEN_PORT` environment variable before the application starts.
- **Potential impact:** Port confusion; user may connect to an unexpected bridge instance; pairing code displayed may reference a non-standard port.
- **Severity:** LOW
- **Confirmed or theoretical:** CONFIRMED (env var read in source code)
- **Recommended remediation:** Document or remove the `AGGREGATOR_ZEN_PORT` env-var port override in production builds. Use a fixed port or configuration file instead.

---

### FINDING-011 — No code signing configured for NSIS installer

- **File path:** `C:\Users\Sondr\Projects\Multi-AI Aggregator\package.json` (build config, lines 50-64)
- **Code location:** `build.win` and `build.nsis` configuration
- **Vulnerability description:** The `electron-builder` configuration targets NSIS installer for x64 with `oneClick: false`, `perMachine: false`, `allowToChangeInstallationDirectory: true`, but has no code signing configuration (`win.certificate` or signing fields are absent). The NSIS installer will be unsigned. Windows SmartScreen may warn users; users cannot verify installer authenticity via Authenticode signature.
- **Exploitation prerequisites:** None (configuration gap; relevant if distributing to end users).
- **Potential impact:** Unsigned installer; Windows SmartScreen warnings; users cannot verify installer authenticity.
- **Severity:** LOW
- **Confirmed or theoretical:** CONFIRMED
- **Recommended remediation:** Add code signing configuration (`win.certificate`) if distributing installers to end users.

---

## Confirmed Vulnerabilities Summary

| ID | Severity | Confidence | File | Summary |
|----|----------|------------|------|---------|
| FINDING-001 | HIGH | CONFIRMED | `live.log`, `scripts/_live.mjs` | Full WebSocket pairing bearer token written to `live.log` in plaintext |
| FINDING-002 | MEDIUM | CONFIRMED | `src/main/window.ts:38-40` | `ELECTRON_RENDERER_URL` passed to `loadURL()` with no validation |
| FINDING-003 | MEDIUM | CONFIRMED | `scripts/integration-zen.mjs:32-36` | Template-literal interpolation into `powershell.exe -Command` string |
| FINDING-004 | MEDIUM | CONFIRMED | `scripts/_live.mjs:23,25` | Pairing code logged by `_live.mjs` (source of FINDING-001) |
| FINDING-005 | MEDIUM | CONFIRMED | `scripts/integration-zen.mjs:62-66,107` | Test script spawns `zen.exe` and runs `taskkill` |
| FINDING-006 | LOW | CONFIRMED | `zen-extension/manifest.json:2` | Deprecated `manifest_version: 2` |
| FINDING-007 | LOW | CONFIRMED | `zen-extension/background.js:105-117` | `dev-pairing.json` auto-apply mechanism |
| FINDING-008 | LOW | CONFIRMED | `src/main/ipc.ts:77-80` | `copyText` writes up to 2 MB to clipboard via IPC |
| FINDING-009 | LOW | CONFIRMED | `src/main/main.ts`, `bridge.ts`, `browser-manager.ts` | `console.error` may log user data in error messages |
| FINDING-010 | LOW | CONFIRMED | `src/main/zen/bridge.ts:139,158` | `AGGREGATOR_ZEN_PORT` env var can override bridge port |
| FINDING-011 | LOW | CONFIRMED | `package.json:50-64` | No code signing for NSIS installer |

---

## Priority Areas Detail

### 1. package.json and dependency lifecycle configuration
- No install lifecycle scripts (`preinstall`, `postinstall`, etc.) — **GOOD**
- All dependencies resolve from `registry.npmjs.org` with `sha512` integrity hashes — **GOOD**
- No `.npmrc` or `.env` files — **GOOD**
- Production dependencies: `playwright` 1.65.1, `ws` ^8.23.0 — both expected and legitimate
- `dev` script sets `ELECTRON_RENDERER_URL=http://localhost:5173` via `cross-env` — but `window.ts` does not validate this URL (FINDING-002)
- Build: `electron-builder` 26.18.0, NSIS installer, no code signing, no auto-update (FINDING-011)

### 2. PowerShell scripts and process execution
- Root-level `.ps1` files (`_forensic_scan.ps1`, `_p3_analysis.ps1`, `_tmp_fs.ps1`, `_tmp_fs2.ps1`, `_tmp_fs3.ps1`) are **forensic investigation scripts** (READ-ONLY, query Windows event logs, registry, temp files). Not part of the application.
- `scripts/integration-zen.mjs` uses `execFileSync('powershell.exe', ...)` with template literal interpolation (FINDING-003), `spawn('zen.exe')` (FINDING-005), `execFileSync('taskkill', ...)` (FINDING-005) — test-only, not production
- Production code: **NO** `child_process`, `exec`, `execSync`, `spawn`, `fork` in main process. Playwright launches browser (expected for automation).

### 3. Electron IPC and preload security
- `preload.cjs`: Uses `contextBridge.exposeInMainWorld('aggregator', {...})` — narrow API surface — **ENFORCED**
- Methods exposed: `getBrowserInfo`, `launchBrowser`, `checkSessions`, `focusModel`, `sendAll`, `sendOne`, `synthesize`, `copyText`, `getAppVersion`, `getZenConnection`, `onEvent`
- No `require`, `eval`, `ipcRenderer.send` exposed directly — only `ipcRenderer.invoke` and `ipcRenderer.on` for specific channels
- `window.ts`: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` — all **ENFORCED**
- `setWindowOpenHandler(() => ({ action: 'deny' }))` — **ENFORCED**
- `will-navigate` handler calls `event.preventDefault()` — **ENFORCED**
- IPC handlers in `ipc.ts` validate all inputs (`assertModel`, `assertPrompt`, `validateSynthesisRequest`) — **ENFORCED**

### 4. Renderer URL validation
- `window.ts:38-40`: `ELECTRON_RENDERER_URL` passed to `loadURL()` with **NO validation** — FINDING-002
- No URL allowlist, scheme restriction, or origin check

### 5. Zen Extension
- `manifest_version: 2` — deprecated (FINDING-006)
- Permissions: `storage`, `tabs`, `http://127.0.0.1/*`, `https://chatgpt.com/*`, `https://chat.qwen.ai/*`, `https://chat.deepseek.com/*` — appropriately scoped
- Content script runs on `document_idle` on the 3 AI domains only
- `background.js`: WebSocket to `ws://127.0.0.1:PORT`, origin validation (`moz-extension://` only), token auth
- `parsePairing`: validates `ws:` protocol, hostname `127.0.0.1` or `localhost` only — **ENFORCED**
- `discoverPairing`: fetches `http://127.0.0.1:PORT/pair` on ports 45123-45134 (1.2s timeout each)
- `maybeApplyDevPairing`: loads `dev-pairing.json` from extension URL (dev-only, FINDING-007)
- No cookie access, no password access, no `webRequest`, no `tabs.executeScript` on arbitrary pages

### 6. WebSocket Bridge
- `bridge.ts`: binds to `127.0.0.1` only — **ENFORCED** (not exposed to network)
- Port range: 45123-45134 (12 attempts)
- Token: `randomBytes(32).toString('base64url')` — 256-bit — **ENFORCED**
- Token storage: `userData/zen-bridge-token` with mode `0o600` — **ENFORCED**
- Token comparison: `timingSafeEqual` (constant-time) — **ENFORCED**
- Origin validation: WebSocket requires `origin.startsWith('moz-extension://')` — **ENFORCED**
- HTTP `/pair`: returns 403 for non-extension origins, no CORS grant — **ENFORCED**
- Auth timeout: 5000ms — **ENFORCED**
- Heartbeat: 25000ms with `socket.terminate()` — **ENFORCED**
- Command validation: actions restricted to `open`, `focus`, `checkSessions`, `send`; model validated; prompt validated (max 300,000 chars); timeout clamped 30s-330s — **ENFORCED**

### 7. Pairing tokens and credential handling
- Token generated with `randomBytes(32)` — 256-bit entropy — **ENFORCED**
- Token stored with mode `0o600` — **ENFORCED**
- Pairing code format: `ws://127.0.0.1:PORT|TOKEN`
- Token stored in `browser.storage.local` on extension side
- **CRITICAL GAP:** Token written to `live.log` in plaintext (FINDING-001, FINDING-004)
- No credentials, cookies, or passwords are accessed or stored by the extension

### 8. Filesystem access and path validation
- `bridge.ts`: reads/writes token file with mode `0o600` — appropriate
- `browser-manager.ts`: creates profile dir with `mkdirSync`, reads browser binary paths via `fs.existsSync` — no path traversal vulnerabilities (no user-controlled paths in file operations)
- No user-controlled file paths in any file operation — **ENFORCED**
- Token file permissions restrict access to owner only — **ENFORCED**

---

## Prioritized Remediation Backlog

| Priority | ID | Severity | File | Finding | Recommended Action |
|----------|----|----------|------|---------|-------------------|
| 1 | FINDING-001 | HIGH | `live.log`, `scripts/_live.mjs` | Pairing token in `live.log` | Delete `live.log`; remove pairing code from `_live.mjs` log output; rotate `zen-bridge-token` |
| 2 | FINDING-004 | MEDIUM | `scripts/_live.mjs:23,25` | `_live.mjs` logs pairing code | Replace sensitive log calls with non-sensitive diagnostics (`connected`, `extensionVersion` only) |
| 3 | FINDING-002 | MEDIUM | `src/main/window.ts:38-40` | Unvalidated `ELECTRON_RENDERER_URL` | Add URL allowlist (`http://localhost:5173`, `http://127.0.0.1:5173`); ignore env var in production |
| 4 | FINDING-003 | MEDIUM | `scripts/integration-zen.mjs:32-36` | PowerShell command string interpolation | Replace with parameterized `.ps1` script + argument arrays; validate paths |
| 5 | FINDING-005 | MEDIUM | `scripts/integration-zen.mjs:62-66,107` | `zen.exe` spawn + `taskkill` | Restrict to CI/test contexts; validate executable paths before spawn |
| 6 | FINDING-006 | LOW | `zen-extension/manifest.json:2` | Deprecated `manifest_version: 2` | Migrate to manifest v3 (`service_worker`, `host_permissions`) |
| 7 | FINDING-007 | LOW | `zen-extension/background.js:105-117` | `dev-pairing.json` auto-apply | Remove dev-pairing mechanism from production builds |
| 8 | FINDING-008 | LOW | `src/main/ipc.ts:77-80` | `copyText` clipboard write | Add user confirmation or reduce `MAX_COPY_CHARS` |
| 9 | FINDING-009 | LOW | `src/main/main.ts`, `bridge.ts`, `browser-manager.ts` | `console.error` may log user data | Sanitize error messages before logging |
| 10 | FINDING-010 | LOW | `src/main/zen/bridge.ts:139,158` | `AGGREGATOR_ZEN_PORT` env var override | Document or remove env-var port override in production |
| 11 | FINDING-011 | LOW | `package.json:50-64` | No code signing | Add `win.certificate` if distributing to end users |

---

## Verification Checklist

- [ ] `live.log` deleted or confirmed to contain no `ws://127.0.0.1:` pattern
- [ ] `_live.mjs` no longer logs `pairingCode`, `wsUrl`, or `.pairing-code` text
- [ ] `zen-bridge-token` file exists with mode `0o600` (after rotation)
- [ ] `src/main/window.ts` validates `ELECTRON_RENDERER_URL` against an allowlist
- [ ] Production builds ignore `ELECTRON_RENDERER_URL` and load packaged renderer
- [ ] `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` unchanged in `webPreferences`
- [ ] No template-literal command strings passed to `powershell.exe -Command` in `scripts/integration-zen.mjs`
- [ ] All `child_process` calls in scripts use argument arrays (no shell string construction)
- [ ] Zen extension migrated to manifest v3 (if implemented)
- [ ] No `console.error` call logs user prompt or AI response text

---

## Conclusion

The Multi-AI Aggregator source code contains **no malicious code, no remote code execution, no credential theft, and no indicators of compromise**. Existing security controls (contextIsolation, nodeIntegration: false, sandbox, WebSocket origin restriction, constant-time token comparison, token file mode 0o600, IPC input validation) are **actually enforced** in the source code.

The primary remediation focus should be on **FINDING-001** (pairing token exposed in `live.log`) and **FINDING-002** (unvalidated `ELECTRON_RENDERER_URL`), both of which are confirmed and have clear remediation paths. All other findings are low-to-medium severity and primarily affect defense-in-depth or test-only code paths.

---
*This report was generated from static source code inspection only. No project code was executed, no dependencies were installed, and no network contact was made. Actual token values were not reproduced in this report.*
