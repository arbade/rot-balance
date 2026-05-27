# Phase 4: Product Requirements Document (PRD)

> pm-skills methodology: `/write-prd` with RICE scoring

---

## 1. Product Overview

**rot-balance** is an open-source, npm-installable, TypeScript-native AI orchestration framework. It enables developers to build multi-step AI agent workflows that span any LLM provider and any SaaS platform — with enterprise-grade transactional execution, automatic LIFO rollback, and zero-knowledge security. It is inspired by the BMAD methodology but operates as a standalone runtime framework with a plugin architecture.

**Distribution:** `npm install rot-balance` (CLI) or `npm install @rot-balance/core` (SDK)

---

## 2. Target Users

| Persona | Description | Primary Need |
|---------|------------|-------------|
| **Senior Backend Engineer** | TypeScript/Node.js developer building AI-powered features | Multi-model orchestration with type safety |
| **DevOps / Platform Engineer** | Manages CI/CD, infrastructure, credential rotation | Reliable multi-SaaS automation with rollback |
| **SRE** | On-call, incident response, automation | Transactional safety — no orphaned state during failures |
| **AI Application Developer** | Building agent-based products | Framework to compose agents without vendor lock-in |
| **Technical Lead / Architect** | Evaluating AI orchestration tooling | Open-source, self-hosted, auditable, secure |

---

## 3. RICE Scoring Methodology

- **Reach** (1-10): How many users does this feature affect in the first quarter?
- **Impact** (0.5, 1, 2, 3): Minimal, Low, High, Massive
- **Confidence** (0.5, 0.8, 1.0): How sure are we this works?
- **Effort** (person-weeks): Engineering effort
- **RICE = (Reach × Impact × Confidence) / Effort**

---

## 4. MVP Features (v1.0)

### FR-001: Plugin Registry & Loader
| Attribute | Value |
|-----------|-------|
| **Description** | Dynamic plugin system that discovers, loads, validates, and manages lifecycle of `@rot-balance/plugin-*` packages |
| **Acceptance Criteria** | **Given** a workflow references plugin "aws", **When** the orchestrator initializes, **Then** it loads `@rot-balance/plugin-aws` from node_modules, validates it implements the Plugin interface, and calls `initialize()` |
| | **Given** a plugin is not installed, **When** the orchestrator tries to load it, **Then** it shows the exact `npm install` command needed |
| | **Given** a plugin throws during `initialize()`, **When** loading fails, **Then** execution is blocked and error is reported with plugin name and version |
| **Reach** | 10 (every user needs plugins) |
| **Impact** | 3 (Massive — core extensibility mechanism) |
| **Confidence** | 1.0 |
| **Effort** | 2 weeks |
| **RICE** | **15.0** |
| **Priority** | **P0** |

### FR-002: AI Engine Abstraction Layer
| Attribute | Value |
|-----------|-------|
| **Description** | Unified interface for AI model interaction with adapter pattern. Ships with Anthropic adapter; OpenAI/Ollama as separate packages |
| **Acceptance Criteria** | **Given** workflow config specifies `engine: anthropic`, **When** the orchestrator needs AI reasoning, **Then** it routes through the Anthropic adapter using structured output (tool_use) |
| | **Given** workflow defines a fallback chain (Claude → GPT → Ollama), **When** primary engine fails, **Then** the next engine is tried automatically within 5 seconds |
| | **Given** all engines fail, **When** no fallback succeeds, **Then** the system uses a deterministic template if available, or aborts with per-engine diagnostics |
| **Reach** | 10 |
| **Impact** | 3 |
| **Confidence** | 0.8 |
| **Effort** | 3 weeks |
| **RICE** | **8.0** |
| **Priority** | **P0** |

### FR-003: Transactional Execution Engine
| Attribute | Value |
|-----------|-------|
| **Description** | State machine that executes workflow steps atomically with fsync checkpointing after every step. Supports pause, resume, and re-entry |
| **Acceptance Criteria** | **Given** a 5-step workflow, **When** step 3 fails, **Then** the state file shows steps 1-2 as "completed", step 3 as "failed", steps 4-5 as "pending" |
| | **Given** a running execution, **When** the process crashes unexpectedly, **Then** on next invocation, state.json enables informed recovery (resume or rollback) |
| | **Given** step N completes, **When** checkpoint is written, **Then** it is flushed to disk via fsync before step N+1 begins |
| **Reach** | 9 |
| **Impact** | 3 |
| **Confidence** | 1.0 |
| **Effort** | 3 weeks |
| **RICE** | **9.0** |
| **Priority** | **P0** |

### FR-004: LIFO Rollback Engine
| Attribute | Value |
|-----------|-------|
| **Description** | When any step fails, automatically undo all completed steps in reverse (Last-In-First-Out) order |
| **Acceptance Criteria** | **Given** steps 1, 2, 3 completed and step 4 fails, **When** rollback triggers, **Then** undo runs in order: 3 → 2 → 1 |
| | **Given** undo for step 2 fails during rollback, **When** error occurs, **Then** rollback continues to step 1 (never halts), reports partial failure |
| | **Given** a step is marked as irreversible, **When** rollback runs, **Then** that step is skipped with a warning in the report |
| **Reach** | 9 |
| **Impact** | 3 |
| **Confidence** | 1.0 |
| **Effort** | 2 weeks |
| **RICE** | **13.5** |
| **Priority** | **P0** |

### FR-005: Zero-Knowledge Security Layer
| Attribute | Value |
|-----------|-------|
| **Description** | Multi-layer defense ensuring no plaintext secrets are ever sent to AI engines, logged, or written to state files |
| **Acceptance Criteria** | **Given** a plugin returns credential metadata, **When** data is prepared for AI, **Then** MetadataSanitizer removes all values matching secret patterns (AWS keys, tokens, high-entropy strings) |
| | **Given** the sanitizer detects a potential secret in an outgoing AI payload, **When** the pattern matches, **Then** execution halts immediately and the payload is NOT sent |
| | **Given** a workflow execution completes, **When** state.json and audit.log are inspected, **Then** zero plaintext secrets exist in either file |
| **Reach** | 8 |
| **Impact** | 3 |
| **Confidence** | 0.8 |
| **Effort** | 2 weeks |
| **RICE** | **9.6** |
| **Priority** | **P0** |

### FR-006: CLI Interface
| Attribute | Value |
|-----------|-------|
| **Description** | `rot-balance` CLI with commands: init, discover, plan, apply, status, rollback. Interactive prompts, progress spinners, colored output |
| **Acceptance Criteria** | **Given** user runs `rot-balance init`, **When** the wizard completes, **Then** config is saved to `~/.rot-balance/config.json` with secrets in OS keychain |
| | **Given** user runs `rot-balance apply --dry-run`, **When** pre-flight checks complete, **Then** permissions are displayed in a formatted table with pass/fail indicators |
| | **Given** headless mode (`--non-interactive --json`), **When** any command runs, **Then** output is valid JSON on stdout with exit codes for CI/CD |
| **Reach** | 10 |
| **Impact** | 2 |
| **Confidence** | 1.0 |
| **Effort** | 2 weeks |
| **RICE** | **10.0** |
| **Priority** | **P0** |

### FR-007: File-Based Concurrency Lock
| Attribute | Value |
|-----------|-------|
| **Description** | Prevent concurrent workflow execution in the same workspace using OS-level file locking with PID tracking and stale lock detection |
| **Acceptance Criteria** | **Given** rot-balance is running, **When** a second instance starts in the same directory, **Then** it fails immediately with "Another instance running (PID X)" |
| | **Given** a lock file exists but the PID is dead, **When** a new instance starts, **Then** it detects the stale lock and prompts for resolution |
| **Reach** | 7 |
| **Impact** | 2 |
| **Confidence** | 1.0 |
| **Effort** | 0.5 weeks |
| **RICE** | **28.0** |
| **Priority** | **P0** |

### FR-008: Signal Handler (Graceful Shutdown)
| Attribute | Value |
|-----------|-------|
| **Description** | Intercept SIGINT/SIGTERM, allow in-flight request to complete (10s grace), then execute rollback before exit |
| **Acceptance Criteria** | **Given** step 2 is mid-flight and user presses Ctrl+C, **When** SIGINT is received, **Then** current HTTP request completes (up to 10s), then rollback executes, then process exits with code 130 |
| | **Given** user presses Ctrl+C twice within 3 seconds, **When** second SIGINT arrives, **Then** force exit with warning about potential inconsistent state |
| **Reach** | 7 |
| **Impact** | 2 |
| **Confidence** | 1.0 |
| **Effort** | 1 week |
| **RICE** | **14.0** |
| **Priority** | **P0** |

### FR-009: Schema Validation & Logical Sequence Check
| Attribute | Value |
|-----------|-------|
| **Description** | Validate AI-generated plans against JSON Schema and verify logical ordering (e.g., no DELETE before DEACTIVATE) |
| **Acceptance Criteria** | **Given** AI returns a plan with invalid JSON, **When** validation runs, **Then** the plan is rejected with specific parse error location |
| | **Given** AI returns a plan where step 3 is DELETE and step 4 is DEACTIVATE for the same resource, **When** logical check runs, **Then** the plan is rejected: "Cannot delete before deactivating" |
| | **Given** validation fails, **When** retry is attempted, **Then** the system re-prompts the AI with stricter constraints before falling back to templates |
| **Reach** | 8 |
| **Impact** | 2 |
| **Confidence** | 1.0 |
| **Effort** | 1.5 weeks |
| **RICE** | **10.7** |
| **Priority** | **P0** |

### FR-010: Pre-Flight DryRun Validator
| Attribute | Value |
|-----------|-------|
| **Description** | Before executing any workflow, validate permissions across all plugins and endpoints in the plan |
| **Acceptance Criteria** | **Given** a 4-step workflow, **When** dry-run executes, **Then** ALL 4 steps are permission-checked and results displayed in a single table |
| | **Given** step 3 lacks required permissions, **When** dry-run reports, **Then** the specific missing permission and remediation command are shown |
| | **Given** dry-run passes, **When** user confirms, **Then** actual execution proceeds |
| **Reach** | 7 |
| **Impact** | 2 |
| **Confidence** | 0.8 |
| **Effort** | 1.5 weeks |
| **RICE** | **7.5** |
| **Priority** | **P1** |

### FR-011: AWS IAM Plugin
| Attribute | Value |
|-----------|-------|
| **Description** | `@rot-balance/plugin-aws` — Discover IAM keys, create/deactivate/delete access keys with rollback functions |
| **Acceptance Criteria** | **Given** valid AWS credentials, **When** discover runs, **Then** all IAM user access keys are listed with key_id, age, status (no secret values) |
| | **Given** `create-access-key` action, **When** executed, **Then** new key is created AND the rollback function deletes it |
| | **Given** `deactivate-access-key` action, **When** executed, **Then** key is set to Inactive AND rollback reactivates it |
| **Reach** | 8 |
| **Impact** | 2 |
| **Confidence** | 1.0 |
| **Effort** | 2 weeks |
| **RICE** | **8.0** |
| **Priority** | **P0** |

### FR-012: GitHub Plugin
| Attribute | Value |
|-----------|-------|
| **Description** | `@rot-balance/plugin-github` — Update repository/organization secrets, trigger workflows, with rollback |
| **Acceptance Criteria** | **Given** valid GitHub token, **When** `update-secret` action runs, **Then** repo secret is updated AND rollback restores original value |
| | **Given** the GitHub API returns 503, **When** action fails, **Then** error is propagated to execution engine for rollback handling |
| **Reach** | 8 |
| **Impact** | 2 |
| **Confidence** | 1.0 |
| **Effort** | 1.5 weeks |
| **RICE** | **10.7** |
| **Priority** | **P0** |

### FR-013: Anthropic AI Adapter
| Attribute | Value |
|-----------|-------|
| **Description** | `@rot-balance/ai-anthropic` — Claude integration with structured output via tool_use, prompt caching support |
| **Acceptance Criteria** | **Given** valid Anthropic API key, **When** `generate()` is called with a schema, **Then** Claude returns a structured JSON response matching the schema |
| | **Given** Claude returns conversational text instead of structured output, **When** response is parsed, **Then** the adapter retries once with enforced tool_use, then fails with clear error |
| **Reach** | 8 |
| **Impact** | 2 |
| **Confidence** | 1.0 |
| **Effort** | 1.5 weeks |
| **RICE** | **10.7** |
| **Priority** | **P0** |

### FR-014: Workflow Definition System (YAML + Builder)
| Attribute | Value |
|-----------|-------|
| **Description** | Define workflows via YAML files or TypeScript WorkflowBuilder API. Support parameter references, conditionals, agent personas |
| **Acceptance Criteria** | **Given** a valid YAML workflow file, **When** parsed, **Then** it produces the same WorkflowDefinition as the equivalent Builder API code |
| | **Given** a step references output from step N, **When** step N completes, **Then** the referenced value is correctly injected into the dependent step's parameters |
| **Reach** | 9 |
| **Impact** | 2 |
| **Confidence** | 0.8 |
| **Effort** | 2 weeks |
| **RICE** | **7.2** |
| **Priority** | **P0** |

---

## 5. MVP Priority Matrix (Sorted by RICE)

| Rank | Feature | RICE | Priority | Effort |
|------|---------|------|----------|--------|
| 1 | FR-007: Concurrency Lock | 28.0 | P0 | 0.5w |
| 2 | FR-001: Plugin Registry | 15.0 | P0 | 2w |
| 3 | FR-008: Signal Handler | 14.0 | P0 | 1w |
| 4 | FR-004: LIFO Rollback | 13.5 | P0 | 2w |
| 5 | FR-009: Schema Validation | 10.7 | P0 | 1.5w |
| 6 | FR-012: GitHub Plugin | 10.7 | P0 | 1.5w |
| 7 | FR-013: Anthropic Adapter | 10.7 | P0 | 1.5w |
| 8 | FR-006: CLI Interface | 10.0 | P0 | 2w |
| 9 | FR-005: Security Layer | 9.6 | P0 | 2w |
| 10 | FR-003: Execution Engine | 9.0 | P0 | 3w |
| 11 | FR-002: AI Engine Abstraction | 8.0 | P0 | 3w |
| 12 | FR-011: AWS Plugin | 8.0 | P0 | 2w |
| 13 | FR-010: DryRun Validator | 7.5 | P1 | 1.5w |
| 14 | FR-014: Workflow Definitions | 7.2 | P0 | 2w |

**Total MVP Effort: ~27 person-weeks (1 engineer: ~7 months, 2 engineers: ~3.5 months)**

---

## 6. Post-MVP Features

| ID | Feature | Reach | Impact | Conf | Effort | RICE | Priority |
|----|---------|-------|--------|------|--------|------|----------|
| PMV-001 | OpenAI AI Adapter (`@rot-balance/ai-openai`) | 8 | 2 | 1.0 | 1w | 16.0 | P1 |
| PMV-002 | Ollama AI Adapter (`@rot-balance/ai-ollama`) | 5 | 2 | 1.0 | 1w | 10.0 | P1 |
| PMV-003 | Slack Plugin (`@rot-balance/plugin-slack`) | 7 | 2 | 0.8 | 1.5w | 7.5 | P1 |
| PMV-004 | Jira Plugin (`@rot-balance/plugin-jira`) | 5 | 1 | 0.8 | 1.5w | 2.7 | P2 |
| PMV-005 | Linear Plugin (`@rot-balance/plugin-linear`) | 4 | 1 | 0.8 | 1w | 3.2 | P2 |
| PMV-006 | GCP IAM Plugin (`@rot-balance/plugin-gcp`) | 6 | 2 | 0.8 | 2w | 4.8 | P1 |
| PMV-007 | Azure Plugin (`@rot-balance/plugin-azure`) | 5 | 2 | 0.8 | 2w | 4.0 | P2 |
| PMV-008 | Kubernetes Secrets Plugin | 6 | 2 | 0.8 | 2w | 4.8 | P1 |
| PMV-009 | AWS Bedrock AI Adapter | 4 | 1 | 0.8 | 1w | 3.2 | P2 |
| PMV-010 | Google AI Adapter (Gemini) | 5 | 1 | 0.8 | 1w | 4.0 | P2 |
| PMV-011 | Partial Re-Entry (resume from failed step) | 6 | 2 | 0.5 | 2w | 3.0 | P1 |
| PMV-012 | Headless CI/CD Mode (JSON output, exit codes) | 7 | 2 | 1.0 | 1w | 14.0 | P1 |
| PMV-013 | Multi-Workflow Orchestration | 4 | 2 | 0.5 | 3w | 1.3 | P2 |
| PMV-014 | Async Approval Workflows (Slack/Teams) | 3 | 1 | 0.5 | 3w | 0.5 | P3 |
| PMV-015 | Web Dashboard (execution visualization) | 4 | 2 | 0.5 | 6w | 0.7 | P3 |
| PMV-016 | MCP Protocol Support | 5 | 2 | 0.8 | 2w | 4.0 | P2 |
| PMV-017 | Custom Plugin SDK (community plugins) | 6 | 3 | 0.8 | 2w | 7.2 | P1 |

---

## 7. Non-Functional Requirements

| Category | Requirement | Target |
|----------|------------|--------|
| **Performance** | Discovery scan (single AWS account) | < 10 seconds |
| **Performance** | AI plan generation latency | < 30 seconds |
| **Performance** | Full rotation (4-step AWS+GitHub) | < 60 seconds |
| **Performance** | CLI startup time | < 500ms |
| **Security** | Plaintext secrets in AI payloads | Zero (0) |
| **Security** | Plaintext secrets in state/logs | Zero (0) |
| **Security** | TLS enforcement for all API calls | Mandatory |
| **Security** | Dependency vulnerability scan | Weekly via `npm audit` in CI |
| **Quality** | Unit test coverage (core packages) | >= 90% |
| **Quality** | Integration test coverage | >= 80% |
| **Quality** | Rollback engine test coverage | 100% |
| **Quality** | Sad path coverage (documented scenarios) | 100% (all 10 scenarios) |
| **Compatibility** | Node.js versions | 20 LTS, 22 LTS |
| **Compatibility** | OS support | macOS (arm64/x64), Linux (x64/arm64), Windows (x64) |
| **Compatibility** | Package format | ESM + CJS dual output |
| **Size** | Core package install size | < 5 MB |
| **Documentation** | API documentation coverage | 100% of public exports |

---

## 8. Risks & Mitigations

| ID | Risk | Likelihood | Impact | Mitigation |
|----|------|-----------|--------|-----------|
| R-01 | AI generates invalid/dangerous plans | Medium | Critical | Schema validation + logical sequence check + template fallback + human approval gate |
| R-02 | Rollback fails, leaving orphaned resources | Low | Critical | LIFO engine continues on individual undo failure; state file tracks orphans; manual remediation commands provided |
| R-03 | Secret leakage through AI payload | Very Low | Critical | Three-layer defense: type system (SanitizedResource), MetadataSanitizer regex+entropy, pre-transmission audit |
| R-04 | Plugin ecosystem doesn't grow | Medium | High | Ship with 2 quality plugins (AWS+GitHub), comprehensive Plugin SDK docs, example plugin template, community bounties |
| R-05 | TypeScript devs prefer Python AI frameworks | Medium | High | Superior DX, type safety, npm native, zero Python friction — target the underserved TS audience specifically |
| R-06 | LangChain.js improves and closes the gap | Medium | Medium | Compete on simplicity and transactional safety — features LangChain won't add (rollback is architectural) |
| R-07 | Process crash during rollback corrupts state | Low | High | Each rollback step checkpointed individually; `rot-balance status` enables manual recovery |
| R-08 | npm supply chain attack on plugins | Low | Critical | Publish under `@rot-balance` org scope; require 2FA; lockfile integrity checks; plugin signature verification |
