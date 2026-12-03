# MULTI_AI_INDEPENDENT_SECURITY_AUDIT.md

# Independent Defensive Security Audit — Multi-AI Aggregator

**Project:** Multi-AI Aggregator  
**Project directory:** `C:\Users\Sondr\Projects\Multi-AI Aggregator`  
**Baseline commit:** `e81aec8c627ce04cfb932eada8db9595e22b6e74`  
**Audit type:** Independent Defensive Security Audit  
**Mode:** READ-ONLY (no project code executed, no packages installed, no network contact)  
**Priority:** CRITICAL  
**Auditor:** Independent (no prior involvement in development or incident investigation)  
**Report date:** 2026-11-15

---

## 1. Executive Summary

This is an independent, read-only defensive security audit of the Multi-AI Aggregator project, an Electron/Vite/React application with a Zen Browser WebExtension that automates interaction with ChatGPT, Qwen, and DeepSeek through local browser automation (Playwright) and a local WebSocket bridge between the Electron main process and the Zen extension.

**No evidence of malicious code, remote code execution, credential theft, or active compromise was found in the project source code.** The project appears to be a legitimate local AI aggregation tool. All npm dependencies resolve from the official `registry.npmjs.org` with integrity hashes. No install lifecycle hooks, no obfuscated code, no suspicious PowerShell payloads, and no known malicious indicators (e.g., `178.16.54.107`, `NPM_PREFIX_JS`, `AppDomain.Load`, `FromBase64String`) are present in the source.

**Security weaknesses were identified that require remediation:**

1. **HIGH** — A full WebSocket pairing bearer token is written to `live.log` on disk (gitignored but present). This token grants access to the local WebSocket bridge, which can control browser automation (send prompts, read AI responses).
2. **MEDIUM** — `process.env.ELECTRON_RENDERER_URL` can redirect the renderer window to an arbitrary URL if the environment variable is controllable (dev-mode code path).
3. **MEDIUM** — A test/integration script (`scripts/integration-zen.mjs`) executes `powershell.exe` and spawns `zen.exe` via `child_process`. This is test-only, not production code.
4. **LOW** — The Zen extension uses deprecated `manifest_version: 2`.
5. **LOW** — A `dev-pairing.json` mechanism exists in the extension background script (dev-only, inert in production).

**Overall assessment: FINDINGS REQUIRE REVIEW** — the project contains no malicious code, but has security weaknesses (chiefly insecure logging of a bearer token) that should be remediated before any release or broader use.

This assessment concerns the project source code only. It does **not** establish that the host Windows operating system is clean.

---

## 2. Audit Scope and Limitations

### In scope
- All project source files under `src/`, `zen-extension/`, `preload/`, `scripts/`
- `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.mts`, `.gitignore`
- Git repository state (HEAD, working tree, untracked files)
- Log files present on disk (read only, secrets not reproduced)
- Build/release configuration in `package.json`

### Out of scope
- The host Windows operating system (not assessed)
- The user's Zen Browser profile or authenticated sessions (not inspected, not exported)
- Remote endpoints (not contacted, no content downloaded)
- `node_modules/` contents (not inspected directly; assessed via lockfile metadata)
- Compiled/build artifacts in `dist-electron/` and `release/` (empty or gitignored)
- Runtime behavior (project code was not executed)

### Constraints observed
- No `bash` tool available to this auditor; Git state was gathered via the `explore` subagent using read-only git commands only.
- No `npm`, `node`, `npx`, `pnpm`, `yarn`, PowerShell, or project script execution was performed, per safety rules.
- Actual token values are redacted in this report.

---

## 3. Repository Integrity

| Item | Result |
|------|--------|
| Current Git HEAD | `e81aec8c627ce04cfb932eada8db9595e22b6e74` |
| Baseline commit | `e81aec8c627ce04cfb932eada8db9595e22b6e74` — **MATCH** |
| Branch | `main` |
| Commit count | 1 (initial implementation) |
| Working tree | Clean |
| Tracked file changes vs HEAD | None |
| Untracked files | None |
| `.git` directory present | Yes |

### Observed files on disk (gitignored, not in git)
- `live.log`, `app.log`, `app.err.log`, `live.err.log`, `sig-nopref.log`, `sig-nopref.err`, `sig-pref.log`, `sig-pref.err`
- `live-send.png`, `live-sessions.png`, `live-ui.png`, `smoke-main.png`, `smoke-packaged.png`, `smoke-send.png`, `smoke-synthesis.png`, `smoke-zen.png`, `verify-restart.png`, `verify-startup.png`
- `MULTI_AI_FOLLOWUP_AUDIT.md` (a prior auditor's follow-up report, dated 2026-11-14)
- `dist-electron/` (empty), `release/` (empty), `probe/` (empty), `.probe-profile/` (empty), `node_modules/`

### FINDING-001 — Repository integrity confirmed
- **Severity:** INFO
- **Confidence:** CONFIRMED
- **File:** `.git/` (HEAD `e81aec8c627ce04cfb932eada8db9595e22b6e74`)
- **Description:** The repository HEAD matches the specified baseline commit. The working tree is clean with one commit and no untracked files. No evidence of git history tampering or unexpected tracked-file modifications.
- **Evidence:** `git status` returned "nothing to commit, working tree clean"; `git log --oneline -5` shows a single commit; `git diff --stat HEAD` empty; `git ls-files --others --exclude-standard` empty.
- **Potential impact:** None.
- **Recommended action:** None required. Maintain the clean state.

---

## 4. npm Supply-Chain Findings

### package.json scripts
The `scripts` section contains: `dev`, `build`, `start`, `typecheck`, `pack`, `dist`.

**No install lifecycle scripts are present** (`preinstall`, `install`, `postinstall`, `prepare`, `prepublish`, `prepublishOnly`, `prebuild`, `postbuild`, `pretest`, `posttest` are all absent). No script launches PowerShell, executes downloaded files, modifies environment variables beyond `cross-env`, accesses user directories, modifies registry/startup, or executes obfuscated JavaScript.

The `dev` script uses `concurrently`, `wait-on`, and `cross-env` to set `ELECTRON_RENDERER_URL=http://localhost:5173` and launch Electron. This is standard development tooling.

### Dependencies
**Direct dependencies:**
- `playwright` `1.65.1` — browser automation (expected, used by `browser-manager.ts`)
- `ws` `^8.23.0` — WebSocket library (expected, used by `bridge.ts`)

**Dev dependencies:** Standard Electron/React/Vite/TypeScript tooling (`electron` `45.3.2`, `electron-builder` `26.18.0`, `vite` `8.3.8`, `typescript` `5.9.3`, `react` `19.3.1`, `@vitejs/plugin-react` `6.3.0`, `concurrently` `10.0.7`, `cross-env` `7.0.3`, `wait-on` `9.5.1`, and type packages). None appear unnecessary or suspicious.

### package-lock.json
- Lockfile version: 3
- All `resolved` URLs point to `https://registry.npmjs.org/` (the official npm registry)
- All entries include `integrity` hashes (sha512)
- No `git+`, `git://`, GitHub tarball, or arbitrary URL sources
- No unknown registries
- Dependency versions match `package.json`
- No typosquatting indicators detected in package names

### `.npmrc` / `.env`
- No `.npmrc` file exists.
- No `.env` or `.env.*` file exists.

### FINDING-002 — No install lifecycle scripts
- **Severity:** INFO
- **Confidence:** CONFIRMED
- **File:** `package.json` (lines 7-14)
- **Description:** No `preinstall`, `install`, `postinstall`, `prepare`, or similar lifecycle hooks are defined. This eliminates a common supply-chain attack vector.
- **Evidence:** Inspected `package.json` scripts section; only `dev`, `build`, `start`, `typecheck`, `pack`, `dist` are present.
- **Potential impact:** None.
- **Recommended action:** None required.

### FINDING-003 — Dependencies resolve from official registry with integrity hashes
- **Severity:** INFO
- **Confidence:** CONFIRMED
- **File:** `package-lock.json` (throughout)
- **Description:** All 100+ `resolved` entries inspected point to `registry.npmjs.org` with valid `integrity` (sha512) hashes. No git-based, arbitrary-URL, or unknown-registry sources.
- **Evidence:** Grep of `package-lock.json` for `resolved` — all matches are `https://registry.npmjs.org/...`; all adjacent lines contain `integrity: "sha512-..."`.
- **Potential impact:** None.
- **Recommended action:** None required.

### FINDING-004 — No `.npmrc` or `.env` configuration files
- **Severity:** INFO
- **Confidence:** CONFIRMED
- **File:** Project root
- **Description:** No `.npmrc` (registry configuration, auth tokens) and no `.env*` (environment variable defaults) files exist. This means no npm configuration or environment variables are baked into the project that could alter install behavior or inject credentials.
- **Evidence:** Glob for `.npmrc` and `.env*` returned no files; directory listing confirms absence.
- **Potential impact:** None.
- **Recommended action:** None required.

---

## 5. Environment and Shell Findings

### Suspicious indicator search
Searched all project text files for: `178.16.54.107`, `NPM_PREFIX_JS`, `npm_config_yes`, `AppDomain.Load`, `FromBase64String`, `GetResponseStream`, `System.Net.WebRequest`.

**Result: No matches found in any project source file.** The presence of `npm_config_yes=true` and `NPM_PREFIX_JS` that were reported elsewhere cannot be linked to this repository — neither string appears anywhere in the project source, scripts, configuration, or logs.

### Environment variable usage in source
The following environment variables are read by source code (all legitimate, documented purposes):

| Variable | File | Line | Purpose |
|----------|------|------|---------|
| `ELECTRON_RENDERER_URL` | `src/main/window.ts` | 38-40 | Loads dev server URL if set (dev mode) |
| `AGGREGATOR_ZEN_PORT` | `src/main/zen/bridge.ts` | 139, 158 | Overrides WebSocket bridge port |
| `AGGREGATOR_BROWSER_CHANNEL` | `src/main/automation/browser-manager.ts` | 123 | Forces a specific browser channel |
| `ProgramFiles`, `ProgramFiles(x86)`, `LOCALAPPDATA` | `src/main/automation/browser-manager.ts` | 110-112 | Locates installed Chrome/Edge binaries |

### FINDING-005 — No suspicious indicators in project source
- **Severity:** INFO
- **Confidence:** CONFIRMED
- **File:** All project source files
- **Description:** None of the known suspicious indicators (`178.16.54.107`, `NPM_PREFIX_JS`, `npm_config_yes`, `AppDomain.Load`, `FromBase64String`, `GetResponseStream`, `System.Net.WebRequest`) appear anywhere in the project. The prior incident indicators cannot be attributed to this repository based on source inspection.
- **Evidence:** Grep across all project text files returned zero matches.
- **Potential impact:** None.
- **Recommended action:** None required.

### FINDING-006 — `ELECTRON_RENDERER_URL` can redirect the renderer to an arbitrary URL
- **Severity:** MEDIUM
- **Confidence:** CONFIRMED
- **File:** `src/main/window.ts`, lines 38-40
- **Description:** `window.ts` reads `process.env.ELECTRON_RENDERER_URL` and, if set, calls `window.loadURL(devServerUrl)` with no validation of the URL. An attacker who can influence this environment variable could cause the renderer to load an attacker-controlled page. While `contextIsolation`, `nodeIntegration: false`, and `sandbox` limit what that page can do, the preload still exposes the `aggregator` IPC API (which can send prompts to AI services and copy text to clipboard), so a malicious renderer URL could abuse those IPC channels.
- **Evidence:** `src/main/window.ts` lines 38-40: `void window.loadURL(devServerUrl)` with no URL allowlist or origin check. The `dev` script sets this to `http://localhost:5173`, but the code does not enforce that value.
- **Potential impact:** Renderer redirect to malicious page; potential abuse of exposed IPC API (sendAll, sendOne, copyText, launchBrowser).
- **Recommended action:** Restrict `loadURL` to an allowlist of trusted origins (e.g., `http://localhost:5173` and `file:`), or remove the env-var code path for production builds.

---

## 6. Electron Security Findings

### BrowserWindow configuration (`src/main/window.ts`)
- `contextIsolation: true` (line 20) — **enabled**
- `nodeIntegration: false` (line 21) — **disabled**
- `sandbox: true` (line 22) — **enabled**
- Preload path: `path.join(app.getAppPath(), 'preload', 'preload.cjs')` (line 23) — controlled, absolute path
- `setWindowOpenHandler(() => ({ action: 'deny' }))` (line 33) — all new windows denied
- `will-navigate` handler calls `event.preventDefault()` (lines 34-36) — all navigation blocked

### Preload (`preload/preload.cjs`)
- Uses `contextBridge.exposeInMainWorld('aggregator', {...})` — exposes a narrow, typed API surface
- Methods: `getBrowserInfo`, `launchBrowser`, `checkSessions`, `focusModel`, `sendAll`, `sendOne`, `synthesize`, `copyText`, `getAppVersion`, `getZenConnection`, `onEvent`
- No `require`, `eval`, `Function`, or `ipcRenderer.send` exposed directly — only `ipcRenderer.invoke` and `ipcRenderer.on` for specific channels
- No shell execution or file system access exposed to renderer

### IPC handlers (`src/main/ipc.ts`)
All handlers include input validation:
- `assertModel` — validates against `MODEL_IDS` (chatgpt/qwen/deepseek)
- `assertPrompt` — validates non-empty string, max 300,000 chars
- `validateSynthesisRequest` — validates full request structure
- `copyText` — validates string, clamps to 2,000,000 chars
- No `child_process`, `exec`, `execSync`, `spawn`, `fork`, `eval`, `new Function`, `shell: true` anywhere in production main-process code

### Window.ts dev URL concern
Covered in FINDING-006 above.

### FINDING-007 — BrowserWindow security configuration is sound
- **Severity:** INFO
- **Confidence:** CONFIRMED
- **File:** `src/main/window.ts` (lines 19-25, 33-36)
- **Description:** `contextIsolation`, `nodeIntegration: false`, `sandbox`, preload path control, window-open denial, and navigation prevention are all correctly configured. This is defense-in-depth for the renderer.
- **Evidence:** Source inspection confirms all settings.
- **Potential impact:** None.
- **Recommended action:** None required.

### FINDING-008 — IPC handlers validate input
- **Severity:** INFO
- **Confidence:** CONFIRMED
- **File:** `src/main/ipc.ts` (lines 8-75)
- **Description:** Every IPC handler validates its arguments before forwarding to the bridge. No arbitrary command execution, file access, or URL opening is exposed via IPC.
- **Evidence:** `assertModel`, `assertPrompt`, `validateSynthesisRequest` functions and per-handler validation.
- **Potential impact:** None.
- **Recommended action:** None required.

### FINDING-009 — `copyText` writes to clipboard (user-initiated)
- **Severity:** LOW
- **Confidence:** CONFIRMED
- **File:** `src/main/ipc.ts`, lines 77-80
- **Description:** The `aggregator:copyText` handler calls `clipboard.writeText(text.slice(0, MAX_COPY_CHARS))`. This is user-initiated via the UI copy buttons, but if the renderer were compromised (e.g., via FINDING-006 redirect), an attacker could invoke this to write arbitrary text to the clipboard. Clipboard contents could then be pasted elsewhere by the user.
- **Evidence:** `ipc.ts` line 79: `clipboard.writeText(text.slice(0, MAX_COPY_CHARS))`.
- **Potential impact:** Clipboard manipulation; potential social engineering via clipboard content.
- **Recommended action:** This is inherent to the "copy" feature. Consider adding a user confirmation or limiting to text the user explicitly selected. Low priority.

### FINDING-010 — console.error may log error details
- **Severity:** LOW
- **Confidence:** CONFIRMED
- **File:** `src/main/main.ts` (lines 40, 63, 83, 86); `src/main/zen/bridge.ts` (lines 202, 362, 463); `src/main/automation/browser-manager.ts` (lines 169, 187, 308, 348, 1038)
- **Description:** Error handlers use `console.error` which may include error messages derived from AI service responses, page content snippets, or internal state. These are written to the Electron process stderr/logs, not to a network endpoint, but could include user prompt text or AI response fragments in error messages.
- **Evidence:** Multiple `console.error` calls throughout main process source.
- **Potential impact:** Local log exposure of user prompts/AI responses in error messages.
- **Recommended action:** Review error logging to avoid recording user prompt or AI response text in logs.

---

## 7. Zen Extension Findings

### manifest.json (`zen-extension/manifest.json`)
- `manifest_version: 2` — deprecated (Zen/Firefox-specific; manifest v3 not used)
- `browser_specific_settings.gecko.id: "multi-ai-aggregator@local"`
- Permissions: `storage`, `tabs`, `http://127.0.0.1/*`, `https://chatgpt.com/*`, `https://chat.qwen.ai/*`, `https://chat.deepseek.com/*`
- Content scripts: match only `chatgpt.com/*`, `chat.qwen.ai/*`, `chat.deepseek.com/*`; inject `content/automation.js` at `document_idle`
- Background: `background.js`, `persistent: true`
- No `<all_urls>` permission, no remote script loading, no externally connectable declarations

### background.js (`zen-extension/background.js`)
- Connects via WebSocket to `ws://127.0.0.1:PORT` only (validated by `parsePairing` — hostname must be `127.0.0.1` or `localhost`, protocol must be `ws:`)
- Pairing code stored in `browser.storage.local` under key `maiPairing`
- `discoverPairing()` fetches `http://127.0.0.1:PORT/pair` on ports 45123-45134 (1.2s timeout each)
- `maybeApplyDevPairing()` loads `dev-pairing.json` from the extension's own URL (dev-only; fails silently in production)
- Auth: sends `{ type: 'auth', token, extensionVersion }` on WebSocket open
- Commands handled: `open`, `focus`, `checkSessions`, `send` (with model validation and prompt validation)
- No cookie access, no password access, no `webRequest`, no `tabs.executeScript` on arbitrary pages

### content/automation.js
- Runs only on the three AI service domains (matched by hostname)
- DOM automation only: fills composer, clicks send, reads assistant messages
- No network requests except those made by the page itself
- No credential or cookie access

### popup.js / popup.html
- Displays connection status and pairing code input
- Footer states: "Оно не читает cookies и пароли и не отправляет данные никуда, кроме localhost" (It does not read cookies and passwords and does not send data anywhere except localhost) — accurate based on code inspection

### FINDING-011 — Zen extension uses deprecated manifest_version 2
- **Severity:** LOW
- **Confidence:** CONFIRMED
- **File:** `zen-extension/manifest.json`, lines 2 and 24-27
- **Description:** The extension declares `"manifest_version": 2` with `background.scripts` and `browser_action`, which are manifest v2 constructs. Zen Browser (Firefox 128+) supports manifest v3. Manifest v2 is deprecated and less secure (no content security policy enforcement for background scripts in the same way, no host_permissions array, etc.). This is not an exploitable vulnerability by itself but represents outdated configuration.
- **Evidence:** `manifest.json` line 2: `"manifest_version": 2`; line 24-27: `"background": { "scripts": ["background.js"], "persistent": true }`.
- **Potential impact:** Future incompatibility with Zen Browser; weaker CSP model than manifest v3.
- **Recommended action:** Migrate to manifest version 3 with `service_worker` background and `host_permissions`.

### FINDING-012 — Extension permissions are appropriately scoped
- **Severity:** INFO
- **Confidence:** CONFIRMED
- **File:** `zen-extension/manifest.json`, lines 16-23
- **Description:** Permissions are limited to `storage`, `tabs`, `http://127.0.0.1/*`, and the three AI service domains. No `<all_urls>`, no remote hosts, no broad host access.
- **Evidence:** Manifest permissions array.
- **Potential impact:** None.
- **Recommended action:** None required.

### FINDING-013 — `dev-pairing.json` mechanism (dev-only)
- **Severity:** LOW
- **Confidence:** CONFIRMED
- **File:** `zen-extension/background.js`, lines 105-117
- **Description:** `maybeApplyDevPairing()` reads `dev-pairing.json` from the extension's own URL (`browser.runtime.getURL('dev-pairing.json')`) and applies its `code` as the pairing code. This is wrapped in try/catch and only runs when no pairing exists. In production builds the file is absent, so it is inert. However, if a `dev-pairing.json` with an attacker-controlled pairing code were somehow placed in the extension directory, it would be automatically applied.
- **Evidence:** `background.js` lines 105-117.
- **Potential impact:** Local pairing code override if extension directory is writable by an attacker.
- **Recommended action:** Remove or guard the `dev-pairing.json` mechanism in production builds.

---

## 8. WebSocket Bridge Findings

### Bridge configuration (`src/main/zen/bridge.ts`)
- **Bind address:** `127.0.0.1` only (loopback) — line 178: `httpServer.listen(port, '127.0.0.1')`. Not exposed to the network.
- **Port range:** 45123-45134 (DEFAULT_PORT 45123, 12 attempts) — lines 21-22, 158-189
- **Token generation:** `randomBytes(32).toString('base64url')` — 256-bit token — line 123
- **Token storage:** `dataDir/zen-bridge-token` with `mode: 0o600` — lines 112, 124-125
- **Token comparison:** `timingSafeEqual` (constant-time) — lines 80-85
- **Origin validation:** WebSocket connections require `origin.startsWith('moz-extension://')` — lines 269-274; HTTP `/pair` returns 403 for non-extension origins — lines 257-260
- **Authentication required:** Every WebSocket connection must authenticate within `AUTH_TIMEOUT_MS` (5000ms) — lines 23, 279-281, 288-302
- **Token not logged:** No token values appear in `console.error` or any log output
- **Command validation:** Actions restricted to `open`, `focus`, `checkSessions`, `send`; model validated against `MODEL_IDS`; prompt validated (max 300,000 chars); timeout clamped to 30s-330s — see `bridge.ts` `sendCommand` and extension `executeAction`

### Communication path trust boundaries
```
Electron Main Process
        | (IPC from renderer, validated)
        v
Local WebSocket Bridge (ws://127.0.0.1:PORT)
        | (WebSocket, origin-restricted to moz-extension://, token-authenticated)
        v
Zen Extension Background Script
        | (browser.tabs.sendMessage to content script)
        v
Content Script (chatgpt.com / chat.qwen.ai / chat.deepseek.com)
        | (DOM automation only)
        v
AI service (user's own session)
```

### FINDING-014 — WebSocket bridge binds exclusively to loopback
- **Severity:** INFO
- **Confidence:** CONFIRMED
- **File:** `src/main/zen/bridge.ts`, line 178
- **Description:** The bridge HTTP/WebSocket server listens only on `127.0.0.1`. Remote hosts cannot connect. This correctly contains the bridge to the local machine.
- **Evidence:** `httpServer.listen(port, '127.0.0.1')`.
- **Potential impact:** None.
- **Recommended action:** None required.

### FINDING-015 — Token generation, storage, and comparison are sound
- **Severity:** INFO
- **Confidence:** CONFIRMED
- **File:** `src/main/zen/bridge.ts`, lines 80-85, 116-127
- **Description:** Token is 256-bit random (`randomBytes(32)`), stored with `0o600` permissions, and compared with `timingSafeEqual` (constant-time, resistant to timing attacks).
- **Evidence:** Source inspection confirms all three properties.
- **Potential impact:** None.
- **Recommended action:** None required.

### FINDING-016 — Origin and authentication restrictions are enforced
- **Severity:** INFO
- **Confidence:** CONFIRMED
- **File:** `src/main/zen/bridge.ts`, lines 250-260, 269-302
- **Description:** WebSocket connections are rejected unless `Origin: moz-extension://`; non-authenticated messages are closed with code 1008; authentication has a 5-second timeout; HTTP `/pair` endpoint returns token only to extension origins (403 otherwise, no CORS grant to regular web pages).
- **Evidence:** Source inspection of `handleHttp` and `handleConnection`.
- **Potential impact:** None.
- **Recommended action:** None required.

### FINDING-017 — `AGGREGATOR_ZEN_PORT` environment variable can override bridge port
- **Severity:** LOW
- **Confidence:** CONFIRMED
- **File:** `src/main/zen/bridge.ts`, lines 139, 158
- **Description:** `getZenConnection()` and `start()` both read `process.env.AGGREGATOR_ZEN_PORT` to override the default port. If an attacker can set this variable, they could influence which port the bridge listens on. Since the bridge binds only to 127.0.0.1 and requires token authentication, the practical impact is limited, but it changes the pairing code displayed to the user.
- **Evidence:** Lines 139 and 158 reference `process.env.AGGREGATOR_ZEN_PORT`.
- **Potential impact:** Port confusion; user may connect to unexpected bridge instance.
- **Recommended action:** Document or remove env-var port override in production.

---

## 9. Network Communication Findings

### Endpoints identified in source

| Endpoint | Type | Classification |
|----------|------|----------------|
| `https://chatgpt.com/` | Browser navigation (Playwright + extension content script) | Expected AI service |
| `https://chat.qwen.ai/` | Browser navigation (Playwright + extension content script) | Expected AI service |
| `https://chat.deepseek.com/` | Browser navigation (Playwright + extension content script) | Expected AI service |
| `ws://127.0.0.1:45123-45134` | WebSocket bridge (localhost only) | Expected local communication |
| `http://127.0.0.1:PORT/pair` | HTTP pairing token endpoint (localhost, extension-origin only) | Expected local communication |
| `http://localhost:5173` | Vite dev server (dev mode only) | Expected build infrastructure |
| `ws://127.0.0.1:PORT` (from pairing code) | WebSocket from extension to bridge | Expected local communication |

### No suspicious network indicators
- No remote script loading (`fetch`/`XMLHttpRequest` to external domains in extension background or content scripts — extension only fetches `127.0.0.1:PORT/pair`)
- No telemetry, analytics, or update endpoints
- No `WebRequest` API usage, no dynamic code loading (`eval`/`Function`/`import()` of remote code)
- `browser.runtime.getURL('dev-pairing.json')` loads a local extension file, not a remote URL

### FINDING-018 — All external endpoints are expected AI services
- **Severity:** INFO
- **Confidence:** CONFIRMED
- **File:** `src/main/automation/adapters.ts` (lines 27, 70, 113); `zen-extension/manifest.json` (lines 20-22); `zen-extension/background.js` (lines 5-7)
- **Description:** The only external domains contacted are `chatgpt.com`, `chat.qwen.ai`, and `chat.deepseek.com` — the three services the application is designed to interact with. No unknown, suspicious, or third-party endpoints are present.
- **Evidence:** Adapter URLs and manifest permissions.
- **Potential impact:** None.
- **Recommended action:** None required.

---

## 10. File-System and Process Execution Findings

### Production code file-system access
| Operation | File | Lines | Purpose |
|-----------|------|-------|---------|
| `fs.readFileSync` (token file) | `src/main/zen/bridge.ts` | 118 | Read stored pairing token |
| `fs.writeFileSync` (token file, mode 0o600) | `src/main/zen/bridge.ts` | 124-125 | Create token file with restricted permissions |
| `fs.mkdirSync` (data dir, profile dir) | `bridge.ts` line 124; `browser-manager.ts` line 235 | — | Create data/profile directories |
| `fs.existsSync` (browser binary detection) | `src/main/automation/browser-manager.ts` | 129, 134, 145 | Detect installed Chrome/Edge |
| `fs.readFileSync`/`fs.writeFileSync` (browser profile) | Playwright `launchPersistentContext` | — | Browser user profile (expected) |

### Production code process execution
- **No `child_process`, `exec`, `execSync`, `spawn`, `fork` in production main-process code.**
- `browser-manager.ts` uses Playwright `chromium.launchPersistentContext` (spawns a browser process — expected for automation).
- `headless: false`, `acceptDownloads: false` — browser is visible and downloads are disabled.
- Browser located via `ProgramFiles`, `LOCALAPPDATA`, or Playwright's bundled Chromium.

### Test script process execution (NOT production code)
`scripts/integration-zen.mjs` (lines 32-36, 62-66, 107):
- `execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Compress-Archive ...'])`
- `spawn('D:\\programs\\browsers\\zen.exe', [...])`
- `execFileSync('taskkill', ['/PID', String(zen.pid), '/T', '/F'])`

This is a test/integration script used to package the extension as an XPI and launch Zen Browser for testing. It is not part of the shipped application.

### FINDING-019 — Test script executes PowerShell and spawns processes
- **Severity:** MEDIUM
- **Confidence:** CONFIRMED
- **File:** `scripts/integration-zen.mjs`, lines 32-36, 62-66, 107
- **Description:** The integration test script uses `child_process.execFileSync` to run `powershell.exe -NoProfile -Command` (to create a ZIP archive) and `child_process.spawn` to launch `zen.exe`, then `taskkill` to terminate it. This is test-only code and not part of the production Electron application, but it demonstrates that the project contains scripts that execute PowerShell and spawn external processes. If such a script were ever run in a production context or modified maliciously, it could execute arbitrary commands.
- **Evidence:** `integration-zen.mjs` lines 32-36 (`execFileSync('powershell.exe', ...)`), lines 62-66 (`spawn('D:\\programs\\browsers\\zen.exe', ...)`), line 107 (`execFileSync('taskkill', ...)`).
- **Potential impact:** Arbitrary command execution if test script is run with attacker-controlled input (e.g., the `stage` or `xpiZip` paths are interpolated into the PowerShell command without sanitization — line 35 uses template literal with user-controlled `stage` and `xpiZip` variables).
- **Recommended action:** Restrict test scripts to CI/test contexts only; sanitize any variables interpolated into shell commands; consider removing PowerShell dependency from test scripts.

### FINDING-020 — No persistence mechanisms in production code
- **Severity:** INFO
- **Confidence:** CONFIRMED
- **File:** All production source
- **Description:** No code writes to startup locations, creates scheduled tasks, modifies registry entries, or installs services. The application does not establish persistence.
- **Evidence:** Absence of `schtasks`, `reg add`, startup folder, or registry modification patterns in source.
- **Potential impact:** None.
- **Recommended action:** None required.

---

## 11. Logging and Data Exposure

### Logging implementation
The application uses `console.error` and `console.log` throughout the main process, renderer, extension background, and test scripts. Logs are not written to a centralized logging service or external endpoint.

### Log files on disk
- `live.log` — **Contains the full WebSocket pairing token** (see FINDING-021 below)
- `app.log` — empty
- `app.err.log` — contains only `^C` (process interrupt)
- `live.err.log` — empty
- `sig-nopref.log`, `sig-pref.log` — Zen extension signature test logs (contain Zen browser profile preference UUIDs, no Aggregator credentials)
- `sig-nopref.err`, `sig-pref.err` — empty

All log files are gitignored (`*.log` in `.gitignore`) but exist on disk.

### FINDING-021 — Full WebSocket pairing token exposed in `live.log`
- **Severity:** HIGH
- **Confidence:** CONFIRMED
- **File:** `live.log`, lines 1-3
- **Description:** The file `live.log` contains the complete WebSocket pairing bearer token in plaintext:
  - Line 1: `CODE_SHOWN ws://127.0.0.1:45123|[REDACTED]`
  - Line 3: `CONNECTION_INFO {"wsUrl":"ws://127.0.0.1:45123","pairingCode":"ws://127.0.0.1:45123|[REDACTED]","connected":true,...}`
  
  The pairing code format is `ws://127.0.0.1:PORT|TOKEN`. This token is a bearer credential that grants access to the local WebSocket bridge. Anyone with read access to `live.log` (or any process running on the local machine) can obtain this token and connect to the bridge, which can then: send prompts to ChatGPT/Qwen/DeepSeek through the user's browser, read AI responses, check session state, open/focus tabs, and trigger synthesis. The token does **not** grant access to credentials, cookies, or passwords (the extension explicitly does not read those), and the bridge is localhost-only (not remotely reachable), but the token's presence in a log file is insecure storage of a bearer credential.
  
  The token was written by `scripts/_live.mjs` which logs `CODE_SHOWN` (pairing code) and `CONNECTION_INFO` (includes full pairing code) — see `scripts/_live.mjs` lines 23, 25.
- **Evidence:** Direct read of `live.log` (lines 1-3 confirm pairing code present). `_live.mjs` line 23 logs `.pairing-code` text; line 25 logs `window.aggregator.getZenConnection()` which returns the full `pairingCode`.
- **Potential impact:** Local attacker with file-system read access can obtain the pairing token and control the browser automation bridge. Can send/read AI conversations through the user's authenticated sessions. Cannot exfiltrate credentials or cookies. Cannot be exploited remotely (localhost-only).
- **Recommended action:** 
  1. Delete `live.log` (and any other logs containing pairing codes).
  2. Modify `_live.mjs` and any other logging code to omit the pairing code/token from log output.
  3. Ensure `console.log` of `getZenConnection()` output does not include `pairingCode`.
  4. Consider rotating the token (delete `zen-bridge-token` file in the app's `userData` directory) after remediation.
  5. Add token redaction to any logging infrastructure.

### FINDING-022 — `_live.mjs` logs pairing code
- **Severity:** MEDIUM
- **Confidence:** CONFIRMED
- **File:** `scripts/_live.mjs`, lines 23, 25
- **Description:** `_live.mjs` explicitly logs the pairing code via `log('CODE_SHOWN', ...)` (truncated to 45 chars) and `log('CONNECTION_INFO', ...)` (full pairing code from `getZenConnection()`). This is the source of the token exposure in `live.log`.
- **Evidence:** `_live.mjs` lines 23-25.
- **Potential impact:** Pairing token written to logs (see FINDING-021).
- **Recommended action:** Remove pairing code from log output in `_live.mjs` and any similar scripts.

### FINDING-023 — console.error may expose error messages containing user data
- **Severity:** LOW
- **Confidence:** MEDIUM
- **File:** `src/main/main.ts`, `src/main/zen/bridge.ts`, `src/main/automation/browser-manager.ts`
- **Description:** Error handlers log `console.error` with error messages that may include AI service error text, page content, or operation details. While these are local only, they could contain user prompt text or AI response fragments if an error occurs during processing.
- **Evidence:** Multiple `console.error` calls throughout main process source (e.g., `browser-manager.ts` line 187 includes error message in returned `ModelResult`).
- **Potential impact:** Local log exposure of partial user prompts or AI responses.
- **Recommended action:** Sanitize error messages before logging; avoid recording user prompt or AI response text.

---

## 12. Build and Release Security

### Build configuration (`package.json` lines 35-65)
- Packager: `electron-builder` `26.18.0`
- Target: NSIS installer, `x64`, `oneClick: false`, `perMachine: false`, `allowToChangeInstallationDirectory: true`
- `asarUnpack`: `node_modules/playwright/**/*` and `node_modules/playwright-core/**/*` (expected for Playwright)
- Files included: `dist-electron/**/*`, `preload/**/*`, `package.json`
- Output directory: `release/`
- No `publish` configuration, no auto-update (`updater`) configuration, no code signing (`win` has no `certificate` or `sign` fields)

### No CI/CD workflows
- No `.github/` directory exists; no GitHub Actions workflows to review.
- No remote build steps, no unpinned actions, no secrets in workflow files.

### FINDING-024 — No code signing configured
- **Severity:** LOW
- **Confidence:** CONFIRMED
- **File:** `package.json` lines 50-64
- **Description:** The `win`/`nsis` build configuration has no certificate signing configuration. The NSIS installer will be unsigned. This is common for local/development projects but means the installer cannot be verified by users via Authenticode signature.
- **Evidence:** `package.json` build config lacks `win.certificate` or signing fields.
- **Potential impact:** Unsigned installer; Windows SmartScreen may warn; users cannot verify authenticity.
- **Recommended action:** Add code signing configuration if distributing to end users.

### FINDING-025 — No auto-update configuration
- **Severity:** INFO
- **Confidence:** CONFIRMED
- **File:** `package.json` build config
- **Description:** No `updater` or `publish` fields in electron-builder config. The application does not auto-update. This avoids supply-chain risks from update servers but means users must manually reinstall for updates.
- **Evidence:** Absence of auto-update config in `package.json`.
- **Potential impact:** None (intentional design choice).
- **Recommended action:** None required.

---

## 13. Confirmed Vulnerabilities

| ID | Severity | Confidence | Summary |
|----|----------|------------|---------|
| FINDING-021 | HIGH | CONFIRMED | Full WebSocket pairing bearer token written to `live.log` in plaintext |
| FINDING-006 | MEDIUM | CONFIRMED | `ELECTRON_RENDERER_URL` can redirect renderer to arbitrary URL (no validation) |
| FINDING-019 | MEDIUM | CONFIRMED | Test script `integration-zen.mjs` executes `powershell.exe` and spawns processes; paths interpolated into shell command |
| FINDING-022 | MEDIUM | CONFIRMED | `_live.mjs` logs pairing code (source of FINDING-021) |

---

## 14. Suspicious but Unconfirmed Findings

| ID | Severity | Confidence | Summary |
|----|----------|------------|---------|
| — | — | — | None identified. No suspicious code or behavior was found that could not be confirmed or ruled out. |

No indicators from the prior incident report (`178.16.54.107`, `NPM_PREFIX_JS`, `npm_config_yes`, `AppDomain.Load`, `FromBase64String`, `GetResponseStream`, `System.Net.WebRequest`) were found in this repository. The prior incident cannot be attributed to this project based on source inspection.

---

## 15. Recommended Remediation

### Priority 1 (High)
1. **Remove pairing token from logs.** Delete `live.log` and any other log files containing pairing codes. Modify `_live.mjs` (and any other logging code) to omit the `pairingCode` field from `getZenConnection()` output and to not log `.pairing-code` text. Rotate the bridge token by deleting the `zen-bridge-token` file in the app's `userData` directory after remediation.
2. **Validate `ELECTRON_RENDERER_URL`.** Restrict `window.loadURL()` to an allowlist of trusted origins (`http://localhost:5173` for dev, `file:` for production), or remove the env-var code path for production builds.

### Priority 2 (Medium)
3. **Sanitize test script shell commands.** In `scripts/integration-zen.mjs`, avoid interpolating variables into `execFileSync('powershell.exe', ...)` commands; use argument arrays instead of template-literal command strings. Restrict test scripts to CI/test contexts.
4. **Sanitize error logging.** Review `console.error` calls in the main process to avoid recording user prompts or AI response text in logs.

### Priority 3 (Low)
5. **Migrate Zen extension to manifest v3.** Replace `manifest_version: 2` / `background.scripts` / `browser_action` with manifest v3 `service_worker` and `action` / `host_permissions`.
6. **Remove `dev-pairing.json` mechanism.** Eliminate the dev-pairing auto-apply path from `background.js` for production builds.
7. **Add code signing.** Configure `electron-builder` code signing (`win.certificate`) if distributing installers to end users.
8. **Clipboard copy safeguards.** Consider user confirmation or explicit-selection-only semantics for `copyText`.

---

## 16. Overall Security Assessment

**FINDINGS REQUIRE REVIEW**

The Multi-AI Aggregator project source code contains **no malicious code, no remote code execution, no credential theft, and no indicators of compromise**. The project is a legitimate local AI aggregation tool with sound security controls in several areas:

- BrowserWindow security (`contextIsolation`, `nodeIntegration: false`, `sandbox`, navigation/window restrictions)
- IPC input validation on all handlers
- WebSocket bridge bound to loopback only, with origin restrictions and token authentication
- Constant-time token comparison (`timingSafeEqual`)
- 256-bit pairing token with `0o600` file permissions
- Dependencies from official npm registry with integrity hashes
- No install lifecycle hooks
- Extension permissions scoped to expected domains only

**However, remediation is needed for:**

1. **Insecure logging of the pairing bearer token** in `live.log` (HIGH) — the most significant finding. A bearer token granting control over the local browser-automation bridge is written to a log file in plaintext.
2. **Renderer URL redirect via `ELECTRON_RENDERER_URL`** (MEDIUM) — unvalidated env-var-controlled URL load.
3. **PowerShell/process execution in a test script** (MEDIUM) — test-only, but uses unsanitized variable interpolation into shell commands.

This assessment concerns the **project source code only**. It does **not** establish that the host Windows operating system is clean, nor does it assess the user's Zen Browser profile or any runtime state outside the inspected repository. No project code was executed during this audit.

---
*End of report*
