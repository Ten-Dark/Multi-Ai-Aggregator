# TEST_COVERAGE_MATRIX.md

**Project:** Multi-AI Aggregator  
**Project directory:** `C:\Users\Sondr\Projects\Multi-AI Aggregator`  
**Baseline commit:** `e81aec8c627ce04cfb932eada8db9595e22b6e74`  
**Date:** 2026-11-16  
**Author:** Agent 3 — QA & Architecture  
**Mode:** PLANNING ONLY (read-only, no source modifications)  
**Source documents:** `QA_ARCHITECTURE_ASSESSMENT.md`, `QA_FINDINGS_VERIFICATION.md`, `QA_IMPLEMENTATION_ROADMAP.md`

---

## 1. Test Coverage Summary

| Test Level | Tool | Environment | Browser Required? | Estimated Test Cases |
|------------|------|-------------|-------------------|---------------------|
| Unit | Vitest | Node.js (isolated) | No | 24 |
| Integration | Vitest + mocked WebSocket | Node.js (isolated) | No | 18 |
| End-to-end | Playwright | Real browser (Chromium/Zen) | Yes | 14 |
| Production build verification | electron-builder + artifact check | Node.js | No | 4 |
| **Total** | | | | **60** |

---

## 2. Unit Tests (Vitest, Node.js, no browser)

**Source files under test:** `src/main/ipc.ts`, `src/main/automation/synthesis-prompt.ts`, `src/shared/types.ts`

| Test ID | Component | Scenario | Test Level | Required Environment | Expected Result | Priority |
|---------|-----------|----------|------------|---------------------|-----------------|----------|
| U-001 | `src/main/ipc.ts` `assertModel` | Valid model ID (`chatgpt`) | Unit | Node.js | Returns without throwing | Critical |
| U-002 | `src/main/ipc.ts` `assertModel` | Invalid model ID (`'invalid'`) | Unit | Node.js | Throws `Error('Неизвестная модель.')` | Critical |
| U-003 | `src/main/ipc.ts` `assertModel` | `null` / `undefined` / number | Unit | Node.js | Throws for all non-string inputs | Critical |
| U-004 | `src/main/ipc.ts` `assertPrompt` | Valid non-empty prompt | Unit | Node.js | Returns without throwing | Critical |
| U-005 | `src/main/ipc.ts` `assertPrompt` | Empty string | Unit | Node.js | Throws `Error('Запрос пуст.')` | Critical |
| U-006 | `src/main/ipc.ts` `assertPrompt` | Whitespace-only string | Unit | Node.js | Throws `Error('Запрос пуст.')` | Critical |
| U-007 | `src/main/ipc.ts` `assertPrompt` | Prompt > 300,000 chars | Unit | Node.js | Throws `Error('Запрос слишком длинный...')` | Critical |
| U-008 | `src/main/ipc.ts` `validateSynthesisRequest` | Valid request with 3 answers | Unit | Node.js | Returns normalized `SynthesisRequest` | Critical |
| U-009 | `src/main/ipc.ts` `validateSynthesisRequest` | Missing `model` field | Unit | Node.js | Throws `Error('Неизвестная модель.')` | Critical |
| U-010 | `src/main/ipc.ts` `validateSynthesisRequest` | `answers` not an array | Unit | Node.js | Throws `Error('Не переданы ответы для синтеза.')` | Critical |
| U-011 | `src/main/ipc.ts` `validateSynthesisRequest` | Answer with non-string `text` | Unit | Node.js | Throws `Error('Некорректный текст ответа.')` | Critical |
| U-012 | `src/main/ipc.ts` `validateSynthesisRequest` | Answer with non-string `error` | Unit | Node.js | Throws `Error('Некорректное описание ошибки.')` | Critical |
| U-013 | `src/main/automation/synthesis-prompt.ts` `buildSynthesisPrompt` | Answers for all 3 models | Unit | Node.js | Returns prompt with 3 `<answer>` blocks | Critical |
| U-014 | `src/main/automation/synthesis-prompt.ts` `buildSynthesisPrompt` | Missing answer for one model | Unit | Node.js | Returns prompt with `[ОТВЕТ НЕ ПОЛУЧЕН]` block | Critical |
| U-015 | `src/main/automation/synthesis-prompt.ts` `buildSynthesisPrompt` | Empty answers array | Unit | Node.js | Throws or returns prompt indicating no answers | Critical |
| U-016 | `src/main/automation/synthesis-prompt.ts` `buildSynthesisPrompt` | Answer text > 30,000 chars | Unit | Node.js | Text truncated with `[…фрагмент ответа сокращён…]` | Medium |
| U-017 | `src/main/automation/synthesis-prompt.ts` `buildSynthesisPrompt` | Original prompt with special chars | Unit | Node.js | Prompt includes original prompt escaped safely | Medium |
| U-018 | `src/shared/types.ts` `MODEL_IDS` | Contains exactly `['chatgpt', 'qwen', 'deepseek']` | Unit | Node.js | Array length 3; all strings | Critical |
| U-019 | `src/shared/types.ts` `ModelId` type | `'chatgpt'`, `'qwen'`, `'deepseek'` assignable | Unit | TypeScript compile | Type check passes | Critical |
| U-020 | `src/shared/types.ts` `SessionStatus` union | All 8 status values valid | Unit | TypeScript compile | Type check passes | Medium |
| U-021 | `src/shared/types.ts` `TaskErrorCode` union | All 8 error codes valid | Unit | TypeScript compile | Type check passes | Medium |
| U-022 | `src/main/ipc.ts` `copyText` validation | String input <= 2,000,000 chars | Unit | Node.js | Passes validation | Medium |
| U-023 | `src/main/ipc.ts` `copyText` validation | Non-string input | Unit | Node.js | Throws `Error('Некорректный текст для копирования.')` | Medium |
| U-024 | `src/main/ipc.ts` `copyText` validation | String > 2,000,000 chars | Unit | Node.js | Clamped to 2,000,000 | Medium |

---

## 3. Integration Tests (Vitest + mocked WebSocket, Node.js, no browser)

**Source files under test:** `src/main/zen/bridge.ts` (`ZenBridge` class)

| Test ID | Component | Scenario | Test Level | Required Environment | Expected Result | Priority |
|---------|-----------|----------|------------|---------------------|-----------------|----------|
| I-001 | `src/main/zen/bridge.ts` `ZenBridge.start()` | Binds to `127.0.0.1` on first available port | Integration | Node.js + `ws` + `net` | Server listening on port 45123-45134; `getBrowserInfo().status === 'starting'` | Critical |
| I-002 | `src/main/zen/bridge.ts` `ZenBridge.start()` | Port 45123 occupied; falls back to 45124 | Integration | Node.js + `ws` + `net` | Server starts on 45124 | Medium |
| I-003 | `src/main/zen/bridge.ts` `ZenBridge.start()` | All 12 ports occupied | Integration | Node.js + `ws` + `net` | Throws error; `getBrowserInfo().status === 'error'` | Medium |
| I-004 | `src/main/zen/bridge.ts` WebSocket auth | Valid token | Integration | Node.js + `ws` | Server sends `{ type: 'auth-ok' }` | Critical |
| I-005 | `src/main/zen/bridge.ts` WebSocket auth | Invalid token | Integration | Node.js + `ws` | Server sends `{ type: 'auth-error' }` and closes socket | Critical |
| I-006 | `src/main/zen/bridge.ts` WebSocket auth | No auth within 5000ms | Integration | Node.js + `ws` | Socket closed with code 1001 'Authentication timeout' | Critical |
| I-007 | `src/main/zen/bridge.ts` Origin validation | `Origin: moz-extension://` | Integration | Node.js + `ws` | Connection accepted | Critical |
| I-008 | `src/main/zen/bridge.ts` Origin validation | `Origin: http://evil.com` | Integration | Node.js + `ws` | Connection closed with code 1008 'Origin is not allowed' | Critical |
| I-009 | `src/main/zen/bridge.ts` HTTP `/pair` | Extension origin request | Integration | Node.js + `http` | Returns 200 with `wsUrl` and `token` | Critical |
| I-010 | `src/main/zen/bridge.ts` HTTP `/pair` | Non-extension origin request | Integration | Node.js + `http` | Returns 403; no CORS headers | Critical |
| I-011 | `src/main/zen/bridge.ts` `sendCommand` | Valid command; extension responds | Integration | Node.js + `ws` | Promise resolves with command data | Critical |
| I-012 | `src/main/zen/bridge.ts` `sendCommand` | Extension does not respond within timeout | Integration | Node.js + `ws` | Promise rejects with `BridgeError('timeout', ...)` | Critical |
| I-013 | `src/main/zen/bridge.ts` `sendCommand` | Socket not authenticated | Integration | Node.js + `ws` | Promise rejects with `BridgeError('browser', ...)` | Critical |
| I-014 | `src/main/zen/bridge.ts` Socket replacement | Second connection authenticates while first has pending command | Integration | Node.js + `ws` | First socket's pending commands rejected; second socket active | High |
| I-015 | `src/main/zen/bridge.ts` `sendAll` mutual exclusion | `sendAll` called while `synthesisActive` is true | Integration | Node.js + mocked | Throws `Error('Запрос уже выполняется.')` | High |
| I-016 | `src/main/zen/bridge.ts` `sendAll` mutual exclusion | `sendAll` called while another `sendAll` running | Integration | Node.js + mocked | Second call throws | High |
| I-017 | `src/main/zen/bridge.ts` `sendOne` | Model already running | Integration | Node.js + mocked | Returns `busy` error result | High |
| I-018 | `src/main/zen/bridge.ts` Heartbeat | Dead socket not responding to ping | Integration | Node.js + `ws` | Socket terminated after missed heartbeats | Medium |

---

## 4. End-to-End Tests (Playwright, real browser required)

**Source files under test:** Full stack (Electron main + renderer + bridge + extension + browser-manager + adapters)

| Test ID | Component | Scenario | Test Level | Required Environment | Expected Result | Priority |
|---------|-----------|----------|------------|---------------------|-----------------|----------|
| E-001 | `src/main/automation/browser-manager.ts` | Launch browser with persistent profile | E2E | Playwright + Chromium/Edge/Zen | `getBrowserInfo().status === 'running'` | Critical |
| E-002 | `src/main/automation/browser-manager.ts` | Browser crash recovery | E2E | Playwright + Chromium | Status becomes `stopped`; `running` set cleared | High |
| E-003 | `src/renderer/App.tsx` + `src/main/zen/bridge.ts` | Send prompt to ChatGPT (guest mode) | E2E | Playwright + Chromium + ChatGPT access | `ModelResult.status === 'done'`; `text` non-empty | Critical |
| E-004 | `src/renderer/App.tsx` + `src/main/zen/bridge.ts` | Send prompt to Qwen (guest mode) | E2E | Playwright + Chromium + Qwen access | `ModelResult.status === 'done'`; `text` non-empty | Critical |
| E-005 | `src/renderer/App.tsx` + `src/main/zen/bridge.ts` | Send prompt to DeepSeek (authenticated) | E2E | Playwright + Zen + DeepSeek credentials | `ModelResult.status === 'done'`; `text` non-empty | Critical |
| E-006 | `src/main/zen/bridge.ts` `sendAll` | Send to all 3 models in parallel | E2E | Playwright + all 3 services | 3 `ModelResult` entries; all `done` or appropriate errors | Critical |
| E-007 | `src/main/zen/bridge.ts` `sendAll` | Empty prompt | E2E | Playwright | Throws `Error('Запрос пуст.')` | Medium |
| E-008 | `src/main/zen/bridge.ts` `synthesize` | Synthesis with 3 answers | E2E | Playwright + synthesis model | `SynthesisResult.text` non-empty | Critical |
| E-009 | `src/main/zen/bridge.ts` `synthesize` | Synthesis with 1 answer (2 missing) | E2E | Playwright + 1 answer | `SynthesisResult.text` non-empty; notes missing models | High |
| E-010 | `src/main/zen/bridge.ts` `synthesize` | Synthesis with 0 answers | E2E | Playwright | Throws `Error('Нет ни одного полученного ответа для синтеза.')` | High |
| E-011 | `zen-extension/background.js` | Session check: logged-in model | E2E | Zen + extension + logged-in account | `SessionInfo.status === 'logged-in'` | Critical |
| E-012 | `zen-extension/background.js` | Session check: login-required model | E2E | Zen + extension + no account | `SessionInfo.status === 'login-required'` | Critical |
| E-013 | `zen-extension/content/automation.js` | Blocker detection: CAPTCHA / challenge | E2E | Zen + extension + challenge page | `SessionInfo.status === 'blocked'` | High |
| E-014 | `zen-extension/content/automation.js` | Blocker detection: age gate | E2E | Zen + extension + age dialog | `SessionInfo.status === 'manual-action'` | High |
| E-015 | `zen-extension/content/automation.js` | Blocker detection: login page | E2E | Zen + extension + `/sign_in` | `SessionInfo.status === 'login-required'` | High |
| E-016 | `src/main/zen/bridge.ts` | WebSocket disconnect and reconnect | E2E | Playwright + Zen | Extension reconnects within 5000ms; status returns to `connected` | High |
| E-017 | `src/main/window.ts` | `ELECTRON_RENDERER_URL` set to `http://localhost:5173` (dev) | E2E | Electron + dev server | Renderer loads dev server | Medium |
| E-018 | `src/main/window.ts` | `ELECTRON_RENDERER_URL` set to `https://evil.example.com` | E2E | Electron | Renderer loads packaged local file; error logged | Medium |

---

## 5. Production Build Verification

| Test ID | Component | Scenario | Test Level | Required Environment | Expected Result | Priority |
|---------|-----------|----------|------------|---------------------|-----------------|----------|
| B-001 | `package.json` `build` script | `tsc -p tsconfig.json && vite build` | Build | Node.js | `dist-electron/` contains `main/`, `renderer/`, `shared/` | Critical |
| B-002 | `package.json` `typecheck` script | `tsc -p tsconfig.json --noEmit` | Build | Node.js | Zero type errors | Critical |
| B-003 | `electron-builder --dir` | Package unsigned NSIS directory | Build | Node.js + Windows | `release/win-unpacked/` contains `Multi-AI Aggregator.exe` | Critical |
| B-004 | `release/multi-ai-aggregator-zen.xpi` | Extension package exists | Build | Filesystem | `.xpi` file present in `release/` | Medium |
| B-005 | CI gate | No `*.log` file contains `ws://127.0.0.1:` pattern | Build | Filesystem + grep | Zero matches | Critical |

---

## 6. Coverage Gaps (Intentionally Not Covered by Automated Tests)

| Area | Reason | Mitigation |
|------|--------|------------|
| Firefox/Zen WebExtension installation in headless CI | Zen Browser binary not available in standard CI; WebExtension automation requires WebDriver BiDIO | Manual smoke testing; extension unit-tested via mocked `browser.runtime` where possible |
| DeepSeek authenticated interaction | Requires DeepSeek account credentials; `guestAllowed: false` | Conditional E2E test; documented as manual verification |
| CAPTCHA / age gate resolution | Requires manual human interaction | E2E test detects blocker state; resolution documented as manual step |
| Code signing verification | No signing certificate configured | Documented as P4-5 roadmap item; CI verifies unsigned build only |

---

## 7. Priority Summary

| Priority | Test IDs | Count |
|----------|----------|-------|
| Critical | U-001, U-002, U-003, U-004, U-005, U-006, U-007, U-008, U-009, U-010, U-011, U-012, U-013, U-014, U-015, U-018, U-019, I-001, I-004, I-005, I-006, I-007, I-008, I-009, I-010, I-011, I-012, I-013, E-001, E-003, E-004, E-005, E-006, E-008, E-011, E-012, B-001, B-002, B-003, B-005 | 38 |
| High | U-020, U-021, I-002, I-003, I-014, I-015, I-016, I-017, E-002, E-007, E-009, E-010, E-013, E-014, E-015, E-016 | 16 |
| Medium | U-016, U-017, U-022, U-023, U-024, E-017, E-018, B-004 | 8 |
| **Total** | | **60** |

---

## 8. Traceability to Verified Findings

| Finding | Related Test IDs | Coverage |
|---------|-----------------|----------|
| R-01 Zero automated tests | All U-, I-, E-, B- tests | Full — establishes test suite |
| R-02 Token in `live.log` | B-005 | CI gate greps logs for token pattern |
| R-03 DeepSeek untested | E-005, E-009 | E2E with authenticated account |
| R-04 Synthesis untested | E-008, E-009, E-010, U-013, U-014, U-015 | Unit + E2E synthesis coverage |
| R-05 `ELECTRON_RENDERER_URL` unvalidated | E-017, E-018 | E2E validates allowlist behavior |
| R-06 Adapter duplication | U-013 through U-017 | Unit tests for synthesis prompt (shared config) |
| R-07 `_live.mjs` logs pairing code | B-005 | CI gate prevents log-based token exposure |
| R-08 PowerShell interpolation | — | Test-only script; not in automated test scope |
| R-09 No blocker recovery | E-013, E-014, E-015 | E2E detects blocker states; recovery is manual (documented) |
| R-10 Manifest v2 | — | Architecture improvement (P4-3); not testable via unit/integration |
| R-11 `dev-pairing.json` | — | Architecture improvement (P4-4); not testable via unit/integration |
| R-12 `console.error` data leak | — | Logging architecture improvement; not directly testable |
| R-13 No code signing | — | Build verification (B-003) confirms unsigned build |
| R-14 No install lifecycle scripts | — | Positive finding; no test needed |
| R-15 Electron security config sound | — | Positive finding; validated by code review |
