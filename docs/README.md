# Project Documentation

## Start here

- [Agent Entry Guide](./AGENT_ENTRY_GUIDE.md) — compact project context, architecture boundaries, implementation entry points, current status, priorities and safe agent workflow. Read this first before exploring the repository.

## Architecture and roadmap

- [Project Structure](./PROJECT_STRUCTURE.md) — repository map, source-of-truth locations, generated output and cleanup boundaries.
- [Release Process](./RELEASE_PROCESS.md) — local builds, CI signing and the release staging contract.
- [Browser Integration Architecture](./BROWSER_INTEGRATION_ARCHITECTURE.md) — canonical user-browser-first design for browser discovery, multi-profile connectors, permissions, provider readiness, and safe self-healing.
- [Browser Integration Roadmap](./BROWSER_INTEGRATION_ROADMAP.md) — implementation phases, tasks, dependencies, and acceptance criteria.
- [ADR 0001 — User-Browser-First Integration](./adr/0001-user-browser-first-integration.md) — accepted decision and rejected alternatives.
- [OpenAI-Compatible Provider Profiles](./OPENAI_COMPATIBLE_PROVIDER.md) — implemented API/local-runtime profiles, secure key storage, runtime task execution, and the distinction from free web-chat sessions.
- [DeepSeek Integration Status](./DEEPSEEK_INTEGRATION_STATUS.md) — investigation of the installed third-party desktop wrapper, supported integration boundaries, and excluded undocumented web transports.
- [Provider Runtime Architecture](./PROVIDER_RUNTIME_ARCHITECTURE.md) — legacy proposal for app-owned sessions and provider automation; its app-owned-session-first host decision is superseded by the Browser Integration Architecture.
- [MCPWorkers Tool Router Client](./MCPWORKERS_TOOL_ROUTER_CLIENT.md) — Main-process MCP client, per-Agent-Profile session isolation, credential boundaries and deferred integration gates.
- [ADR 0002 — MCPWorkers Tool Router Client](./adr/0002-mcpworkers-tool-router-client.md) — accepted client boundary and security constraints.
- [Provider Runtime Roadmap](./PROVIDER_RUNTIME_ROADMAP.md) — legacy provider automation/session workstream; browser-host decisions are governed by the Browser Integration Roadmap.
- [Provider Runtime Readiness Baseline](./PROVIDER_RUNTIME_BASELINE.md) — current diagnostic evidence, readiness blockers, and go/no-go decision.
- [Zen Extension Packaging](./ZEN_EXTENSION_PACKAGING.md) — reproducible XPI build and manual update/pairing procedure.
- [Cancellation Protocol](./CANCELLATION_PROTOCOL.md) — current task cancellation contract across Main, Zen Bridge, Extension, Content Script, preload, and Renderer.

Historical audit and forensic material is retained under [`archive/`](./archive/README.md). Those reports describe earlier snapshots and are not the current implementation specification.

## Current implementation baseline

The Provider Runtime architecture and roadmap remain planning documents for browser-owned sessions and web automation. The generic OpenAI-compatible API runtime is implemented separately and documented in [OpenAI-Compatible Provider Profiles](./OPENAI_COMPATIBLE_PROVIDER.md); it does not migrate the existing Zen-based ChatGPT, Qwen, and DeepSeek web-chat path. The current browser cancellation protocol remains the execution contract for that path.
