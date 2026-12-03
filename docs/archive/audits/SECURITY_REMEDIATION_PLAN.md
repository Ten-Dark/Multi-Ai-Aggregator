# SECURITY_REMEDIATION_PLAN.md

# Security Remediation Plan — Multi-AI Aggregator

**Project:** Multi-AI Aggregator  
**Project directory:** `C:\Users\Sondr\Projects\Multi-AI Aggregator`  
**Baseline commit:** `e81aec8c627ce04cfb932eada8db9595e22b6e74`  
**Source report:** `STATIC_SECURITY_AUDIT.md` (12 confirmed findings: FINDING-001…FINDING-012, including FINDING-012 added during independent review)  
**Mode:** PLANNING ONLY — READ-ONLY. No source code modified, no project code executed, no dependencies installed, no scripts run, no secrets rotated, no Windows settings changed.  
**Status:** REVISED AFTER INDEPENDENT REVIEW — READY FOR INDEPENDENT REVIEW AND APPROVAL  
**Report date:** 2026-11-16

---

## 1. Executive Summary

This document is a technically grounded remediation plan for all 12 confirmed security findings identified in the static security audit of the Multi-AI Aggregator project. The plan is strictly read-only at this stage: it describes what should be changed, why, and how to verify, but implements nothing.

**Key conclusion:** The project contains no malicious code and no remote code execution vectors. Existing security controls (contextIsolation, nodeIntegration: false, sandbox, WebSocket origin validation, timingSafeEqual, token file mode 0o600, IPC input validation) are enforced in source code and must be preserved. The remediation focuses on eliminating bearer-token leaks in logs (FINDING-001/004/012), validating renderer URL loading (FINDING-002), removing unsafe PowerShell command-string construction in test scripts (FINDING-003), and addressing Windows ACL limitations for token storage.

The plan is organized into implementation packages P0 (critical secrets), P1 (significant security issues), P2 (remaining findings and hardening), with explicit dependencies and acceptance criteria.

---

## 2. Findings Reassessment

Each finding below is re-assessed with exact file paths, code locations, exploitation prerequisites, impact, compensating controls, and dependency analysis.

### FINDING-001 — Bearer token exposed in `live.log`

| Attribute | Value |
|-----------|-------|
| **Exact file path** | `C:\Users\Sondr\Projects\Multi-AI Aggregator\live.log` (lines 1–3) |
| **Code location** | `scripts/_live.mjs` lines 23 and 25 |
| **Mechanism** | `_live.mjs` calls `log('CODE_SHOWN', ...)` reading `.pairing-code` UI text (truncated to 45 chars) and `log('CONNECTION_INFO', await page.evaluate(() => window.aggregator.getZenConnection()))` which serializes the full `ZenConnectionInfo` object including untruncated `pairingCode: "ws://127.0.0.1:PORT|TOKEN"`. The `log()` helper writes to `console.log`, captured into `live.log`. |
| **Exploitation prerequisites** | Local file-system read access to `live.log`; the WebSocket bridge must be running with an active pairing token. The token is a bearer credential: possession allows authentication to `ws://127.0.0.1:PORT` and control of browser automation (send prompts, read AI responses, check sessions, open/focus tabs, trigger synthesis). |
| **Potential impact** | Local actor can obtain the pairing token and control the bridge. Cannot exfiltrate cookies/passwords (extension does not access them). Cannot be exploited remotely (bridge binds to `127.0.0.1` only — `src/main/zen/bridge.ts:178`). |
| **Compensating controls** | Bridge binds to loopback only; token comparison uses `timingSafeEqual` (`bridge.ts:80–85`); token file stored with mode `0o600` (`bridge.ts:124–125`). These do not mitigate log-file exposure. |
| **Independent vulnerability or consequence?** | Consequence of FINDING-004 — `_live.mjs` is the source; `live.log` is the artifact. Treated as one causal chain but tracked separately because the log file already exists on disk. |
| **Severity** | HIGH (confirmed) |

### FINDING-004 — `_live.mjs` logs pairing code (source of FINDING-001)

| Attribute | Value |
|-----------|-------|
| **Exact file path** | `C:\Users\Sondr\Projects\Multi-AI Aggregator\scripts/_live.mjs` |
| **Code location** | Lines 23 (`CODE_SHOWN`) and 25 (`CONNECTION_INFO`); `log()` helper at line 5 |
| **Mechanism** | Line 23: `log('CODE_SHOWN', (await page.locator('.pairing-code').innerText()).trim().slice(0, 45))` — logs pairing code text from DOM. Line 25: `log('CONNECTION_INFO', await page.evaluate(() => window.aggregator.getZenConnection()))` — logs complete `getZenConnection()` result including full `pairingCode` and `wsUrl`. |
| **Exploitation prerequisites** | `_live.mjs` must be executed; `live.log` must be readable by a local actor. |
| **Potential impact** | Same as FINDING-001 — bearer token material written to diagnostic log. |
| **Compensating controls** | None specific to this log call; bridge-level controls (loopback bind, origin validation) do not apply to log-file leakage. |
| **Independent vulnerability or consequence?** | Root cause of FINDING-001. |
| **Severity** | MEDIUM (confirmed) |

### FINDING-012 — Bearer token exposed in `scripts/integration-zen.mjs` (separate exposure surface)

| Attribute | Value |
|-----------|-------|
| **Exact file path** | `C:\Users\Sondr\Projects\Multi-AI Aggregator\scripts/integration-zen.mjs` |
| **Code location** | Lines 30, 38, and 75 |
| **Mechanism** | **Line 30:** `console.log('PAIRING_CODE', pairingCode)` — outputs the full bearer token `ws://127.0.0.1:PORT|TOKEN` to stdout. **Line 38:** `fs.writeFileSync(path.join(stage, 'dev-pairing.json'), JSON.stringify({ code: pairingCode }))` — writes the full pairing bearer token to a JSON file on disk under the `stage` directory. **Line 75:** `console.log('CONNECTION', JSON.stringify(connection))` where `connection` is the full result of `window.aggregator.getZenConnection()`, which includes `pairingCode` and `wsUrl` — outputs the full bearer token to stdout. |
| **Exploitation prerequisites** | `integration-zen.mjs` must be executed; stdout or disk files under `stage/` must be readable by a local actor. The `dev-pairing.json` file may persist after test execution if not cleaned up. |
| **Potential impact** | Local actor can obtain the full pairing bearer token from stdout capture or from `dev-pairing.json` on disk. Same capabilities as FINDING-001: authenticate to `ws://127.0.0.1:PORT` and control browser automation. Cannot be exploited remotely (bridge binds to `127.0.0.1` only). |
| **Compensating controls** | Bridge binds to loopback only; token comparison uses `timingSafeEqual` (`bridge.ts:80–85`). These do not mitigate stdout or disk-file exposure. |
| **Independent vulnerability or consequence?** | Independent exposure surface — separate from `_live.mjs`/`live.log` (FINDING-001/004). Same class of vulnerability (bearer token in diagnostic output/disk) but different script, different channels (stdout + `dev-pairing.json`), different execution context. |
| **Severity** | HIGH (confirmed) |

### FINDING-002 — Unvalidated `ELECTRON_RENDERER_URL`

| Attribute | Value |
|-----------|-------|
| **Exact file path** | `C:\Users\Sondr\Projects\Multi-AI Aggregator\src\main\window.ts` |
| **Code location** | Lines 38–40 inside `createWindow()` |
| **Mechanism** | `const devServerUrl = process.env.ELECTRON_RENDERER_URL; if (devServerUrl) { void window.loadURL(devServerUrl) }` — no URL allowlist, scheme restriction, or origin check. The `dev` script in `package.json` sets it to `http://localhost:5173`, but the code does not enforce this value. |
| **Exploitation prerequisites** | Ability to influence `ELECTRON_RENDERER_URL` before renderer loads (compromised build process, malicious wrapper script, user-controlled shell environment). Renderer must (re)load after the variable is set. |
| **Potential impact** | Renderer redirect to attacker-controlled page. The preload (`preload/preload.cjs`) exposes the `aggregator` IPC API (`sendAll`, `sendOne`, `synthesize`, `launchBrowser`, `copyText`, `getZenConnection`). A malicious renderer could invoke these IPC channels. |
| **Compensating controls** | `contextIsolation: true` (`window.ts:20`), `nodeIntegration: false` (`window.ts:21`), `sandbox: true` (`window.ts:22`), `setWindowOpenHandler(deny)` (`window.ts:33`), `will-navigate` prevention (`window.ts:34–36`). These limit but do not eliminate IPC abuse from a compromised renderer. |
| **Independent vulnerability or consequence?** | Independent. Not caused by another finding. |
| **Severity** | MEDIUM (confirmed) |

### FINDING-003 — PowerShell command string interpolation in test script

| Attribute | Value |
|-----------|-------|
| **Exact file path** | `C:\Users\Sondr\Projects\Multi-AI Aggregator\scripts/integration-zen.mjs` |
| **Code location** | Lines 32–36 |
| **Mechanism** | `execFileSync('powershell.exe', ['-NoProfile', '-Command', \`Compress-Archive -Path '${stage}\\\\\\\\*' -DestinationPath '${xpiZip}' -Force; Copy-Item ...\`])` — template literal interpolates `${stage}`, `${xpiZip}`, `${xpi}` directly into a PowerShell `-Command` string. PowerShell parses and interprets this string; single quotes, semicolons, `$`, `@`, backticks can break out of the quoted context. |
| **Exploitation prerequisites** | Control over `stage`, `xpiZip`, or `xpi` variables (currently hardcoded paths derived from `root`). The script must be executed. |
| **Potential impact** | Arbitrary PowerShell command execution if path variables become attacker-controlled or if the script is generalized. |
| **Compensating controls** | `execFileSync` uses `shell: false` by default (no shell interpretation of the array itself), but the `-Command` string is still interpreted by PowerShell. Current values are hardcoded, reducing immediate exploitability. |
| **Independent vulnerability or consequence?** | Independent (test-only code, not production). |
| **Severity** | MEDIUM (confirmed as code pattern; lower immediate risk because values are hardcoded) |

### FINDING-005 — `zen.exe` spawn and `taskkill` in test script

| Attribute | Value |
|-----------|-------|
| **Exact file path** | `C:\Users\Sondr\Projects\Multi-AI Aggregator\scripts/integration-zen.mjs` |
| **Code location** | Lines 62–66 (`spawn('D:\\\\programs\\\\browsers\\\\zen.exe', ...)`) and line 107 (`execFileSync('taskkill', ['/PID', String(zen.pid), '/T', '/F'], ...)`) |
| **Mechanism** | Test script spawns `zen.exe` via `child_process.spawn` with a hardcoded path, then terminates it with `taskkill /PID /T /F`. `zen.pid` is a number returned by `spawn()`, not user-controlled. |
| **Exploitation prerequisites** | Script must be executed; `zen.exe` path must exist or be controllable. |
| **Potential impact** | Unintended process execution; termination of processes via `taskkill`. |
| **Compensating controls** | None specific. Path is hardcoded and environment-specific (`D:\\programs\\browsers\\zen.exe`). |
| **Independent vulnerability or consequence?** | Not a production application vulnerability — it is a test-infrastructure security issue. The production Electron application contains no `child_process`, `exec`, `execSync`, `spawn`, or `fork` calls. |
| **Severity** | MEDIUM (confirmed as test-infrastructure issue; not a runtime application vulnerability) |

### FINDING-006 — Deprecated `manifest_version: 2` in Zen extension

| Attribute | Value |
|-----------|-------|
| **Exact file path** | `C:\Users\Sondr\Projects\Multi-AI Aggregator\zen-extension/manifest.json` |
| **Code location** | Line 2 (`"manifest_version": 2`); lines 24–27 (`background.scripts`, `browser_action`) |
| **Mechanism** | Extension declares manifest v2 constructs. Zen Browser (Firefox 128+) supports manifest v3. Manifest v2 has weaker CSP enforcement for background scripts and lacks `host_permissions` array. |
| **Exploitation prerequisites** | None directly (configuration gap). |
| **Potential impact** | Future incompatibility with Zen Browser; weaker security model than manifest v3. Not directly exploitable. |
| **Compensating controls** | Permissions are appropriately scoped (`storage`, `tabs`, `http://127.0.0.1/*`, three AI domains only — `manifest.json:16–23`); no `<all_urls>`; no remote script loading. |
| **Independent vulnerability or consequence?** | Independent (configuration). |
| **Severity** | LOW (confirmed) |

### FINDING-007 — `dev-pairing.json` auto-apply mechanism

| Attribute | Value |
|-----------|-------|
| **Exact file path** | `C:\Users\Sondr\Projects\Multi-AI Aggregator\zen-extension/background.js` |
| **Code location** | Lines 105–117 (`maybeApplyDevPairing()`) |
| **Mechanism** | `maybeApplyDevPairing()` reads `dev-pairing.json` from extension URL (`browser.runtime.getURL('dev-pairing.json')`) and applies its `code` as pairing code when no pairing exists. Wrapped in try/catch; inert in production because the file is absent. |
| **Exploitation prerequisites** | Write access to extension directory to plant malicious `dev-pairing.json`; extension must start with no existing pairing. |
| **Potential impact** | Local pairing code override; attacker could force connection to attacker-controlled bridge (if attacker also controls bridge at specified `ws://127.0.0.1:PORT`). |
| **Compensating controls** | `parsePairing` validates `ws:` protocol and `127.0.0.1`/`localhost` hostname (`background.js:parsePairing`); bridge requires token authentication and origin validation. |
| **Independent vulnerability or consequence?** | Independent (dev-only code path present in source). |
| **Severity** | LOW (confirmed) |

### FINDING-008 — `copyText` writes up to 2 MB to clipboard via IPC

| Attribute | Value |
|-----------|-------|
| **Exact file path** | `C:\Users\Sondr\Projects\Multi-AI Aggregator\src/main/ipc.ts` |
| **Code location** | Lines 77–80 (`aggregator:copyText` handler) |
| **Mechanism** | `clipboard.writeText(text.slice(0, MAX_COPY_CHARS))` with `MAX_COPY_CHARS = 2_000_000`. User-initiated via UI copy buttons, but exposed as IPC method. |
| **Exploitation prerequisites** | Renderer compromise (e.g., via FINDING-002) enabling malicious IPC invocation; or social engineering convincing user to paste attacker-controlled clipboard content. |
| **Potential impact** | Clipboard manipulation; arbitrary text (up to 2 MB) written to clipboard; potential social engineering via pasted content. |
| **Compensating controls** | Input validated as string (`ipc.ts:77–78`); user-initiated in normal UI flow. |
| **Independent vulnerability or consequence?** | Independent, but exploitability increases if FINDING-002 is unremediated. |
| **Severity** | LOW (confirmed) |

### FINDING-009 — `console.error` may log user data

| Attribute | Value |
|-----------|-------|
| **Exact file path** | `src/main/main.ts`, `src/main/zen/bridge.ts`, `src/main/automation/browser-manager.ts` |
| **Code location** | Multiple `console.error` calls throughout main process |
| **Mechanism** | Error handlers log `console.error` with error messages that may include AI service response text, page content snippets, or operation details. These are written to Electron stderr/logs locally. |
| **Exploitation prerequisites** | Local access to Electron process logs/stderr; an error must occur during processing of user data. |
| **Potential impact** | Local log exposure of partial user prompts or AI response fragments. |
| **Compensating controls** | Logs are local only; no network exfiltration in source code. |
| **Independent vulnerability or consequence?** | Independent (logging hygiene issue). |
| **Severity** | LOW (confirmed as risk, medium confidence on actual user-data exposure) |

### FINDING-010 — `AGGREGATOR_ZEN_PORT` environment variable overrides bridge port

| Attribute | Value |
|-----------|-------|
| **Exact file path** | `C:\Users\Sondr\Projects\Multi-AI Aggregator\src/main/zen/bridge.ts` |
| **Code location** | Lines 139 and 158 (`process.env.AGGREGATOR_ZEN_PORT`) |
| **Mechanism** | `start()` and `getZenConnection()` read `AGGREGATOR_ZEN_PORT` to override default port 45123. No validation of the value. |
| **Exploitation prerequisites** | Ability to set `AGGREGATOR_ZEN_PORT` before application start. |
| **Potential impact** | Port confusion; user may connect to unexpected bridge instance; pairing code references non-standard port. Bridge remains loopback-only and token-authenticated. |
| **Compensating controls** | Loopback bind (`bridge.ts:178`); token authentication; origin validation. |
| **Independent vulnerability or consequence?** | Independent (configuration issue). |
| **Severity** | LOW (confirmed) |

### FINDING-011 — No code signing for NSIS installer

| Attribute | Value |
|-----------|-------|
| **Exact file path** | `C:\Users\Sondr\Projects\Multi-AI Aggregator\package.json` |
| **Code location** | Build config lines 50–64 (`build.win`, `build.nsis`) |
| **Mechanism** | `electron-builder` targets NSIS installer x64 with no `win.certificate` or signing fields. Installer will be unsigned. |
| **Exploitation prerequisites** | None directly (relevant if distributing to end users). |
| **Potential impact** | Windows SmartScreen warnings; users cannot verify installer authenticity via Authenticode. |
| **Compensating controls** | None specific. |
| **Independent vulnerability or consequence?** | Independent (distribution configuration). |
| **Severity** | LOW (confirmed) |

---

## 3. Root Causes

| Finding | Root Cause | Location |
|---------|-----------|----------|
| FINDING-001 / 004 | Diagnostic test script logs full bearer credential (`pairingCode`) to console/log without redaction | `scripts/_live.mjs:23,25` |
| FINDING-012 | Test script logs full bearer credential to stdout (`PAIRING_CODE`, `CONNECTION`) and writes it to disk (`dev-pairing.json`) without redaction | `scripts/integration-zen.mjs:30,38,75` |
| FINDING-002 | Environment variable consumed by `loadURL()` with no URL allowlist or scheme restriction | `src/main/window.ts:38–40` |
| FINDING-003 | Template-literal interpolation into `powershell.exe -Command` string | `scripts/integration-zen.mjs:32–36` |
| FINDING-005 | Test script spawns external browser and kills processes; no path validation | `scripts/integration-zen.mjs:62–66,107` |
| FINDING-006 | Extension manifest uses deprecated v2 constructs instead of v3 | `zen-extension/manifest.json:2,24–27` |
| FINDING-007 | Dev-only pairing auto-apply path left in background script | `zen-extension/background.js:105–117` |
| FINDING-008 | Clipboard write IPC exposed with large size limit and no user confirmation | `src/main/ipc.ts:77–80` |
| FINDING-009 | Error logging includes raw error messages that may contain user data | Multiple files (see above) |
| FINDING-010 | Environment variable controls bridge port with no validation | `src/main/zen/bridge.ts:139,158` |
| FINDING-011 | Installer build configuration lacks code signing | `package.json:50–64` |

---

## 4. Remediation Matrix

| Finding | Fix | Files to change | Side effects | Architecture compatibility | Post-fix tests (review-only) | Acceptance criteria |
|---------|-----|-----------------|--------------|---------------------------|------------------------------|---------------------|
| FINDING-001 | Delete `live.log`; ensure no other logs contain `ws://127.0.0.1:` pattern | `live.log` (delete); verify no other `.log` files contain token | Loss of diagnostic history in that file | No code change; compatible | Grep all `*.log` for `ws://127.0.0.1:\d+\|` — empty | No log file contains pairing token pattern |
| FINDING-004 | Replace sensitive log calls with non-sensitive diagnostics | `scripts/_live.mjs:23,25` | Reduced diagnostic visibility for connection debugging | Compatible; `_live.mjs` is test-only | Grep `_live.mjs` for `pairingCode`, `.pairing-code`, `getZenConnection` in log calls — empty | `_live.mjs` logs only `connected` boolean and `extensionVersion` |
| FINDING-012 | Redact stdout output; do not write bearer token to `dev-pairing.json`; clean up any temporary secret files | `scripts/integration-zen.mjs:30,38,75` | Reduced diagnostic visibility for integration debugging | Compatible; test-only script | Grep `integration-zen.mjs` for `PAIRING_CODE`, `CONNECTION`, `dev-pairing.json` in `console.log`/`fs.writeFileSync` — empty | Bearer token not in stdout/stderr; `dev-pairing.json` does not contain secrets; temporary secret files removed after use |
| FINDING-002 | Validate `ELECTRON_RENDERER_URL` against allowlist; ignore in production | `src/main/window.ts:38–40` | Developers cannot use arbitrary dev URLs; intentional | Compatible; preserves `webPreferences` settings | Code review: allowlist includes `http://localhost:5173`, `http://127.0.0.1:5173`; external URLs rejected | Arbitrary URLs rejected with error log; packaged renderer loaded in production |
| FINDING-003 | Replace inline PowerShell `-Command` string with parameterized `.ps1` script using `param()` binding; pass arguments as data, not interpolated into command string | `scripts/integration-zen.mjs:32–36` plus new `.ps1` script file | ZIP creation behavior may differ slightly; verify XPI installs in Zen | Compatible; test-only script | Grep `integration-zen.mjs` for `${...}` inside `-Command` strings — empty; verify `.ps1` uses `param()` binding and validates input values; all `child_process` calls use argument arrays | No template-literal command strings passed to `powershell.exe -Command`; `.ps1` script uses parameter binding, not internal string interpolation |
| FINDING-005 | Restrict script to CI/test contexts; validate executable paths before spawn | `scripts/integration-zen.mjs:62–66,107` | None functional; path validation added | Compatible | Path variables verified under expected root before use; `zen.exe` existence checked before spawn | All process calls use argument arrays; paths validated |
| FINDING-006 | Migrate extension to manifest v3 (`service_worker`, `host_permissions`, `action`) | `zen-extension/manifest.json`; possibly `background.js` → service worker | Requires Zen Browser v3 compatibility testing; manifest v2 features removed | Compatible with Zen 128+; must verify extension loads | Manifest v3 syntax valid; permissions scoped; no `<all_urls>` | Extension manifest passes validation; no manifest v2 constructs |
| FINDING-007 | Remove `dev-pairing.json` auto-apply from production builds | `zen-extension/background.js:105–117` | Dev pairing convenience lost; acceptable | Compatible | Grep `background.js` for `dev-pairing.json` — absent or guarded behind dev flag | No auto-apply of `dev-pairing.json` in production |
| FINDING-008 | Add user confirmation or reduce `MAX_COPY_CHARS`; limit to explicit selection | `src/main/ipc.ts:77–80` | Minor UX change for copy feature | Compatible; IPC validation preserved | `MAX_COPY_CHARS` reduced or confirmation added; clipboard write only on explicit user action | Clipboard write bounded and user-initiated |
| FINDING-009 | Sanitize error messages before `console.error`; avoid user prompt/AI text | `src/main/main.ts`, `src/main/zen/bridge.ts`, `src/main/automation/browser-manager.ts` | Less diagnostic detail in errors | Compatible | Grep `console.error` for user data patterns; error messages generic | No `console.error` logs user prompt or AI response text |
| FINDING-010 | Document or remove `AGGREGATOR_ZEN_PORT` env-var override in production | `src/main/zen/bridge.ts:139,158` | Port becomes fixed; simpler deployment | Compatible | `AGGREGATOR_ZEN_PORT` ignored in production or validated | Port override removed or strictly validated |
| FINDING-011 | Add `win.certificate` to `electron-builder` config | `package.json:50–64` | Requires code-signing certificate; build pipeline update | Compatible | `package.json` build config includes signing fields | Installer build configured with code signing (if distributing) |

---

## 5. Implementation Packages

### P0 — Critical secrets and potential compromise

| Order | Finding | ID | Severity | Rationale | Dependency |
|-------|---------|----|----------|-----------|------------|
| P0-1 | Remove pairing token from disk (`live.log`) | FINDING-001 | HIGH | Active bearer-token exposure on disk; highest immediate risk | None |
| P0-2 | Remove sensitive logging from `_live.mjs` | FINDING-004 | MEDIUM | Source of the token leak; must be fixed before any future logging | None |
| P0-3 | Remove bearer token from stdout and disk in `integration-zen.mjs` | FINDING-012 | HIGH | Independent exposure surface: token logged to stdout and written to `dev-pairing.json` on disk | None |

**P0 notes:** These three findings form related but separate exposure surfaces: `_live.mjs`/`live.log` (FINDING-001/004) and `integration-zen.mjs` stdout/`dev-pairing.json` (FINDING-012). All involve writing bearer-token material to diagnostic output or disk without redaction. Fixing all three prevents recurrence across test scripts. Token rotation (`zen-bridge-token` file deletion) is recommended after remediation but is outside this read-only plan — it must be performed by a developer once the environment is declared trustworthy.

### P1 — Significant security issues

| Order | Finding | ID | Severity | Rationale | Dependency |
|-------|---------|----|----------|-----------|------------|
| P1-1 | Validate `ELECTRON_RENDERER_URL` | FINDING-002 | MEDIUM | Defense-in-depth for renderer; prevents arbitrary URL loading and IPC abuse | None |
| P1-2 | Sanitize PowerShell command construction | FINDING-003 | MEDIUM | Test script injection pattern; must be fixed before reuse | None |
| P1-3 | Restrict `zen.exe` spawn and `taskkill` | FINDING-005 | MEDIUM | Test-infrastructure process execution; lower runtime exposure | None |

**P1 notes:** FINDING-002 is the only production-code path that could allow a compromised renderer to abuse the exposed IPC API. FINDING-003 and FINDING-005 are test-only but contain unsafe shell patterns that could become exploitable if scripts are generalized.

### P2 — Remaining findings and hardening

| Order | Finding | ID | Severity | Rationale | Dependency |
|-------|---------|----|----------|-----------|------------|
| P2-1 | Sanitize error logging | FINDING-009 | LOW | Prevents user data in logs | None |
| P2-2 | Remove `dev-pairing.json` mechanism | FINDING-007 | LOW | Eliminates dev-only pairing override | None |
| P2-3 | Clipboard copy safeguards | FINDING-008 | LOW | Reduces clipboard abuse risk | P1-1 (renderer compromise makes FINDING-008 more exploitable) |
| P2-4 | Remove/validate `AGGREGATOR_ZEN_PORT` override | FINDING-010 | LOW | Eliminates port confusion risk | None |
| P2-5 | Migrate extension to manifest v3 | FINDING-006 | LOW | Future compatibility and stronger CSP | None |
| P2-6 | Add code signing | FINDING-011 | LOW | Installer authenticity for end-user distribution | None |

**P2 notes:** FINDING-008 (clipboard) has a dependency on FINDING-002: if the renderer can be redirected to a malicious page, the clipboard IPC becomes more dangerous. Fixing FINDING-002 first reduces the practical risk of FINDING-008.

---

## 6. Dependencies

| Dependent fix | Depends on | Reason |
|--------------|------------|--------|
| FINDING-008 (clipboard safeguards) | FINDING-002 (renderer URL validation) | A compromised renderer is the primary exploitation path for clipboard IPC abuse |
| FINDING-001 (log cleanup) | FINDING-004 (logging fix) | Fixing the source prevents recurrence; cleaning the artifact without fixing the source is temporary |
| FINDING-012 (token removal from integration-zen.mjs) | None | Independent exposure surface; parallel to FINDING-001/004 |
| P2-6 (code signing) | None | Independent distribution configuration |

No remediation requires weakening or disabling any existing security control (contextIsolation, sandbox, nodeIntegration: false, IPC validation, WebSocket origin validation, timingSafeEqual, token file permissions).

---

## 7. Testing Strategy

All testing described here is **code-review and static analysis only**. No project code, scripts, npm commands, or binaries shall be executed per the READ-ONLY constraint.

| Test ID | Finding | Method | Expected result |
|---------|---------|--------|-----------------|
| T-001-1 | FINDING-001 | Grep all `*.log` files in project root for `ws://127.0.0.1:\d+\|` | No matches |
| T-001-2 | FINDING-001 | Verify `live.log` deleted or confirmed free of pairing patterns | File absent or clean |
| T-004-1 | FINDING-004 | Grep `scripts/_live.mjs` for `pairingCode`, `.pairing-code`, `getZenConnection` inside `log(` calls | No matches |
| T-004-2 | FINDING-004 | Verify `_live.mjs` logs only `connected` boolean and `extensionVersion` from connection info | Code review confirms non-sensitive fields only |
| T-012-1 | FINDING-012 | Grep `scripts/integration-zen.mjs` for `PAIRING_CODE` in `console.log` calls | No matches |
| T-012-2 | FINDING-012 | Grep `scripts/integration-zen.mjs` for `CONNECTION` in `console.log` calls where full `getZenConnection()` result is logged | No matches |
| T-012-3 | FINDING-012 | Grep `scripts/integration-zen.mjs` for `dev-pairing.json` in `fs.writeFileSync` calls | No matches |
| T-012-4 | FINDING-012 | Verify any temporary secret file storage (if retained) defines lifetime, access scope, and deletion | Documented policy present |
| T-012-5 | FINDING-012 | Verify WebSocket authentication controls (`timingSafeEqual`, origin validation) unchanged | All controls preserved |
| T-002-1 | FINDING-002 | Code review of `src/main/window.ts` lines 38–43 | Allowlist present; external URLs rejected; production ignores env var |
| T-002-2 | FINDING-002 | Verify `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` unchanged | All three settings present in `webPreferences` |
| T-003-1 | FINDING-003 | Grep `scripts/integration-zen.mjs` for template-literal `${...}` inside `-Command` strings | No matches |
| T-003-2 | FINDING-003 | Verify all `execFileSync`/`spawn` calls use argument arrays (no shell string construction) | All calls use arrays |
| T-003-3 | FINDING-003 | Verify replacement `.ps1` script uses `param()` binding and validates input values; no internal string interpolation of parameters into command strings | Code review confirms parameter binding |
| T-003-4 | FINDING-003 | Path validation: `stage`, `xpiZip`, `xpi` verified under expected root before use | Validation present in code |
| T-005-1 | FINDING-005 | Verify `zen.exe` existence checked before `spawn` | Validation present |
| T-005-2 | FINDING-005 | Verify `taskkill` PID comes from `spawn()` return value (number, not user-controlled) | Confirmed |
| T-006-1 | FINDING-006 | Manifest v3 syntax review; no `manifest_version: 2` | Manifest v3 constructs present |
| T-007-1 | FINDING-007 | Grep `zen-extension/background.js` for `dev-pairing.json` | Absent or guarded behind dev flag |
| T-008-1 | FINDING-008 | Verify `MAX_COPY_CHARS` reduced or user confirmation added | Code review confirms bound |
| T-009-1 | FINDING-009 | Grep `console.error` calls for user-prompt or AI-response text patterns | No sensitive data logged |
| T-010-1 | FINDING-010 | Verify `AGGREGATOR_ZEN_PORT` ignored in production or strictly validated | Code review confirms |
| T-011-1 | FINDING-011 | Verify `package.json` build config includes `win.certificate` (if distributing) | Signing fields present |

---

## 8. Acceptance Criteria

A finding is considered closed only when:

1. **No source code was modified during this planning phase** (the plan itself is the deliverable).
2. An independent reviewer confirms the proposed changes match the remediation matrix.
3. All static code-review tests in Section 7 pass.
4. No existing security control is weakened:
   - `contextIsolation: true` preserved (`src/main/window.ts:20`)
   - `nodeIntegration: false` preserved (`src/main/window.ts:21`)
   - `sandbox: true` preserved (`src/main/window.ts:22`)
   - IPC input validation preserved (`src/main/ipc.ts:8–75`)
   - WebSocket origin validation preserved (`src/main/zen/bridge.ts:269–274`)
   - `timingSafeEqual` token comparison preserved (`src/main/zen/bridge.ts:80–85`)
   - Token file mode `0o600` preserved (`src/main/zen/bridge.ts:124–125`)
5. Pairing token is not present in any log file on disk.
6. `_live.mjs` does not log `pairingCode`, `wsUrl`, or `.pairing-code` text.
7. `integration-zen.mjs` does not log `PAIRING_CODE`, full `CONNECTION` object containing `pairingCode`, or write `dev-pairing.json` with secrets.
8. Any temporary secret file storage (if retained) defines lifetime, access scope, and deletion.
9. Tests for secret exposure use sentinel values, not active production secrets.
10. `ELECTRON_RENDERER_URL` is validated against an allowlist or ignored in production.
11. WebSocket authentication controls remain fully intact: loopback bind, origin validation, `timingSafeEqual`, token file permissions.

---

## 9. Residual Risks

After implementation of all packages:

| Residual risk | Description | Mitigation status |
|---------------|-------------|-------------------|
| Local log exposure of error messages | `console.error` may still log non-sensitive error details; complete elimination requires per-call review | Partially mitigated by FINDING-009 fix |
| Test script execution outside CI | `scripts/integration-zen.mjs` remains executable if manually run | Mitigated by path validation and argument arrays (FINDING-003, FINDING-005); file-system permissions are primary control |
| Extension manifest v3 migration not tested | Manifest v3 syntax may be valid but runtime behavior in Zen Browser unverified | Requires post-implementation testing outside this plan |
| Unsigned installer | If code signing not added, SmartScreen warnings persist | Mitigated only if FINDING-011 implemented with certificate |
| Clipboard copy | `copyText` remains a user-initiated IPC; social engineering risk remains | Mitigated by FINDING-008 (reduced limit / confirmation) |
| Windows ACL on token file | `mode: 0o600` in `src/main/zen/bridge.ts:124–125` does not enforce equivalent Windows ACLs. On Windows, the Unix permission mode is not translated to DACL/ACL restrictions. Other local users or processes may be able to read `zen-bridge-token` if the file inherits broader parent-directory permissions. | **Not addressable by source code change alone.** Requires explicit Windows ACL configuration (e.g., `icacls` to restrict to owner/administrators only) or acceptance of platform limitation. Actual file permissions should be verified after deployment. |
| Pairing code in renderer DOM | `App.tsx` displays `pairingCode` in plaintext `<code>` element; renderer compromise exposes token | PARTIAL — FINDING-002 reduces exploitation path; token must remain user-copyable by design |
| Test scripts in production builds | Test scripts remain on disk and executable | NOT addressable by source code change alone — requires build pipeline exclusion or file permissions |

---

## 10. Final Recommendations

1. **Approve P0 first.** FINDING-001/004/012 involve active bearer-token exposure on disk and stdout. Remediate `_live.mjs` logging, remove/verify `live.log`, and redact `integration-zen.mjs` stdout/disk writes before any other changes.
2. **Approve P1 second.** FINDING-002 is the only production-code path enabling renderer compromise; FINDING-003/005 eliminate unsafe patterns in test infrastructure.
3. **Do not rotate the `zen-bridge-token` during this planning phase.** Token rotation (deleting `userData/zen-bridge-token`) is a state-changing operation outside the READ-ONLY constraint. It should be performed by a developer after P0 is implemented and the environment is declared trustworthy.
4. **Preserve all existing security controls.** None of the proposed fixes require disabling contextIsolation, sandbox, nodeIntegration, IPC validation, WebSocket origin checks, timingSafeEqual, or token file permissions.
5. **Treat FINDING-005 as a test-infrastructure issue, not a production vulnerability.** The production application contains no `child_process` calls.
6. **Obtain independent review** of this plan before any implementation. A second security reviewer should confirm the remediation matrix and acceptance criteria.

---

## 11. Independent Review Corrections

This section documents the corrections made to `SECURITY_REMEDIATION_PLAN.md` based on the independent review (Agent 3, `SECURITY_REMEDIATION_REVIEW.md`, verdict: APPROVED WITH CONDITIONS).

| Agent 3 comment | Section in plan | Correction made |
|-----------------|-----------------|-----------------|
| **Missing remediation for `integration-zen.mjs` token exposure** (`console.log('PAIRING_CODE', ...)` line 30, `fs.writeFileSync(...dev-pairing.json...)` line 38, `console.log('CONNECTION', ...)` line 75) | Section 2, Section 3, Section 4, Section 5 (P0), Section 7, Section 8 | Added **FINDING-012** as a separate, independent exposure surface. It is NOT merged with FINDING-001/004. Added to P0 (P0-3) due to HIGH severity. Added test criteria T-012-1 through T-012-5. Added acceptance criteria items 7, 8, 9, 11. |
| **Windows ACL limitation for token file** (`mode: 0o600` does not enforce equivalent Windows ACLs) | Section 9 (Residual Risks) | Added explicit row documenting that `mode: 0o600` in `bridge.ts:124–125` does not translate to Windows DACL/ACL restrictions; other local users may read `zen-bridge-token`. Marked as **not addressable by source code change alone** — requires explicit Windows ACL configuration (`icacls`) or acceptance of platform limitation. Actual file permissions should be verified post-deployment. |
| **FINDING-003 fix clarification** — must use `param()` binding in `.ps1`, not simple quote replacement | Section 4 (Remediation Matrix, FINDING-003 row) | Clarified that the fix requires: (1) extracting PowerShell logic to a separate `.ps1` script, (2) using `param()` binding for input parameters, (3) passing arguments as data via argument arrays (not interpolated into command strings), (4) validating allowed values of input parameters. Explicitly states that simple quote escaping is NOT sufficient. Added test criterion T-003-3. |
| **Acceptance criteria for `integration-zen.mjs`** | Section 8 (Acceptance Criteria) | Added items 7 (no bearer token in stdout/stderr), 8 (no secrets in `dev-pairing.json` without justified need; lifetime/access/deletion policy if retained), 9 (sentinel values, not active secrets, in tests), 11 (WebSocket authentication controls preserved). |

---

**End of plan. No source code has been modified. No project code has been executed. No secrets have been rotated. No Windows configuration has been changed.**
