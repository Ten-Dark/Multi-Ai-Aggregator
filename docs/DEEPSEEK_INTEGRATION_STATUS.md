# DeepSeek Integration Status

**Updated:** 2026-12-01  
**Status:** Generic Provider Runtime implemented; free DeepSeek Chat automation intentionally not enabled.

## Decision

Keep the free DeepSeek Chat web session separate from official DeepSeek Open Platform / Harness API access. The latter is a separately billed route and does not become free merely because the desktop shell is free.

Do not automate the free DeepSeek Chat website, call undocumented web endpoints, reverse-engineer its browser protocol, extract bearer tokens/cookies, automate proof-of-work challenges, or work around rate limits and access controls. DeepSeek's Terms of Use (last updated 2026-03-27) prohibit reverse engineering and automated setups used to capture/copy service content (section 3.5(3)). The terms also state that users under 18 or the applicable minimum age must use the service with legal-guardian consent (section 2.1). Re-check the current terms before any future integration decision:

- https://cdn.deepseek.com/policies/en-US/deepseek-terms-of-use.html

## Installed third-party desktop wrapper inspection

Inspected the installed package without launching it and without reading its user profile, cookies, local storage, account data, or session credentials.

| Property | Observed value |
|---|---|
| Product | DeepSeek Desktop (third-party Electron wrapper) |
| Version | 1.0.0 |
| Publisher | doxdk |
| Executable | `C:\\Users\\Sondr\\AppData\\Local\\Programs\\deepseek-desktop\\DeepSeek.exe` |
| Digital signature | Not signed |
| App bundle | `resources/app.asar` |
| Updater metadata | GitHub owner `doxdk`, repository `deepseek-desktop` |

Static inspection of the installed ASAR bundle showed:

- `main.js` creates an Electron `BrowserWindow` and loads `https://chat.deepseek.com/`.
- `nodeIntegration` is disabled and `contextIsolation` is enabled.
- `preload.js` exposes page-context helpers for `localStorage` and `document.cookie` only.
- There is no `ipcMain` handler, local HTTP/WebSocket server, MCP server, task protocol, or supported model-runtime interface in the inspected bundle.
- The preload also clears `localStorage` on page load before attempting to restore its own saved state; this is a wrapper implementation issue, not a DeepSeek integration interface.

The public repository describes the product as a desktop shell for the DeepSeek chat website. Its only published release is 1.0.0 (2025-01-25), and the maintainer described it as essentially the web version packaged as a desktop app:

- https://github.com/doxdk/deepseek-desktop
- https://github.com/doxdk/deepseek-desktop/releases
- https://github.com/doxdk/deepseek-desktop/discussions/2

**Conclusion:** the installed doxdk wrapper is not a local agent host or MCP-capable DeepSeek runtime. Do not modify or rely on it as a provider bridge.

## Community integrations reviewed

| Project | Mechanism described by its author | Decision |
|---|---|---|
| `xihe-lab/deepseek-mcp-server` | Playwright automation attached to a logged-in Chrome session through CDP | Not adopted: browser automation of the free web UI is not a supported provider interface |
| `luisbianconi/deepseek-chat-mcp` | Persistent Chrome session controlled with Patchright; Debian/Ubuntu-oriented service setup | Not adopted: same web-automation dependency, plus a Linux server-oriented installation |
| `khanshifaul/deepseek-agent` | Undocumented web protocol, proof-of-work handling, and account bearer/cookie credentials | Rejected: reverse-engineered transport and session-secret extraction are not acceptable integration foundations |

Repository references (reviewed as community projects, not official DeepSeek integrations):

- https://github.com/xihe-lab/deepseek-mcp-server
- https://github.com/luisbianconi/deepseek-chat-mcp
- https://github.com/khanshifaul/deepseek-agent

These projects may change independently. Their presence on GitHub does not mean DeepSeek documents, supports, or permits their transport.

## Current supported options

1. **OpenAI-compatible API profile:** use a provider's documented API endpoint and its own credentials/billing. The generic adapter is already implemented, including profile management, secure secret persistence, batch execution, cancellation, and batch synthesis.
2. **Local inference endpoint:** connect a locally hosted model through the same adapter when the local runtime exposes an OpenAI-compatible API. No DeepSeek account token is required.
3. **Manual web-chat use:** the existing desktop/browser chat can remain a normal user-operated chat surface, but it is not exposed as an unattended MCP model provider.

Do not describe a local model endpoint or a paid Open Platform API connection as the free DeepSeek Chat account.

## Implemented foundation

- `src/main/providers/provider-runtime.ts` defines a transport-neutral adapter contract.
- `src/main/providers/openai-compatible-adapter.ts` implements the OpenAI-compatible HTTP/SSE transport.
- `src/main/providers/provider-service.ts` manages multiple independent profiles, encrypted API keys, parallel tasks, cancellation, and batch synthesis.
- `src/renderer/components/RuntimeProvidersPanel.tsx` provides profile management and group execution in the UI.
- The runtime remains additive and independent from the existing Zen bridge and three-model browser `sendAll` workflow.

## Acceptance criteria for any future DeepSeek integration

A future adapter may be enabled only when a permitted, documented interface is available and the design can demonstrate:

1. No undocumented endpoint or reverse-engineered browser protocol.
2. No manual or automatic extraction of bearer tokens, cookies, or local-storage credentials.
3. Clear distinction between free web chat and separately billed API/Harness usage.
4. User-controlled authentication and clear consent for any account interaction.
5. Explicit availability/session states, task correlation, partial-result reporting, and bounded cancellation.
6. No credentials, prompts, responses, or session data in logs or diagnostics.
7. Deterministic contract tests and a user-authorized end-to-end smoke test.

## Preserved boundaries

- Existing Zen Extension, WebSocket bridge, provider routing, and task lifecycle remain unchanged.
- Existing LocalMCP / LocalMCP Tunnel configuration is untouched.
- No installed DeepSeek application or browser profile was modified.
- The generic Provider Runtime remains available for documented API endpoints and local models.
