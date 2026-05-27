# Product Requirements Document: rot-balance (bmad-rot)

**Version:** 1.0.0-MVP
**Date:** 2026-05-21
**Author:** Platform Engineering
**Status:** Draft

---

## Table of Contents

1. [Product Overview](#1-product-overview)
2. [Target Users](#2-target-users)
3. [Core Features (MVP)](#3-core-features-mvp)
4. [Post-MVP Features](#4-post-mvp-features)
5. [Non-Functional Requirements](#5-non-functional-requirements)
6. [Success Metrics](#6-success-metrics)
7. [Risks and Mitigations](#7-risks-and-mitigations)

---

## 1. Product Overview

rot-balance is an AI-driven enterprise key rotation CLI tool written in Go that automates the discovery, planning, and execution of credential rotation across cloud providers and secret consumers. The tool operates through four core commands -- `init`, `discover`, `plan`, and `apply` -- providing a structured, auditable pipeline for rotating secrets at scale. For its MVP, rot-balance targets AWS IAM access keys as the credential provider and GitHub Secrets as the consumer, with AI-powered plan generation available through Anthropic, OpenAI, or Ollama engines. The tool emphasizes safety through transactional execution, LIFO rollback, graceful shutdown handling, and a deterministic template fallback mode that operates without any AI dependency.

---

## 2. Target Users

| Persona | Role Description | Primary Pain Point | Key Expectation |
|---|---|---|---|
| **DevOps Engineers** | Manage CI/CD pipelines and deployment infrastructure. Frequently create and distribute service credentials across multiple systems. | Manual key rotation is tedious, error-prone, and often deferred past compliance windows. | A single CLI command that discovers stale keys and rotates them end-to-end with zero downtime. |
| **Platform Teams** | Build and maintain internal developer platforms, tooling, and shared infrastructure services. | No unified interface to enforce rotation policies across heterogeneous secret stores. | Extensible provider/consumer architecture that integrates into existing platform automation. |
| **Security Teams** | Define and enforce credential hygiene policies, audit access, and respond to key compromise events. | Limited visibility into credential age, propagation scope, and rotation history. | Deterministic, auditable rotation plans with dry-run validation and full rollback capability. |
| **Site Reliability Engineers (SREs)** | Ensure system availability and respond to incidents, including credential-related outages. | Emergency rotations during incidents are high-stress, manual procedures with rollback risk. | Transactional execution with automatic rollback and graceful signal handling under pressure. |

---

## 3. Core Features (MVP)

### RICE Scoring Methodology

Each feature is scored using the RICE framework:

- **Reach (R):** How many target users or workflows does this feature affect per quarter? Scale 1--10.
- **Impact (I):** How significantly does it move the needle for each affected user? Scale: 3 = Massive, 2 = High, 1 = Medium.
- **Confidence (C):** How confident are we in the Reach and Impact estimates? Scale: 1.0 = High, 0.8 = Medium, 0.5 = Low.
- **Effort (E):** Person-weeks required for implementation.
- **RICE Score:** (R x I x C) / E

Features are sorted by priority tier, then by descending RICE score within each tier.

---

### FR-001: Interactive Init Wizard with OS Keychain Integration

| Attribute | Value |
|---|---|
| **Feature ID** | FR-001 |
| **Priority** | P0 |
| **Reach** | 10 |
| **Impact** | 2 |
| **Confidence** | 0.8 |
| **Effort** | 2.0 person-weeks |
| **RICE Score** | 8.0 |

**Description:**
An interactive `init` command that guides users through first-time configuration, collecting provider credentials, consumer targets, and AI engine preferences. Credentials are persisted to the OS-native keychain (macOS Keychain, Linux libsecret/kwallet, Windows Credential Manager) rather than plaintext config files. Non-sensitive configuration is written to a `.rot-balance.yaml` project file.

**Acceptance Criteria:**

- **Given** a user runs `rot-balance init` for the first time in a directory,
  **When** the wizard completes,
  **Then** a `.rot-balance.yaml` file is created with non-sensitive settings and all secrets are stored in the OS keychain under a namespaced key.

- **Given** a user runs `rot-balance init` in a directory that already contains `.rot-balance.yaml`,
  **When** prompted,
  **Then** the user can choose to overwrite, merge, or abort, and existing keychain entries are preserved unless explicitly replaced.

- **Given** the OS keychain is unavailable or access is denied,
  **When** the wizard attempts to store credentials,
  **Then** the tool exits with a clear error message indicating keychain requirements and does not fall back to plaintext storage.

---

### FR-002: AWS IAM Credential Discovery with Metadata Sanitization

| Attribute | Value |
|---|---|
| **Feature ID** | FR-002 |
| **Priority** | P0 |
| **Reach** | 9 |
| **Impact** | 3 |
| **Confidence** | 0.8 |
| **Effort** | 2.5 person-weeks |
| **RICE Score** | 8.64 |

**Description:**
The `discover` command enumerates AWS IAM access keys for configured users/roles, retrieving key age, status (Active/Inactive), last-used timestamps, and associated IAM policies. All metadata is sanitized before being passed to the AI engine -- account IDs are masked, ARNs are truncated, and no raw secret material is included in discovery output.

**Acceptance Criteria:**

- **Given** valid AWS credentials with `iam:ListAccessKeys`, `iam:GetAccessKeyLastUsed`, and `iam:ListUserPolicies` permissions,
  **When** the user runs `rot-balance discover`,
  **Then** the tool outputs a JSON manifest listing all access keys with age, status, last-used date, and associated policy names.

- **Given** discovery output is generated,
  **When** the manifest is serialized,
  **Then** all AWS account IDs are masked (e.g., `****7890`), full ARNs are reduced to resource names, and no secret key material appears in the output.

- **Given** the AWS credentials lack required IAM permissions,
  **When** discovery is attempted,
  **Then** the tool emits a structured error identifying each missing permission and exits with a non-zero code.

---

### FR-003: GitHub Secrets Consumer Mapping

| Attribute | Value |
|---|---|
| **Feature ID** | FR-003 |
| **Priority** | P0 |
| **Reach** | 8 |
| **Impact** | 3 |
| **Confidence** | 0.8 |
| **Effort** | 2.0 person-weeks |
| **RICE Score** | 9.6 |

**Description:**
Maps discovered AWS IAM keys to their corresponding GitHub repository or organization secrets. The mapping is defined in `.rot-balance.yaml` and validated against the GitHub API. The consumer module exposes a uniform interface so that additional consumers (Vault, K8s, etc.) can be added post-MVP without altering the core pipeline.

**Acceptance Criteria:**

- **Given** a mapping entry `aws-key-alias -> github:org/repo:SECRET_NAME` in configuration,
  **When** the consumer mapping is resolved,
  **Then** the tool confirms the target secret exists via the GitHub API and reports the repository, secret name, and last-updated timestamp.

- **Given** a mapped GitHub secret does not exist or the token lacks `repo` and `admin:org` scopes,
  **When** the mapping is validated,
  **Then** the tool reports each unresolvable mapping as a warning and blocks `plan` generation if any P0 target is unresolvable.

- **Given** multiple repositories reference the same AWS key,
  **When** the mapping is resolved,
  **Then** all consumer targets are grouped under a single rotation unit in the discovery manifest.

---

### FR-004: AI-Driven Rotation Plan Generation (Structured JSON Output)

| Attribute | Value |
|---|---|
| **Feature ID** | FR-004 |
| **Priority** | P0 |
| **Reach** | 9 |
| **Impact** | 3 |
| **Confidence** | 0.8 |
| **Effort** | 3.0 person-weeks |
| **RICE Score** | 7.2 |

**Description:**
The `plan` command sends sanitized discovery metadata to the configured AI engine, which returns a structured JSON rotation plan. The plan specifies the ordered sequence of operations: create new key, propagate to consumers, verify propagation, deactivate old key, delete old key. The AI engine is instructed via a system prompt to produce output conforming to a published JSON Schema.

**Acceptance Criteria:**

- **Given** a valid discovery manifest and a configured AI engine,
  **When** the user runs `rot-balance plan`,
  **Then** the tool outputs a JSON rotation plan conforming to the published `rotation-plan.schema.json` schema.

- **Given** the AI engine returns malformed or non-conforming JSON,
  **When** the response is parsed,
  **Then** the tool retries up to 2 times with an amended prompt, and if all retries fail, exits with a structured error and the raw AI response written to a debug log.

- **Given** the sanitized metadata is sent to the AI engine,
  **When** the request payload is constructed,
  **Then** no raw AWS secret key material, unmasked account IDs, or full ARNs are included in the payload.

---

### FR-005: JSON Schema Validation with Logical Sequence Verification

| Attribute | Value |
|---|---|
| **Feature ID** | FR-005 |
| **Priority** | P0 |
| **Reach** | 9 |
| **Impact** | 2 |
| **Confidence** | 1.0 |
| **Effort** | 1.5 person-weeks |
| **RICE Score** | 12.0 |

**Description:**
All AI-generated rotation plans are validated against a strict JSON Schema before execution. Beyond structural validation, the tool performs logical sequence verification: new key creation must precede consumer propagation, propagation must precede old key deactivation, and deactivation must precede deletion. Circular dependencies and duplicate operations are rejected.

**Acceptance Criteria:**

- **Given** a rotation plan is generated,
  **When** the plan is validated,
  **Then** it passes JSON Schema validation against `rotation-plan.schema.json` and all required fields are present with correct types.

- **Given** a plan where old key deletion is sequenced before consumer propagation,
  **When** logical verification runs,
  **Then** the tool rejects the plan with a specific error identifying the out-of-order operations.

- **Given** a plan containing duplicate operation IDs or circular step dependencies,
  **When** validation runs,
  **Then** the tool rejects the plan and reports the specific duplicates or cycles.

---

### FR-006: Transactional Execution Engine with fsync Checkpointing

| Attribute | Value |
|---|---|
| **Feature ID** | FR-006 |
| **Priority** | P0 |
| **Reach** | 8 |
| **Impact** | 3 |
| **Confidence** | 0.8 |
| **Effort** | 3.5 person-weeks |
| **RICE Score** | 5.49 |

**Description:**
The `apply` command executes the rotation plan step-by-step. After each step completes, the engine writes a checkpoint file to disk using `fsync` to ensure durability. The checkpoint records the completed step index, the operation type, timestamps, and any rollback data needed to reverse the step. If the process is interrupted, the next `apply` invocation detects the checkpoint and resumes or rolls back from the last durable state.

**Acceptance Criteria:**

- **Given** a validated rotation plan with N steps,
  **When** `apply` executes step K successfully,
  **Then** a checkpoint file at `.rot-balance/checkpoint.json` is written and fsynced before step K+1 begins, containing the completed step index, timestamp, and rollback payload.

- **Given** the process is terminated after step K is checkpointed but before step K+1 completes,
  **When** the user reruns `rot-balance apply`,
  **Then** execution resumes from step K+1 without re-executing completed steps.

- **Given** a step fails during execution,
  **When** the failure is detected,
  **Then** the engine halts forward progress, logs the failure, and invokes the rollback subsystem (FR-007) starting from the last successful checkpoint.

---

### FR-007: LIFO Rollback Subsystem

| Attribute | Value |
|---|---|
| **Feature ID** | FR-007 |
| **Priority** | P0 |
| **Reach** | 8 |
| **Impact** | 3 |
| **Confidence** | 0.8 |
| **Effort** | 2.5 person-weeks |
| **RICE Score** | 7.68 |

**Description:**
When a rotation step fails or the user requests a rollback, the subsystem reverses completed operations in last-in-first-out order. Each rollback action is derived from the rollback payload stored in the checkpoint. The subsystem handles partial failures during rollback itself, logging each step's rollback status and providing a final summary of the system state.

**Acceptance Criteria:**

- **Given** steps 1 through K have completed and step K+1 fails,
  **When** rollback is triggered,
  **Then** the subsystem reverses steps K, K-1, ..., 1 in strict LIFO order, and each reversal is checkpointed before proceeding.

- **Given** a rollback step itself fails (e.g., network error deleting the newly created key),
  **When** the rollback step is retried up to 3 times,
  **Then** if still failing, the subsystem logs the step as `ROLLBACK_FAILED`, continues with remaining rollback steps, and exits with a summary of all steps in `ROLLED_BACK` or `ROLLBACK_FAILED` state.

- **Given** the user runs `rot-balance apply --rollback`,
  **When** a checkpoint with completed steps exists,
  **Then** the subsystem performs a full LIFO rollback of all completed steps without executing further forward steps.

---

### FR-008: File-Based Concurrency Lock

| Attribute | Value |
|---|---|
| **Feature ID** | FR-008 |
| **Priority** | P1 |
| **Reach** | 6 |
| **Impact** | 2 |
| **Confidence** | 1.0 |
| **Effort** | 0.5 person-weeks |
| **RICE Score** | 24.0 |

**Description:**
Before executing `apply`, the engine acquires a file-based lock (`.rot-balance/lock`) using OS-level advisory locking (`flock` on Linux, `fcntl` on macOS). This prevents concurrent executions in the same project directory from corrupting checkpoint state or executing duplicate rotation operations.

**Acceptance Criteria:**

- **Given** an `apply` command is already running in the project directory,
  **When** a second `apply` is invoked,
  **Then** the second invocation detects the lock, reports which PID holds it, and exits with a non-zero code without modifying any state.

- **Given** a lock file exists but the owning process has terminated (stale lock),
  **When** a new `apply` is invoked,
  **Then** the tool detects the stale lock via PID liveness check, reclaims the lock, and proceeds with execution.

- **Given** the `apply` command completes (success, failure, or rollback),
  **When** the process exits,
  **Then** the lock file is released, including under panic and signal-handler paths.

---

### FR-009: SIGINT/SIGTERM Graceful Shutdown

| Attribute | Value |
|---|---|
| **Feature ID** | FR-009 |
| **Priority** | P0 |
| **Reach** | 8 |
| **Impact** | 2 |
| **Confidence** | 1.0 |
| **Effort** | 1.0 person-weeks |
| **RICE Score** | 16.0 |

**Description:**
The tool intercepts SIGINT and SIGTERM signals during `apply` execution. Upon receiving the first signal, it completes the currently executing step, writes a checkpoint, and exits cleanly. A second signal within 5 seconds forces immediate termination after a best-effort checkpoint write. The shutdown handler coordinates with the lock subsystem (FR-008) to release the file lock.

**Acceptance Criteria:**

- **Given** `apply` is executing step K,
  **When** SIGINT is received,
  **Then** step K runs to completion, a checkpoint is written, the lock is released, and the process exits with code 130.

- **Given** a first SIGINT has been received and the tool is completing step K,
  **When** a second SIGINT is received within 5 seconds,
  **Then** the tool performs a best-effort checkpoint write, releases the lock, and exits immediately with code 130.

- **Given** `apply` is executing step K,
  **When** SIGTERM is received,
  **Then** the behavior is identical to SIGINT handling (complete current step, checkpoint, release lock, exit).

---

### FR-010: Pre-Flight DryRun Permission Validation

| Attribute | Value |
|---|---|
| **Feature ID** | FR-010 |
| **Priority** | P0 |
| **Reach** | 9 |
| **Impact** | 2 |
| **Confidence** | 1.0 |
| **Effort** | 1.5 person-weeks |
| **RICE Score** | 12.0 |

**Description:**
Before executing any mutation, the `apply` command runs a dry-run pre-flight check that validates all required permissions on both the provider (AWS IAM) and consumer (GitHub) sides. The check uses read-only API calls (e.g., `iam:SimulatePrincipalPolicy`, GitHub token scope inspection) to confirm the tool has sufficient privileges to complete every step in the plan.

**Acceptance Criteria:**

- **Given** a validated rotation plan,
  **When** the user runs `rot-balance apply` or `rot-balance apply --dry-run`,
  **Then** the tool validates all required AWS IAM permissions via `SimulatePrincipalPolicy` and confirms the GitHub token has the required scopes before any mutation occurs.

- **Given** the pre-flight check identifies missing permissions,
  **When** the check completes,
  **Then** the tool outputs a structured report listing each missing permission, the affected plan step, and a remediation hint, then exits with a non-zero code.

- **Given** all permissions are confirmed,
  **When** the dry-run completes,
  **Then** the tool outputs a confirmation summary and, if `--dry-run` was not specified, proceeds to execution.

---

### FR-011: Deterministic Template Fallback (--template Mode)

| Attribute | Value |
|---|---|
| **Feature ID** | FR-011 |
| **Priority** | P1 |
| **Reach** | 7 |
| **Impact** | 2 |
| **Confidence** | 1.0 |
| **Effort** | 1.5 person-weeks |
| **RICE Score** | 9.33 |

**Description:**
When invoked with `--template`, the `plan` command bypasses the AI engine entirely and generates a rotation plan from a built-in deterministic template. The template follows the canonical rotation sequence (create, propagate, verify, deactivate, delete) and requires no network calls to AI providers. This mode ensures the tool remains functional in air-gapped environments, during AI provider outages, or when deterministic behavior is required for compliance.

**Acceptance Criteria:**

- **Given** the user runs `rot-balance plan --template`,
  **When** the plan is generated,
  **Then** no network calls are made to any AI provider, and the output plan conforms to the same `rotation-plan.schema.json` schema as AI-generated plans.

- **Given** the AI engine is unreachable and `--template` is not specified,
  **When** the plan command fails after retries,
  **Then** the tool suggests `--template` as a fallback in its error message.

- **Given** a template-generated plan,
  **When** it is passed to `apply`,
  **Then** it is executed identically to an AI-generated plan with no behavioral differences in the execution engine.

---

### FR-012: Multi-AI Engine Support (Anthropic, OpenAI, Ollama)

| Attribute | Value |
|---|---|
| **Feature ID** | FR-012 |
| **Priority** | P1 |
| **Reach** | 7 |
| **Impact** | 2 |
| **Confidence** | 0.8 |
| **Effort** | 2.5 person-weeks |
| **RICE Score** | 4.48 |

**Description:**
The AI engine layer supports three providers for plan generation: Anthropic (Claude), OpenAI (GPT), and Ollama (local models). The engine is selected via configuration or the `--engine` flag. Each provider adapter normalizes the sanitized discovery metadata into the provider's expected prompt format and parses the response into the common rotation plan schema. Provider-specific retry logic, rate limit handling, and error classification are encapsulated within each adapter.

**Acceptance Criteria:**

- **Given** the user configures `engine: anthropic` in `.rot-balance.yaml`,
  **When** `rot-balance plan` is invoked,
  **Then** the tool sends the sanitized metadata to the Anthropic API and parses the response into a valid rotation plan.

- **Given** the user runs `rot-balance plan --engine ollama`,
  **When** the Ollama server is running locally,
  **Then** the tool communicates with the local Ollama instance and produces a plan identical in schema to Anthropic/OpenAI plans.

- **Given** the configured AI engine returns a rate-limit error (HTTP 429),
  **When** the adapter handles the error,
  **Then** it retries with exponential backoff (base 2s, max 3 retries) and logs each retry attempt.

---

### MVP Feature Priority Summary

| Feature ID | Feature | Priority | RICE Score |
|---|---|---|---|
| FR-008 | File-Based Concurrency Lock | P1 | 24.0 |
| FR-009 | SIGINT/SIGTERM Graceful Shutdown | P0 | 16.0 |
| FR-005 | JSON Schema Validation | P0 | 12.0 |
| FR-010 | Pre-Flight DryRun Validation | P0 | 12.0 |
| FR-003 | GitHub Secrets Consumer Mapping | P0 | 9.6 |
| FR-011 | Deterministic Template Fallback | P1 | 9.33 |
| FR-002 | AWS IAM Credential Discovery | P0 | 8.64 |
| FR-001 | Interactive Init Wizard | P0 | 8.0 |
| FR-007 | LIFO Rollback Subsystem | P0 | 7.68 |
| FR-004 | AI-Driven Rotation Plan Generation | P0 | 7.2 |
| FR-006 | Transactional Execution Engine | P0 | 5.49 |
| FR-012 | Multi-AI Engine Support | P1 | 4.48 |

---

## 4. Post-MVP Features

Each post-MVP feature is scored with RICE to inform roadmap sequencing. Effort estimates assume the extensible provider/consumer architecture from MVP is in place.

### PMV-001: GCP IAM Service Account Keys

| Attribute | Value |
|---|---|
| **Feature ID** | PMV-001 |
| **Priority** | P1 |
| **Reach** | 7 |
| **Impact** | 3 |
| **Confidence** | 0.8 |
| **Effort** | 3.0 person-weeks |
| **RICE Score** | 5.6 |

**Description:** Add GCP IAM as a credential provider, supporting service account key enumeration, rotation, and deletion via the GCP IAM Admin API.

---

### PMV-002: Azure AD Service Principals

| Attribute | Value |
|---|---|
| **Feature ID** | PMV-002 |
| **Priority** | P1 |
| **Reach** | 6 |
| **Impact** | 3 |
| **Confidence** | 0.8 |
| **Effort** | 3.5 person-weeks |
| **RICE Score** | 4.11 |

**Description:** Add Azure AD as a credential provider, supporting service principal client secret and certificate rotation via Microsoft Graph API.

---

### PMV-003: HashiCorp Vault Consumer

| Attribute | Value |
|---|---|
| **Feature ID** | PMV-003 |
| **Priority** | P1 |
| **Reach** | 6 |
| **Impact** | 2 |
| **Confidence** | 0.8 |
| **Effort** | 2.0 person-weeks |
| **RICE Score** | 4.8 |

**Description:** Add HashiCorp Vault as a secret consumer, supporting KV v2 secret updates with version tracking. The consumer writes rotated credentials to specified Vault paths and verifies the write via a read-back check.

---

### PMV-004: Kubernetes Secrets Consumer

| Attribute | Value |
|---|---|
| **Feature ID** | PMV-004 |
| **Priority** | P1 |
| **Reach** | 7 |
| **Impact** | 2 |
| **Confidence** | 0.8 |
| **Effort** | 2.0 person-weeks |
| **RICE Score** | 5.6 |

**Description:** Add Kubernetes Secrets as a consumer, supporting Secret object updates with optional pod rollout restart triggers via the Kubernetes API.

---

### PMV-005: AWS Secrets Manager Consumer

| Attribute | Value |
|---|---|
| **Feature ID** | PMV-005 |
| **Priority** | P1 |
| **Reach** | 7 |
| **Impact** | 2 |
| **Confidence** | 0.8 |
| **Effort** | 1.5 person-weeks |
| **RICE Score** | 7.47 |

**Description:** Add AWS Secrets Manager as a consumer, supporting secret version updates with automatic staging label management.

---

### PMV-006: GitLab CI/CD Variables Consumer

| Attribute | Value |
|---|---|
| **Feature ID** | PMV-006 |
| **Priority** | P2 |
| **Reach** | 5 |
| **Impact** | 2 |
| **Confidence** | 0.8 |
| **Effort** | 1.5 person-weeks |
| **RICE Score** | 5.33 |

**Description:** Add GitLab CI/CD Variables as a consumer at project and group scope, supporting both variable update and environment-scoped variable targeting.

---

### PMV-007: Partial Re-Entry After Failed Rotation

| Attribute | Value |
|---|---|
| **Feature ID** | PMV-007 |
| **Priority** | P1 |
| **Reach** | 8 |
| **Impact** | 2 |
| **Confidence** | 0.5 |
| **Effort** | 3.0 person-weeks |
| **RICE Score** | 2.67 |

**Description:** Enable resumption of a partially failed rotation from the exact point of failure, rather than requiring a full rollback and restart. The engine reconciles checkpoint state against live provider/consumer state to determine the safest re-entry point.

---

### PMV-008: Headless CI/CD Mode

| Attribute | Value |
|---|---|
| **Feature ID** | PMV-008 |
| **Priority** | P1 |
| **Reach** | 8 |
| **Impact** | 2 |
| **Confidence** | 0.8 |
| **Effort** | 1.5 person-weeks |
| **RICE Score** | 8.53 |

**Description:** A non-interactive mode (`--headless` or `ROT_BALANCE_HEADLESS=1`) that accepts all configuration via environment variables and flags, produces machine-readable JSON output, and exits with semantic exit codes. Designed for integration into GitHub Actions, GitLab CI, Jenkins, and similar automation.

---

### PMV-009: Multi-Account Orchestration

| Attribute | Value |
|---|---|
| **Feature ID** | PMV-009 |
| **Priority** | P2 |
| **Reach** | 5 |
| **Impact** | 3 |
| **Confidence** | 0.5 |
| **Effort** | 4.0 person-weeks |
| **RICE Score** | 1.88 |

**Description:** Orchestrate rotation across multiple AWS accounts (and, post-MVP, GCP projects and Azure subscriptions) from a single invocation, using an assumed-role chain or federated identity. Plans are generated per account and executed with cross-account dependency awareness.

---

### PMV-010: Async Approval Workflows (Slack/Teams)

| Attribute | Value |
|---|---|
| **Feature ID** | PMV-010 |
| **Priority** | P2 |
| **Reach** | 4 |
| **Impact** | 2 |
| **Confidence** | 0.5 |
| **Effort** | 4.0 person-weeks |
| **RICE Score** | 1.0 |

**Description:** After plan generation, post a formatted summary to a Slack or Microsoft Teams channel and wait for an authorized approver to react (e.g., thumbs-up emoji or `/approve` command) before proceeding to `apply`. Supports timeout-based auto-rejection and audit logging of the approver identity.

---

### Post-MVP Priority Summary

| Feature ID | Feature | Priority | RICE Score |
|---|---|---|---|
| PMV-008 | Headless CI/CD Mode | P1 | 8.53 |
| PMV-005 | AWS Secrets Manager Consumer | P1 | 7.47 |
| PMV-001 | GCP IAM Service Account Keys | P1 | 5.6 |
| PMV-004 | Kubernetes Secrets Consumer | P1 | 5.6 |
| PMV-006 | GitLab CI/CD Variables Consumer | P2 | 5.33 |
| PMV-003 | HashiCorp Vault Consumer | P1 | 4.8 |
| PMV-002 | Azure AD Service Principals | P1 | 4.11 |
| PMV-007 | Partial Re-Entry After Failed Rotation | P1 | 2.67 |
| PMV-009 | Multi-Account Orchestration | P2 | 1.88 |
| PMV-010 | Async Approval Workflows (Slack/Teams) | P2 | 1.0 |

---

## 5. Non-Functional Requirements

### 5.1 Performance

| Metric | Target | Measurement Method |
|---|---|---|
| `discover` command latency | < 10 seconds for up to 50 IAM users | Wall-clock time from invocation to manifest output |
| `plan` command latency (AI) | < 30 seconds for a 10-key rotation plan | Wall-clock time including AI round-trip |
| `plan` command latency (template) | < 1 second for any plan size | Wall-clock time, no network dependency |
| `apply` checkpoint write latency | < 50 ms per fsync'd checkpoint | Measured from step completion to fsync return |
| CLI startup time | < 200 ms to first interactive prompt | Cold start, no cached state |
| Memory usage | < 128 MB resident for a 100-key rotation | Measured via `ps` RSS during `apply` |

### 5.2 Security

| Constraint | Description |
|---|---|
| No plaintext secrets on disk | All credentials stored in OS keychain. Checkpoint files contain rollback payloads with masked key IDs only, never secret key material. |
| Metadata sanitization | Account IDs masked, ARNs truncated, and no secret material included in any AI engine request payload. |
| TLS enforcement | All outbound API calls (AWS, GitHub, AI providers) use TLS 1.2 or higher. Certificate verification is mandatory; no `--insecure` flag. |
| Least-privilege documentation | Each provider/consumer documents the minimum IAM policy or token scope required. The `init` wizard validates against these minima. |
| Dependency supply chain | Go modules pinned by hash in `go.sum`. CI runs `govulncheck` on every commit. No CGo dependencies in MVP. |
| Audit trail | Every `apply` execution produces a timestamped, append-only log file at `.rot-balance/audit.log` recording all operations, outcomes, and actor identity. |
| Secret zeroing | In-memory secret material is zeroed after use via explicit memory overwrite before garbage collection. |

### 5.3 Reliability

| Constraint | Description |
|---|---|
| Idempotent operations | Re-running `apply` with an existing checkpoint resumes or rolls back without creating duplicate keys or orphaned secrets. |
| Crash recovery | Any unclean termination (SIGKILL, OOM, power loss) leaves the system in a state recoverable by the next `apply` invocation. |
| Rollback coverage | Every forward operation has a corresponding inverse operation. If an inverse is impossible (e.g., key already deleted by external actor), the rollback step logs `ROLLBACK_SKIPPED` with context. |

### 5.4 Compatibility

| Constraint | Description |
|---|---|
| Go version | Go 1.22 or later |
| OS support | Linux (amd64, arm64), macOS (amd64, arm64), Windows (amd64) |
| AWS SDK | AWS SDK for Go v2 |
| GitHub API | GitHub REST API v3 and GraphQL API v4 |
| Configuration | YAML configuration with JSON Schema validation for `.rot-balance.yaml` |

### 5.5 Test Coverage

| Category | Target | Notes |
|---|---|---|
| Unit test coverage | >= 80% line coverage across all packages | Measured via `go test -cover` |
| Integration test coverage | 100% of provider/consumer API interactions | Using recorded HTTP fixtures (`go-vcr` or equivalent) |
| End-to-end test coverage | All four core commands (`init`, `discover`, `plan`, `apply`) | Run against LocalStack (AWS) and a test GitHub org |
| Rollback test coverage | Every forward step has a corresponding rollback test | Including partial-failure scenarios |
| Fuzz testing | JSON Schema validator and plan parser | Using Go's built-in `testing.F` fuzzer |
| Mutation testing | >= 70% mutation score on core engine package | Using `go-mutesting` or equivalent |

---

## 6. Success Metrics

### 6.1 Launch Criteria (Must Pass Before GA)

| Metric | Target | Measurement |
|---|---|---|
| End-to-end rotation success rate | >= 95% on 100 consecutive test rotations against LocalStack + test GitHub org | Automated test suite |
| Rollback success rate | 100% of triggered rollbacks restore pre-rotation state | Automated rollback test suite |
| Mean rotation time (10 keys) | < 120 seconds end-to-end | Wall-clock, including AI plan generation |
| Checkpoint recovery rate | 100% of simulated crash scenarios resume correctly | Kill -9 during each step, verify resume |
| Zero secret leakage | 0 instances of unmasked secrets in logs, AI payloads, or checkpoint files | Automated grep + manual audit |
| CLI binary size | < 30 MB (statically linked) | `ls -la` on release binary |
| Zero high/critical CVEs | 0 known high/critical vulnerabilities in dependency tree | `govulncheck` + `trivy` scan |

### 6.2 Post-Launch Success Metrics (30/60/90 Days)

| Metric | 30-Day Target | 60-Day Target | 90-Day Target |
|---|---|---|---|
| Active installations (unique CLI telemetry opt-ins) | 50 | 200 | 500 |
| Keys rotated successfully | 500 | 5,000 | 20,000 |
| Rollback invocation rate | < 10% of rotations | < 5% of rotations | < 3% of rotations |
| Mean time between manual interventions | > 7 days | > 14 days | > 30 days |
| GitHub stars | 100 | 300 | 750 |
| Community-contributed providers/consumers | 0 | 1 | 3 |

---

## 7. Risks and Mitigations

### R-001: AI Engine Produces Unsafe Rotation Sequence

| Attribute | Detail |
|---|---|
| **Likelihood** | Medium |
| **Impact** | Critical -- could delete active keys before propagation, causing production outages |
| **Mitigation** | FR-005 (JSON Schema + logical sequence validation) rejects any plan that violates the canonical create-propagate-verify-deactivate-delete order. FR-011 (template fallback) provides a fully deterministic alternative. Pre-flight dry-run (FR-010) catches permission gaps before mutations begin. |
| **Residual Risk** | Low -- validation is deterministic and tested via fuzzing. |

### R-002: Checkpoint Corruption After Crash

| Attribute | Detail |
|---|---|
| **Likelihood** | Low |
| **Impact** | High -- could cause duplicate key creation or orphaned secrets |
| **Mitigation** | Checkpoint writes use atomic rename (write to temp file, fsync, rename) to prevent partial writes. Checkpoint format includes a SHA-256 integrity hash. On corruption detection, the tool refuses to resume and instructs the operator to run `--rollback` or manual remediation. |
| **Residual Risk** | Very Low -- atomic rename + fsync is the industry standard for crash-safe file updates. |

### R-003: AI Provider Rate Limits or Outages

| Attribute | Detail |
|---|---|
| **Likelihood** | Medium |
| **Impact** | Medium -- blocks plan generation but does not affect running rotations |
| **Mitigation** | Exponential backoff with jitter (base 2s, max 3 retries). FR-012 supports three AI providers for redundancy. FR-011 template fallback operates with zero AI dependency. |
| **Residual Risk** | Low -- template mode ensures the tool is always functional. |

### R-004: Stale Lock Prevents Rotation

| Attribute | Detail |
|---|---|
| **Likelihood** | Medium |
| **Impact** | Low -- delays rotation until lock is cleared |
| **Mitigation** | FR-008 includes PID liveness checking to detect and reclaim stale locks automatically. Manual override available via `rot-balance apply --force-unlock` with audit logging. |
| **Residual Risk** | Very Low. |

### R-005: AWS IAM Eventual Consistency

| Attribute | Detail |
|---|---|
| **Likelihood** | High |
| **Impact** | Medium -- newly created keys may not be immediately usable, causing consumer propagation verification to fail |
| **Mitigation** | The execution engine inserts a configurable stabilization delay (default 10s) after key creation before proceeding to consumer propagation. Verification steps retry with exponential backoff. The AI prompt and template both encode this delay as a plan step. |
| **Residual Risk** | Low -- 10s covers the vast majority of IAM propagation delays. |

### R-006: GitHub Token Scope Escalation

| Attribute | Detail |
|---|---|
| **Likelihood** | Low |
| **Impact** | High -- tool could be granted broader access than needed if users supply a personal access token with excessive scopes |
| **Mitigation** | The `init` wizard warns if the provided token has scopes beyond the minimum required set. Documentation and error messages encourage fine-grained GitHub App tokens over classic PATs. The pre-flight check (FR-010) reports all detected scopes. |
| **Residual Risk** | Medium -- ultimately depends on user token hygiene, which is outside tool control. |

### R-007: Secret Material in Process Memory

| Attribute | Detail |
|---|---|
| **Likelihood** | Low |
| **Impact** | High -- memory dumps or core files could expose credentials |
| **Mitigation** | Secret material is stored in dedicated byte slices that are explicitly zeroed after use. The CLI disables core dumps via `RLIMIT_CORE = 0` on Linux. Go's garbage collector may still hold references briefly; this is documented as a known limitation with a recommendation to use hardware security modules for highest-sensitivity environments. |
| **Residual Risk** | Medium -- Go does not provide guaranteed secure memory primitives. |

### R-008: Breaking Changes in Provider/Consumer APIs

| Attribute | Detail |
|---|---|
| **Likelihood** | Low |
| **Impact** | Medium -- rotation failures until adapters are updated |
| **Mitigation** | Provider and consumer adapters are isolated behind interfaces. Integration tests run against live APIs in a weekly CI schedule (not just on commit). AWS SDK and GitHub client versions are pinned and updated via Dependabot with automated test gates. |
| **Residual Risk** | Low -- standard dependency management practices. |

---

*End of document.*
