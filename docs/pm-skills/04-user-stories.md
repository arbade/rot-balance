# Phase 4: User Stories Backlog

> pm-skills methodology: `/write-stories`

---

## Backlog Summary

| Epic | Stories | Story Points | Priority Breakdown |
|------|---------|-------------|-------------------|
| E1: Core Engine | 6 | 39 | 6 P0 |
| E2: AI Engine Layer | 4 | 21 | 3 P0, 1 P1 |
| E3: Security | 4 | 18 | 4 P0 |
| E4: Plugin System | 5 | 26 | 4 P0, 1 P1 |
| E5: CLI & UX | 5 | 21 | 3 P0, 2 P1 |
| E6: Resilience & Edge Cases | 4 | 18 | 4 P0 |
| **Total** | **28** | **143** | **24 P0, 4 P1** |

---

## Epic 1: Core Orchestration Engine

### US-001: Orchestrator Initialization
**As a** developer using the SDK,
**I want to** instantiate an Orchestrator with plugins and AI adapters,
**So that** I can compose a workflow execution runtime programmatically.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P0 |
| **Dependencies** | None |

**Acceptance Criteria:**
- **Given** I create a new Orchestrator, **When** I call `usePlugin(new AWSPlugin(...))`, **Then** the plugin is registered and available for workflows
- **Given** I register an AI adapter, **When** I call `useAI(new AnthropicAdapter(...))`, **Then** the adapter is available for plan generation
- **Given** I call `execute(workflow)` without any plugins registered, **When** the workflow references a plugin, **Then** a `PluginNotFoundError` is thrown before execution

---

### US-002: Step-by-Step Execution with Checkpointing
**As a** user running a multi-step workflow,
**I want** each completed step checkpointed to disk,
**So that** a crash doesn't lose track of what succeeded.

| | |
|-|-|
| **Points** | 8 |
| **Priority** | P0 |
| **Dependencies** | US-001 |

**Acceptance Criteria:**
- **Given** a 5-step workflow, **When** step 3 completes, **Then** `state.json` shows steps 1-3 as "completed" and steps 4-5 as "pending"
- **Given** the process crashes after step 2, **When** I restart and run `rot-balance status`, **Then** I see exactly which steps completed and which are pending
- **Given** a step completes, **When** the checkpoint is written, **Then** `fsync` is called to guarantee durability

---

### US-003: LIFO Rollback on Failure
**As a** user whose workflow fails at step 4,
**I want** steps 3, 2, 1 automatically undone in reverse order,
**So that** my systems return to the state before the workflow started.

| | |
|-|-|
| **Points** | 8 |
| **Priority** | P0 |
| **Dependencies** | US-002 |

**Acceptance Criteria:**
- **Given** steps 1-3 completed and step 4 fails, **When** rollback triggers, **Then** undo runs in order 3 → 2 → 1
- **Given** undo for step 2 fails, **When** rollback continues, **Then** step 1 is still rolled back, and a report shows step 2 rollback failed with manual remediation instructions
- **Given** a step is marked irreversible (e.g., send email), **When** rollback runs, **Then** that step is skipped with a warning

---

### US-004: State Machine with Valid Transitions
**As a** developer building on the SDK,
**I want** execution state transitions enforced,
**So that** invalid states (e.g., "completed" → "running") are impossible.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P0 |
| **Dependencies** | US-002 |

**Acceptance Criteria:**
- **Given** status is "completed", **When** code attempts transition to "running", **Then** `InvalidTransitionError` is thrown
- **Given** status is "running", **When** a step fails, **Then** valid transitions are: "failed" → "rolling_back" → "rolled_back" OR "partially_failed"

---

### US-005: File-Based Concurrency Lock
**As a** user running rot-balance in CI/CD,
**I want** concurrent executions blocked,
**So that** two pipeline runs don't corrupt each other's state.

| | |
|-|-|
| **Points** | 3 |
| **Priority** | P0 |
| **Dependencies** | None |

**Acceptance Criteria:**
- **Given** instance A holds the lock, **When** instance B starts, **Then** B fails immediately: "Another instance running (PID X)"
- **Given** lock file exists but PID is dead, **When** new instance starts, **Then** stale lock is detected and user is prompted

---

### US-006: Parameter Resolution (References, Secrets, AI)
**As a** workflow author,
**I want to** reference outputs from previous steps, secrets from the vault, and AI-generated values in step parameters,
**So that** workflows are dynamic and composable.

| | |
|-|-|
| **Points** | 10 |
| **Priority** | P0 |
| **Dependencies** | US-001, US-002 |

**Acceptance Criteria:**
- **Given** step 2 references `{ type: 'reference', step: 1, path: 'data.keyId' }`, **When** step 1 completes with `{ data: { keyId: 'AKIA_NEW' } }`, **Then** step 2 receives `keyId: 'AKIA_NEW'`
- **Given** a parameter uses `{ type: 'secret', key: 'GITHUB_TOKEN' }`, **When** resolved, **Then** the value comes from OS keychain (never from env or disk plaintext)
- **Given** a parameter uses `{ type: 'ai', prompt: 'What is the best rotation strategy?' }`, **When** resolved, **Then** the AI engine generates the value using sanitized context

---

## Epic 2: AI Engine Layer

### US-007: Anthropic Claude Adapter
**As a** user who wants to use Claude for planning,
**I want** a `@rot-balance/ai-anthropic` adapter,
**So that** I get structured JSON plans via Claude's tool_use API.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P0 |
| **Dependencies** | None |

**Acceptance Criteria:**
- **Given** valid API key, **When** `generate()` is called with a JSON schema, **Then** Claude returns structured output matching the schema
- **Given** Claude returns conversational text instead of tool_use, **When** response is parsed, **Then** adapter retries once with enforced tool_use, then raises `StructuredOutputError`
- **Given** API returns 429 or 503, **When** transient error occurs, **Then** adapter retries 3 times with exponential backoff

---

### US-008: OpenAI GPT Adapter
**As a** user who prefers OpenAI,
**I want** a `@rot-balance/ai-openai` adapter,
**So that** I can use GPT-4o with structured outputs.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P0 |
| **Dependencies** | None |

**Acceptance Criteria:**
- **Given** valid API key, **When** `generate()` is called, **Then** GPT returns structured output via `response_format: { type: 'json_schema' }`
- **Given** OpenAI is configured as fallback, **When** primary engine fails, **Then** OpenAI adapter is tried within 5 seconds

---

### US-009: Ollama Local Adapter
**As a** user who wants zero-cost local AI,
**I want** an `@rot-balance/ai-ollama` adapter,
**So that** I can run entirely offline with no API costs.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P0 |
| **Dependencies** | None |

**Acceptance Criteria:**
- **Given** Ollama is running locally, **When** `healthCheck()` is called, **Then** it returns OK with latency measurement
- **Given** Ollama is not running, **When** adapter is tried, **Then** error message includes "is Ollama running? Try: `ollama serve`"

---

### US-010: AI Fallback Chain
**As a** user who wants maximum reliability,
**I want to** define a fallback chain (Claude → GPT → Ollama),
**So that** if my primary AI is down, the workflow still executes.

| | |
|-|-|
| **Points** | 6 |
| **Priority** | P1 |
| **Dependencies** | US-007, US-008, US-009 |

**Acceptance Criteria:**
- **Given** fallback chain defined, **When** Claude fails, **Then** GPT is tried automatically
- **Given** all engines fail, **When** no AI is available, **Then** deterministic template is used if configured, otherwise abort with per-engine diagnostics

---

## Epic 3: Security

### US-011: Metadata Sanitizer
**As a** security engineer,
**I want** all data sanitized before it reaches any AI engine,
**So that** no plaintext secrets are ever sent externally.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P0 |
| **Dependencies** | None |

**Acceptance Criteria:**
- **Given** input contains `{ secret: 'wJalrXUtnFEMI/K7MDENG' }`, **When** sanitizer runs, **Then** output contains `{ secret: '[REDACTED]' }`
- **Given** input contains a high-entropy string (>4.5 Shannon entropy, >20 chars), **When** sanitizer runs, **Then** it is flagged and redacted
- **Given** sanitizer detects potential secret, **When** it would be sent to AI, **Then** execution HALTS with security alert (payload NOT sent)

---

### US-012: OS Keychain Integration
**As a** user,
**I want** my API keys stored in the OS native keychain,
**So that** they're never in plaintext config files.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P0 |
| **Dependencies** | None |

**Acceptance Criteria:**
- **Given** macOS, **When** `rot-balance init` saves credentials, **Then** they're stored in macOS Keychain Access
- **Given** Linux, **When** credentials are saved, **Then** they're stored via libsecret (GNOME Keyring / KWallet)
- **Given** credentials are in keychain, **When** `rot-balance discover` runs, **Then** credentials are loaded into memory, used, and zeroed after use

---

### US-013: Audit Logger
**As a** compliance officer,
**I want** an append-only audit log of all actions taken,
**So that** I can review what happened during any workflow execution.

| | |
|-|-|
| **Points** | 3 |
| **Priority** | P0 |
| **Dependencies** | US-011 |

**Acceptance Criteria:**
- **Given** a step completes, **When** audit logger writes, **Then** the log entry contains: timestamp, step, action, plugin, status — but ZERO secret values
- **Given** 100 workflow executions, **When** audit log is inspected, **Then** it is append-only (no overwrites) and parseable as JSONL

---

### US-014: Secret Pattern Detection
**As a** developer writing a custom plugin,
**I want** automatic detection if my plugin accidentally returns secrets,
**So that** the framework catches my mistakes before they reach an AI engine.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P0 |
| **Dependencies** | US-011 |

**Acceptance Criteria:**
- **Given** a plugin returns data containing AWS secret key pattern (`[A-Za-z0-9/+=]{40}`), **When** outgoing payload is checked, **Then** transmission is blocked
- **Given** a plugin returns data containing GitHub token pattern (`gh[ps]_...`), **When** detected, **Then** blocked with clear error identifying the offending field

---

## Epic 4: Plugin System

### US-015: Plugin Interface & Registry
**As a** plugin developer,
**I want** a clear Plugin interface to implement,
**So that** I can build custom SaaS connectors for rot-balance.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P0 |
| **Dependencies** | None |

**Acceptance Criteria:**
- **Given** I implement the Plugin interface, **When** I register it with `orchestrator.usePlugin()`, **Then** it is available for workflow steps
- **Given** my plugin defines 3 actions, **When** a workflow references any of them, **Then** the correct action handler is called with typed parameters

---

### US-016: AWS IAM Plugin
**As a** DevOps engineer,
**I want** `@rot-balance/plugin-aws` to manage IAM access keys,
**So that** I can automate credential rotation on AWS.

| | |
|-|-|
| **Points** | 8 |
| **Priority** | P0 |
| **Dependencies** | US-015 |

**Acceptance Criteria:**
- **Given** valid AWS credentials, **When** `discover()` runs, **Then** all IAM user access keys are returned with sanitized metadata (key_id, age, status — no secret values)
- **Given** `create-access-key` executes, **When** succeeded, **Then** the rollback function is `delete-access-key` with the new key's ID
- **Given** `deactivate-access-key` executes, **When** succeeded, **Then** the rollback function is `reactivate-access-key`

---

### US-017: GitHub Plugin
**As a** DevOps engineer,
**I want** `@rot-balance/plugin-github` to update repository secrets,
**So that** rotated credentials are propagated to CI/CD pipelines.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P0 |
| **Dependencies** | US-015 |

**Acceptance Criteria:**
- **Given** valid GitHub token, **When** `update-secret` runs, **Then** the repository secret is updated via GitHub API
- **Given** `update-secret` succeeds, **When** rollback is needed, **Then** the rollback function restores the original secret value
- **Given** GitHub API returns 503, **When** action fails, **Then** error is propagated for rollback handling

---

### US-018: Slack Plugin
**As a** team lead,
**I want** `@rot-balance/plugin-slack` to send notifications,
**So that** my team is notified when key rotations complete or fail.

| | |
|-|-|
| **Points** | 3 |
| **Priority** | P1 |
| **Dependencies** | US-015 |

**Acceptance Criteria:**
- **Given** valid Slack webhook or bot token, **When** `send-message` action runs, **Then** message is posted to the configured channel
- **Given** Slack message is sent, **When** rollback is needed, **Then** step is marked as irreversible (messages can't be unsent) with a warning

---

### US-019: Plugin Discovery (Auto-Detection)
**As a** CLI user,
**I want** rot-balance to auto-detect installed plugins from node_modules,
**So that** I don't have to manually configure every plugin.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P0 |
| **Dependencies** | US-015 |

**Acceptance Criteria:**
- **Given** `@rot-balance/plugin-aws` is in node_modules, **When** CLI starts, **Then** it is automatically detected and available
- **Given** a plugin exists but fails to initialize, **When** CLI starts, **Then** a warning is shown but other plugins still load

---

## Epic 5: CLI & User Experience

### US-020: Interactive Init Wizard
**As a** first-time user,
**I want** `rot-balance init` to guide me through setup,
**So that** I can start using the tool in under 5 minutes.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P0 |
| **Dependencies** | US-012 |

**Acceptance Criteria:**
- **Given** I run `rot-balance init`, **When** the wizard starts, **Then** I'm asked: AI engine preference, cloud providers, SaaS consumers
- **Given** I select Anthropic, **When** prompted for API key, **Then** the key is validated by calling healthCheck() and stored in OS keychain
- **Given** init completes, **When** config is saved, **Then** `~/.rot-balance/config.json` contains ONLY non-sensitive settings (engine name, provider list — no secrets)

---

### US-021: Plan Review & Approval
**As a** user who generated a plan,
**I want** to review it in a formatted table before execution,
**So that** I can catch and reject bad plans.

| | |
|-|-|
| **Points** | 3 |
| **Priority** | P0 |
| **Dependencies** | US-006 |

**Acceptance Criteria:**
- **Given** a plan is generated, **When** displayed, **Then** I see a numbered table with: step, plugin, action, target, and parameters
- **Given** I reject the plan, **When** I type "no", **Then** nothing executes and I'm offered to regenerate or use a template

---

### US-022: Progress & Status Display
**As a** user running a long workflow,
**I want** real-time progress indicators,
**So that** I know which step is executing and how far along I am.

| | |
|-|-|
| **Points** | 3 |
| **Priority** | P0 |
| **Dependencies** | US-002 |

**Acceptance Criteria:**
- **Given** a 5-step workflow is running, **When** step 3 starts, **Then** I see: `[3/5] Updating GitHub secret... ⠋`
- **Given** a step completes, **When** it succeeds, **Then** I see: `[3/5] ✓ GitHub secret updated (1.2s)`
- **Given** a step fails, **When** rollback starts, **Then** I see: `[3/5] ✗ Failed — Rolling back...`

---

### US-023: Headless JSON Mode
**As a** CI/CD pipeline operator,
**I want** `--non-interactive --json` flags,
**So that** rot-balance runs without prompts and outputs machine-parseable JSON.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P1 |
| **Dependencies** | US-006 |

**Acceptance Criteria:**
- **Given** `--non-interactive --json` flags, **When** any command runs, **Then** output is valid JSON on stdout
- **Given** headless mode, **When** execution fails, **Then** exit code is non-zero and JSON includes error details
- **Given** headless mode, **When** approval is required, **Then** `--auto-approve` flag must be set or execution aborts

---

### US-024: Status & Recovery Command
**As a** user recovering from a crash,
**I want** `rot-balance status` to show me the state of the last run,
**So that** I can make an informed recovery decision.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P1 |
| **Dependencies** | US-002 |

**Acceptance Criteria:**
- **Given** a previous run was interrupted, **When** I run `rot-balance status`, **Then** I see: run ID, start time, status, and per-step completion matrix
- **Given** status shows "failed at step 3", **When** I choose, **Then** I can: resume from step 3, rollback all, or force-clear

---

## Epic 6: Resilience & Edge Cases

### US-025: Signal Handler (Graceful Shutdown)
**As a** user who presses Ctrl+C during execution,
**I want** the current request to complete and rollback to execute,
**So that** I don't leave orphaned resources on cloud providers.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P0 |
| **Dependencies** | US-003 |

**Acceptance Criteria:**
- **Given** step 2 is in-flight and I press Ctrl+C, **When** SIGINT is received, **Then** current HTTP request completes (up to 10s grace), then rollback runs
- **Given** I press Ctrl+C twice in 3 seconds, **When** second signal arrives, **Then** force exit with "state may be inconsistent" warning

---

### US-026: Pre-Flight DryRun
**As a** user about to run a rotation,
**I want** all permissions checked before any changes happen,
**So that** a missing permission doesn't leave me mid-rotation.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P0 |
| **Dependencies** | US-016, US-017 |

**Acceptance Criteria:**
- **Given** a 4-step workflow, **When** `--dry-run` runs, **Then** ALL steps are permission-checked and results shown in a table
- **Given** step 3 lacks permissions, **When** dry-run reports, **Then** the specific IAM policy or token scope needed is shown

---

### US-027: Crash Recovery
**As a** user whose machine lost power during execution,
**I want** automatic crash detection and guided recovery,
**So that** I don't have to manually inspect cloud state.

| | |
|-|-|
| **Points** | 5 |
| **Priority** | P0 |
| **Dependencies** | US-002, US-005, US-024 |

**Acceptance Criteria:**
- **Given** stale lock + incomplete state.json, **When** next command runs, **Then** I'm prompted with recovery options (resume, rollback, inspect, force-clear)
- **Given** I choose rollback, **When** it executes, **Then** all completed steps are undone in LIFO order

---

### US-028: Schema Validation for AI Plans
**As a** user relying on AI-generated plans,
**I want** strict JSON Schema validation and logical checks,
**So that** hallucinated or impossible plans are rejected.

| | |
|-|-|
| **Points** | 3 |
| **Priority** | P0 |
| **Dependencies** | US-007 |

**Acceptance Criteria:**
- **Given** AI returns invalid JSON, **When** validation runs, **Then** plan is rejected with parse error details
- **Given** AI returns DELETE before DEACTIVATE for the same resource, **When** logical check runs, **Then** plan is rejected with explanation
- **Given** validation fails twice, **When** retries exhausted, **Then** fallback to deterministic template (if available) or abort with clear message

---

## Dependency Graph

```
US-001 (Orchestrator)
  ├── US-002 (Checkpointing) ──── US-003 (Rollback)
  │     ├── US-004 (State Machine)        ├── US-025 (Signal Handler)
  │     ├── US-022 (Progress Display)     
  │     ├── US-024 (Status Command)       
  │     └── US-027 (Crash Recovery)       
  ├── US-006 (Parameter Resolution)
  │     ├── US-021 (Plan Review)
  │     └── US-023 (Headless Mode)
  └── US-015 (Plugin Interface)
        ├── US-016 (AWS Plugin)
        ├── US-017 (GitHub Plugin)
        ├── US-018 (Slack Plugin)
        └── US-019 (Plugin Discovery)

US-007 (Anthropic) ──┐
US-008 (OpenAI)   ───┤── US-010 (Fallback Chain)
US-009 (Ollama)   ───┘

US-011 (Sanitizer) ── US-013 (Audit Logger)
US-012 (Keychain)  ── US-020 (Init Wizard)
US-011 (Sanitizer) ── US-014 (Pattern Detection)

US-016 + US-017 ──── US-026 (DryRun)
US-007 ──── US-028 (Schema Validation)
```

---

## Suggested Sprint Plan (4 Sprints × 2 Weeks)

| Sprint | Stories | Points | Focus |
|--------|---------|--------|-------|
| **Sprint 1** | US-001, US-005, US-011, US-012, US-015, US-007 | 28 | Core foundation: orchestrator skeleton, lock, security, plugin interface, Anthropic adapter |
| **Sprint 2** | US-002, US-004, US-006, US-008, US-009, US-016 | 39 | Execution: checkpointing, state machine, parameter resolution, OpenAI/Ollama, AWS plugin |
| **Sprint 3** | US-003, US-025, US-014, US-017, US-028, US-013 | 29 | Resilience: rollback, signal handler, secret detection, GitHub plugin, validation, audit |
| **Sprint 4** | US-010, US-019, US-020, US-021, US-022, US-026, US-027 | 32 | Polish: fallback chain, discovery, init wizard, plan review, progress, dryrun, crash recovery |
| **Post-Sprint** | US-018, US-023, US-024 | 13 | Nice-to-have: Slack plugin, headless mode, status command |
