# OpenAI-compatible provider profiles

## Status

The generic HTTP adapter is integrated into Electron Main through `ProviderService` and `ProviderRuntime`. The Renderer has a dedicated API Providers panel for creating multiple independent profiles, inspecting endpoint availability, submitting individual requests or parallel batches (up to 10 active tasks), viewing correlated results, and cancelling one task or a whole batch. A completed batch can be synthesized by a selected API profile; Main assembles the source responses by `batchId`, bounds the synthesis context, and emits a separate synthesis task.

This is separate from the existing ChatGPT, Qwen, and DeepSeek browser sessions hosted through Zen. It does not replace those providers and does not change the existing three-model `sendAll` workflow.

The adapter supports OpenAI-compatible HTTP APIs only. It does **not** connect to a free ChatGPT, DeepSeek Chat, or Qwen web/desktop session. Free web-chat sessions require a separate supported transport/bridge; an API-compatible endpoint must not be presented as a free web-session connector.

## Configure a profile

Open **API-провайдеры и локальные модели** in the application and provide:

- **Profile ID** — stable lowercase identifier, for example `deepseek-api` or `local-qwen`.
- **Name** — display name.
- **Base URL** — API base URL ending in `/v1`, without `/chat/completions`.
- **Model** — exact model ID exposed by the endpoint.
- **API key** — optional for local/no-auth endpoints; encrypted before persistence.

Multiple profiles can be configured independently. Existing profiles can be edited without re-entering their API key; an empty key field preserves the existing secret. The key can also be explicitly removed.

Remote endpoints must use HTTPS. Plain HTTP is accepted only for `localhost`, `127.0.0.1`, and `[::1]`. URLs containing embedded credentials, query parameters, or fragments are rejected. Redirects are not followed.

## Security and persistence

- Provider configuration is stored in the application's user-data directory.
- API keys are encrypted with Electron `safeStorage` before being written to disk. If the OS secure storage is unavailable, saving a new key is rejected.
- Raw API keys are never returned by list/inspection IPC methods, copied into renderer state after a save, or written to application logs.
- The adapter sends the configured bearer key only to the configured endpoint.
- Provider operations run in Electron Main behind trusted-sender IPC validation.
- Prompt size, profile count, active-task count, IDs, URL schemes, and API-key size are bounded.
- Redirects are disabled to prevent credentials from being forwarded to a different host.

## Supported API contract

- `GET {baseUrl}/models` — lightweight endpoint availability check.
- `POST {baseUrl}/chat/completions` — request with `stream: true`.
- Server-Sent Events parsing for `choices[0].delta.content` and `data: [DONE]`.
- A stream is considered complete only after the explicit `[DONE]` marker; premature EOF is reported as an error with the received text preserved as partial output.
- Accumulated provider output is capped at 1,000,000 characters per task and raw SSE stream input at 4,000,000 characters to bound Main-process memory use, including oversized non-text events. Timeout, cancellation and stream failures preserve bounded partial output when available.
- Task-scoped cancellation, timeout, and bounded concurrent requests.
- Multiple profile IDs can use the same adapter implementation.
- HTTPS remote endpoints and HTTP loopback endpoints.

Tool/function calling, multimodal input, endpoint-driven model enumeration, conversation history, and token-by-token Renderer updates are not implemented. Streaming chunks are collected in Main and the final text is sent to the Renderer when the task completes or is cancelled. Provider task results are held in memory (bounded recent history) for batch synthesis; they are not persisted as conversation history.

## Example local endpoint

For a local server listening on port 1234:

- Base URL: `http://127.0.0.1:1234/v1`
- Profile ID: `local-model`
- Model: the exact ID configured in the local server
- API key: leave blank when the local server does not require one

The profile can then receive the current prompt independently of Zen's connection state.

## Important product distinction

ChatGPT subscriptions and API Platform usage are separate products. A ChatGPT Free/Plus session does not automatically provide an OpenAI API key or an OpenAI-compatible endpoint. The same distinction applies to other providers: the existence of a free web chat does not mean its account session can be used as an API endpoint.

## Verification

Run the following checks from the project root. The UI smoke test requires the explicit opt-in environment variable and uses a temporary Electron user-data directory, not the normal Zen profile:

```powershell
npm run typecheck
npm run test:security
$env:MAI_ALLOW_ISOLATED_RUNTIME_SMOKE = "1"
npm run smoke:runtime
```

Provider-specific tests cover URL validation, endpoint inspection, streaming completion markers, truncated streams, the 1,000,000-character response cap, partial-output classification, cancellation, secret non-disclosure, profile persistence, runtime task routing, batch cancellation, batch-to-synthesis correlation, and context-size limits.
