# Product Requirements Document (PRD)

## 1. Meta
- **Feature:** Local CLI Bridge AI Adapter
- **Epic:** AI Ecosystem Expansion
- **Status:** Planning -> Implementation

## 2. Problem Statement
Users already have powerful AI CLI tools installed locally (e.g., `gemini`, `claude`). Currently, `rot-balance` requires API keys to make direct HTTP requests to these services. This forces users to manage keys in multiple places and bypasses the advanced local context or skills these CLI tools might already possess.

## 3. Goals
- Create a new AI adapter (`@rot-balance/ai-cli-bridge`) that implements the `AIEngineAdapter` interface.
- Allow `rot-balance` to orchestrate workflows by delegating the actual planning/generation to a local CLI tool via `child_process`.
- Support multiple CLI backends (initially `gemini` and `claude`).

## 4. Proposed Solution
**Architecture:**
- **Package:** `@rot-balance/ai-cli-bridge`
- **Adapter Class:** `CLIBridgeAdapter`
- **Mechanism:**
  - Takes a system prompt and user messages.
  - Writes them to a temporary Markdown or text file.
  - Executes a shell command (e.g., `gemini --prompt "temp.txt"`) using `child_process.execFile` or `exec`.
  - Captures `stdout` as the generated text.
  - If a schema is requested, the system prompt will instruct the CLI to return JSON, which the adapter will parse.

**Supported CLI Commands (Models):**
- `gemini` (Gemini CLI)
- `claude` (Claude Code)

## 5. Security & Constraints
- Ensure the temporary file is deleted after the execution (or use stdin piping to avoid writing to disk). *Decision: Stdin piping or temp file in `.rot-balance/tmp` is fine. Let's try stdin or process arguments first, but temp file is safer for large prompts.*
- Handle execution timeouts securely.
- Ensure any spawned process doesn't leak secrets (the core `sanitizer` already scrubs the payload before it reaches the adapter).

## 6. Success Metrics
- 100% test coverage on `CLIBridgeAdapter`.
- Successful integration into `rot-balance init` and `rot-balance plan`.
