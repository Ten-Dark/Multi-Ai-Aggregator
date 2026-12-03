# QA_IMPLEMENTATION_ROADMAP.md

**Project:** Multi-AI Aggregator  
**Project directory:** `C:\Users\Sondr\Projects\Multi-AI Aggregator`  
**Baseline commit:** `e81aec8c627ce04cfb932eada8db9595e22b6e74`  
**Date:** 2026-11-16  
**Author:** Agent 3 — QA & Architecture  
**Mode:** PLANNING ONLY (read-only, no source modifications)  
**Source documents:** `QA_ARCHITECTURE_ASSESSMENT.md`, `QA_FINDINGS_VERIFICATION.md`

---

## 1. Selected Testing Stack

All selections are compatible with the existing `package.json` (TypeScript 5.9.3, Vite 8.3.8, React 19.3.1, Playwright 1.65.1, Electron 45.3.2, ws ^8.23.0). No existing dependencies need to change. New dev dependencies are limited to what is strictly necessary.

| Layer | Tool | Justification | Already in package.json? |
|-------|------|---------------|--------------------------|
| Unit testing | **Vitest** | Native Vite integration (Vite 8.3.8 already a dev dependency), TypeScript-first, minimal config, fast ESM/CJS interop. Compatible with `tsconfig.json` (`strict: true`, `module: CommonJS`). | No (add as dev dependency) |
| Assertion library | **vitest** built-in `expect` | No separate assertion library needed. | N/A |
| Integration testing | **Vitest** + mocked `ws` | `ws` ^8.23.0 already a production dependency. Can instantiate `ZenBridge` with a mocked `WebSocketServer` and test auth, commands, timeouts, reconnection in pure Node.js. | Yes (`ws`) |
| Electron IPC testing | **Vitest** + mocked `electron` | IPC handlers in `src/main/ipc.ts` are pure functions over `ipcMain.handle`. Can test validation logic (`assertModel`, `assertPrompt`, `validateSynthesisRequest`) by importing the module and calling validation functions directly. No Electron binary needed. | Yes (`electron` is dev dep) |
| WebSocket Bridge testing | **Vitest** + `net` + `ws` | `bridge.ts` exports `ZenBridge` class. Can construct with a temp data dir, start a real `WebSocketServer` on `127.0.0.1`, connect a client `WebSocket`, and exercise auth, commands, pending-command timeouts, socket replacement, heartbeat. | Yes (`ws`, `node:net` built-in) |
| Extension testing | **Manual / Playwright-driven** | Firefox/Zen WebExtension cannot be reliably automated in headless CI without Zen Browser binary and WebDriver BiDIO support. Use Playwright (already a dependency) to drive the extension background page and content script in a real browser instance for smoke testing. | Yes (`playwright`) |
| End-to-end testing | **Playwright** 1.65.1 | Already a production dependency (`playwright` 1.65.1). `browser-manager.ts` already uses `chromium.launchPersistentContext`. E2E tests launch the Electron app + Playwright browser, drive `window.aggregator.sendAll`/`synthesize`, and assert results. | Yes (`playwright`) |
| Production build verification | **electron-builder** 26.18.0 | Already configured (`pack`, `dist` scripts). CI can run `npm run build` then `electron-builder --dir` and verify output artifacts exist. | Yes (`electron-builder`) |
| Type checking | **tsc** (`typecheck` script) | Already configured (`tsc -p tsconfig.json --noEmit`, `strict: true`). | Yes (`typescript`) |

**Total new dev dependencies:** 1 (`vitest`). All other tools are already in `package.json` or Node.js built-ins.

---

## 2. Test Implementation Order

| Phase | Task | Effort | Dependencies |
|-------|------|--------|--------------|
| 1 | Add `vitest` as dev dependency; create `vitest.config.mts`; add `test` script to `package.json` | 1 day | None |
| 2 | Unit tests for `src/shared/types.ts` validation functions (`assertModel`, `assertPrompt`, `validateSynthesisRequest`) | 1 day | Phase 1 |
| 3 | Unit tests for `src/main/automation/synthesis-prompt.ts` (`buildSynthesisPrompt`) | 1 day | Phase 1 |
| 4 | Integration tests for `src/main/zen/bridge.ts` (`ZenBridge`) with mocked WebSocket server | 2-3 days | Phase 1 |
| 5 | Integration tests for WebSocket auth flow, origin validation, pairing endpoint | 1-2 days | Phase 4 |
| 6 | E2E tests with Playwright for ChatGPT send, Qwen send, sendAll, synthesis | 3-5 days | Browser installed; test accounts |
| 7 | E2E test for DeepSeek (authenticated account required) | 1-2 days | Phase 6; DeepSeek credentials |
| 8 | CI pipeline (GitHub Actions or equivalent): typecheck → unit → integration → build | 1-2 days | Phases 1-5 |

**Estimated total: 10-15 developer days**

---

## 3. Architecture Changes Required by Testing

To make the codebase testable without execution, the following source changes are needed (planning only, not yet implemented):

1. **Export validation functions from `src/main/ipc.ts`** — currently `assertModel`, `assertPrompt`, `validateSynthesisRequest` are module-private. Export them for unit testing.
2. **Export `ZenBridge` constructor dependencies** — `bridge.ts` constructs `http.Server` and `WebSocketServer` internally. For injection testing, consider accepting optional `httpServer`/`WebSocketServer` factory parameters.
3. **Decouple adapter config duplication** — `src/main/automation/adapters.ts` and `zen-extension/content/automation.js` duplicate adapter configs. Extract to a shared JSON module importable by both (or generate at build time) so adapter selector changes are tested in one place.
4. **Sanitize logging before test instrumentation** — `_live.mjs` logs pairing codes (R-02/R-07). Fix before any test runs that might capture logs.
5. **Validate `ELECTRON_RENDERER_URL`** — `src/main/window.ts` lines 38-40. Fix before E2E tests that might set this variable.

---

## 4. Prioritized Implementation Roadmap

### Priority 1: Security fixes (before any testing)

| Order | Task | Evidence | Effort |
|-------|------|----------|--------|
| P1-1 | Delete `live.log` and all `.log` files containing pairing codes | `live.log` lines 1-3 contain `ws://127.0.0.1:45123\|[REDACTED]` | 15 min |
| P1-2 | Fix `_live.mjs` to not log `pairingCode` or full `getZenConnection()` | `scripts/_live.mjs` lines 23, 25 | 30 min |
| P1-3 | Rotate WebSocket bridge token (delete `zen-bridge-token` file) | `src/main/zen/bridge.ts` `loadOrCreateToken()` lines 116-127 | 15 min |
| P1-4 | Validate `ELECTRON_RENDERER_URL` against allowlist in `src/main/window.ts` | `src/main/window.ts` lines 38-40 | 1 hour |

### Priority 2: Testing infrastructure

| Order | Task | Evidence | Effort |
|-------|------|----------|--------|
| P2-1 | Add `vitest` dev dependency; create `vitest.config.mts`; add `test` script | No test framework exists (verified R-01) | 1 day |
| P2-2 | Unit tests for IPC validation (`assertModel`, `assertPrompt`, `validateSynthesisRequest`) | `src/main/ipc.ts` lines 8-75 | 1 day |
| P2-3 | Unit tests for `buildSynthesisPrompt` | `src/main/automation/synthesis-prompt.ts` | 1 day |
| P2-4 | Integration tests for `ZenBridge` WebSocket auth, commands, timeouts | `src/main/zen/bridge.ts` | 2-3 days |
| P2-5 | CI pipeline: typecheck → unit → integration → build | No CI exists (`.github/` absent) | 1-2 days |

### Priority 3: E2E and coverage expansion

| Order | Task | Evidence | Effort |
|-------|------|----------|--------|
| P3-1 | E2E Playwright test: ChatGPT send + response | `adapters.ts` ChatGPT config; probe data confirms TEST_OK worked | 1-2 days |
| P3-2 | E2E Playwright test: Qwen send + response | `adapters.ts` Qwen config | 1-2 days |
| P3-3 | E2E Playwright test: sendAll parallel execution | `bridge.ts` `sendAll()` uses `Promise.all` | 1 day |
| P3-4 | E2E Playwright test: synthesis end-to-end | `live.log`: `SYNTHESIS skipped: no completed answers` | 1-2 days |
| P3-5 | E2E Playwright test: DeepSeek (authenticated account) | `adapters.ts` DeepSeek `guestAllowed: false`; `probe/report.json` on `/sign_in` | 1-2 days |
| P3-6 | E2E test: blocker detection (CAPTCHA, age gate, login) | `adapters.ts` `CHALLENGE_PATTERNS`, `AGE_PATTERNS`, `LOGIN_DIALOG_PATTERNS` | 1-2 days |

### Priority 4: Architecture improvements

| Order | Task | Evidence | Effort |
|-------|------|----------|--------|
| P4-1 | Deduplicate adapter configuration (`adapters.ts` ↔ `content/automation.js`) | Both files contain identical adapter configs | 1-2 days |
| P4-2 | Sanitize `console.error` to avoid logging user data | Multiple `console.error` calls across main process | 1 day |
| P4-3 | Migrate extension to manifest v3 | `zen-extension/manifest.json` line 2: `manifest_version: 2` | 2-3 days |
| P4-4 | Remove `dev-pairing.json` mechanism from production | `background.js` lines 105-117 | 30 min |
| P4-5 | Add code signing for NSIS installer | `package.json` build config lacks `certificate` | 1-2 days |

---

## 5. Dependencies Between Roadmap Items

```
P1-1 (delete logs) → P1-2 (fix _live.mjs) → P1-3 (rotate token) → P1-4 (validate URL)
                                          ↓
                                  P2-1 (vitest setup) → P2-2 (unit tests) → P2-3 (synthesis unit) → P2-4 (bridge integration) → P2-5 (CI)
                                          ↓
                                  P3-1 (ChatGPT E2E) → P3-2 (Qwen E2E) → P3-3 (sendAll E2E) → P3-4 (synthesis E2E) → P3-5 (DeepSeek E2E) → P3-6 (blocker E2E)
                                          ↓
                                  P4-1 (dedupe adapters) → P4-2 (sanitize logs) → P4-3 (manifest v3) → P4-4 (remove dev-pairing) → P4-5 (code signing)
```

**Critical path:** P1-1 through P1-4 must complete before any test execution, because `live.log` contains an exposed bearer token and `_live.mjs` would re-expose it during test runs.

---

## 6. Exit Criteria for Each Priority

| Priority | Exit criteria |
|----------|---------------|
| P1 | `live.log` deleted; `_live.mjs` logs no `pairingCode`; token rotated; `ELECTRON_RENDERER_URL` validated against allowlist |
| P2 | `vitest` configured; `npm run test` passes unit + integration tests; CI pipeline runs on commit |
| P3 | E2E tests pass for ChatGPT, Qwen, sendAll, synthesis, DeepSeek (authenticated), blocker detection |
| P4 | Adapter config deduplicated; logs sanitized; manifest v3; dev-pairing removed; code signing configured |

---

## 7. Risks to Roadmap Execution

| Risk | Impact | Mitigation |
|------|--------|------------|
| DeepSeek requires authenticated account; test credentials may not be available | High | Use existing probe data as baseline; mark DeepSeek E2E as conditional on credentials |
| Zen Browser not available in CI | Medium | Run extension E2E tests only in manual/nightly CI with Zen binary; unit/integration tests cover WebSocket protocol |
| `live.log` token exposure during test runs | High | Complete P1 before P2; add grep gate in CI to fail if any `*.log` contains `ws://127.0.0.1:` |
| Adapter divergence between main process and extension | Medium | Deduplicate (P4-1) before adding E2E tests that depend on extension content script selectors |

---

## 8. Final Summary

- **Testing stack:** Vitest (unit/integration) + Playwright (E2E) + existing `ws` + existing `electron-builder`
- **New dependencies:** 1 (`vitest`)
- **Testable without browser:** Unit tests for IPC validation, synthesis prompt, types; integration tests for WebSocket bridge with mocked server
- **Requires real browser:** E2E tests for all three adapters, synthesis, blocker detection
- **Security precondition:** Fix R-02/R-07 (token in logs) before any test execution
- **Estimated effort:** 10-15 developer days across 4 priorities
