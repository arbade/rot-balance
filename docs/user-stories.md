# rot-balance User Stories Backlog

> **Project:** rot-balance (bmad-rot) -- AI-Driven Key Rotation CLI
> **Language:** Go
> **MVP Scope:** AWS IAM + GitHub Secrets + Anthropic/OpenAI/Ollama
> **Commands:** `init`, `discover`, `plan`, `apply`
> **Last Updated:** 2026-05-21

---

## Estimation Key

| Points | Effort         |
|--------|----------------|
| 1      | Trivial        |
| 2      | Small          |
| 3      | Medium         |
| 5      | Large          |
| 8      | Very Large     |
| 13     | Epic-sized     |

## Priority Definitions

| Priority | Meaning                                   |
|----------|-------------------------------------------|
| P0       | Must-have for MVP -- blocks release       |
| P1       | Should-have for MVP -- strong expectation |
| P2       | Post-MVP -- future iteration              |

---

## Epic 1: Initialization & Configuration

### US-001: Interactive Setup Wizard

**User Story**
As a DevOps engineer, I want to run an interactive setup wizard so I can configure rot-balance for my environment.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | The user has installed rot-balance and has no existing configuration | They run `rot-balance init` | An interactive wizard prompts for AWS region, GitHub org, and AI engine selection |
| 2 | The wizard is running and the user provides valid configuration values | They complete all prompts | A `~/.rot-balance/config.yaml` file is written with the supplied values and a confirmation summary is printed to stdout |
| 3 | A valid configuration file already exists at the default path | They run `rot-balance init` | The wizard warns that an existing config was found and asks for confirmation before overwriting |

**Story Points:** 5
**Priority:** P0
**Dependencies:** None

---

### US-002: OS Keychain Secret Storage

**User Story**
As a security-conscious user, I want my API keys stored in the OS keychain so they are never in plaintext files.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | The user is running `rot-balance init` and provides an API key (AWS, Anthropic, OpenAI, etc.) | The wizard stores credentials | The key is persisted via the OS keychain (macOS Keychain, Linux secret-service, Windows Credential Manager) and never written to disk in plaintext |
| 2 | A stored credential exists in the keychain | Any rot-balance command needs that credential | The credential is retrieved from the keychain at runtime without prompting the user again |
| 3 | The OS keychain is unavailable or unsupported | The user runs `rot-balance init` | The CLI falls back to an encrypted local file and emits a warning recommending keychain setup |

**Story Points:** 5
**Priority:** P1
**Dependencies:** US-001

---

### US-003: AI Engine Selection

**User Story**
As a user, I want to select my preferred AI engine during init so I can use my existing LLM provider.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | The init wizard is running | The user reaches the AI engine prompt | They are presented with options: Anthropic, OpenAI, and Ollama (local) |
| 2 | The user selects Anthropic or OpenAI | They provide a valid API key | The key is validated with a lightweight API call (e.g., model list) and stored via keychain (US-002) |
| 3 | The user selects Ollama | They provide the Ollama endpoint URL | The CLI verifies connectivity to the local Ollama instance and persists the endpoint in config |
| 4 | The user provides an invalid API key or unreachable endpoint | Validation fails | A descriptive error is shown and the user is re-prompted without losing prior wizard inputs |

**Story Points:** 3
**Priority:** P0
**Dependencies:** US-001, US-002

---

## Epic 2: Credential Discovery

### US-004: AWS IAM Access Key Scanning

**User Story**
As a DevOps engineer, I want to scan my AWS account for IAM access keys so I can see which need rotation.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | Valid AWS credentials are configured and the IAM user has `iam:ListUsers` and `iam:ListAccessKeys` permissions | The user runs `rot-balance discover` | All IAM users and their access keys are enumerated, producing a structured inventory (JSON and human-readable table) |
| 2 | The AWS account contains IAM users with zero, one, or two access keys | Discovery completes | Each user is listed with the correct count of active and inactive keys, including key IDs and creation dates |
| 3 | AWS credentials are missing or lack sufficient permissions | The user runs `rot-balance discover` | The command exits with a non-zero code and a clear error stating which permission is missing |

**Story Points:** 5
**Priority:** P0
**Dependencies:** US-001

---

### US-005: Secret-Free Discovery Output

**User Story**
As a security engineer, I want the discovery output to contain no plaintext secrets so it is safe to share.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | Discovery has completed and produced an inventory | The output is rendered (stdout, JSON file, or log) | No field contains a full secret access key; only key IDs (e.g., `AKIA...XXXX`) and metadata are present |
| 2 | The user pipes discovery output to a file or another tool | The output is written | A post-processing check confirms zero strings matching AWS secret key patterns exist in the output |
| 3 | Debug or verbose logging is enabled (`--verbose`) | Discovery runs with extra logging | Even at maximum verbosity, secret values are masked or omitted entirely |

**Story Points:** 2
**Priority:** P0
**Dependencies:** US-004

---

### US-006: Key Age Reporting

**User Story**
As a DevOps engineer, I want to see key age in days so I can identify stale credentials quickly.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | Discovery has found IAM access keys with known creation dates | The inventory is displayed | Each key shows an `age_days` field calculated as the difference between today and the key creation timestamp |
| 2 | A configurable threshold (default 90 days) is set in config | The inventory is displayed | Keys exceeding the threshold are flagged with a visual indicator (e.g., `[STALE]` label or color highlight in the table) |
| 3 | The user passes `--max-age 60` on the command line | Discovery output is rendered | Only keys older than 60 days are flagged, overriding the config default |

**Story Points:** 2
**Priority:** P1
**Dependencies:** US-004

---

### US-007: GitHub Repository Consumer Mapping

**User Story**
As a user, I want to map which GitHub repos consume each AWS key so I know the blast radius of rotating a credential.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | Valid GitHub credentials (token with `repo` and `admin:org` scopes) are configured | The user runs `rot-balance discover` | For each discovered AWS key ID, the CLI scans GitHub organization secrets and lists every repository that references that key ID as a secret name or in its description metadata |
| 2 | An AWS key is used in three different repos as `AWS_ACCESS_KEY_ID` | Discovery completes | The output shows a `consumers` array for that key containing all three repository full names (e.g., `org/repo-a`, `org/repo-b`, `org/repo-c`) |
| 3 | An AWS key has no matching GitHub secret consumers | Discovery completes | The key's `consumers` array is empty and a note indicates no GitHub consumers were found |
| 4 | The GitHub token lacks the required scopes | Discovery attempts GitHub scanning | The CLI warns that GitHub mapping is skipped due to insufficient permissions and continues with AWS-only results |

**Story Points:** 8
**Priority:** P1
**Dependencies:** US-004, US-005

---

## Epic 3: AI-Driven Planning

### US-008: AI-Generated Rotation Plan

**User Story**
As a user, I want to generate a rotation plan using AI so I get an optimized execution sequence.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | A valid discovery inventory exists and an AI engine is configured | The user runs `rot-balance plan` | The CLI sends the inventory to the configured LLM and receives a structured rotation plan as JSON |
| 2 | The AI engine returns a rotation plan | The plan is received | It contains an ordered list of steps, each specifying: action type (`create_key`, `update_secret`, `deactivate_key`, `delete_key`), target resource, and dependencies between steps |
| 3 | The AI engine is unreachable or returns an error | The plan command is invoked | The CLI retries once with exponential backoff, then exits with a clear error suggesting `--template` as a fallback |

**Story Points:** 8
**Priority:** P0
**Dependencies:** US-003, US-004, US-007

---

### US-009: JSON Schema Validation of Plans

**User Story**
As a security engineer, I want the plan validated against a JSON schema so hallucinated steps are rejected.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | The AI engine has returned a rotation plan | The plan is received by the CLI | The plan is validated against a bundled JSON schema (`plan-schema.json`) that defines allowed action types, required fields, and value constraints |
| 2 | The plan contains an unknown action type (e.g., `format_disk`) | Schema validation runs | The plan is rejected, the offending step is logged with its index and action type, and the user is prompted to regenerate or use `--template` |
| 3 | The plan passes schema validation | Validation completes | A `[VALIDATED]` status is printed and the plan is written to `~/.rot-balance/plans/<timestamp>.json` |

**Story Points:** 3
**Priority:** P0
**Dependencies:** US-008

---

### US-010: Logical Order Validation

**User Story**
As a user, I want logical order validation so a key cannot be deleted before it is deactivated.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | A schema-valid plan exists | Logical order validation runs | The validator confirms that for every key, `create_key` precedes `update_secret`, `update_secret` precedes `deactivate_key`, and `deactivate_key` precedes `delete_key` |
| 2 | A plan attempts to delete a key that has not yet been deactivated | Logical validation runs | The plan is rejected with an error: `"Step N: cannot delete key AKIA... before deactivation (missing dependency on step M)"` |
| 3 | A plan attempts to update a GitHub secret with a key that has not yet been created | Logical validation runs | The plan is rejected with a clear message identifying the out-of-order steps and suggesting regeneration |

**Story Points:** 3
**Priority:** P0
**Dependencies:** US-009

---

### US-011: Template-Based Deterministic Plans

**User Story**
As a user, I want a `--template` fallback so I can skip AI when I need deterministic plans.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | A valid discovery inventory exists | The user runs `rot-balance plan --template` | A deterministic rotation plan is generated using built-in templates without calling any AI engine |
| 2 | The template plan is generated | Validation runs | The plan passes the same JSON schema and logical order checks as an AI-generated plan (US-009, US-010) |
| 3 | No AI engine is configured in the config file | The user runs `rot-balance plan` without `--template` | The CLI detects the missing AI config, automatically falls back to template mode, and emits a warning |

**Story Points:** 3
**Priority:** P1
**Dependencies:** US-004, US-009, US-010

---

### US-012: Plan Review and Approval

**User Story**
As a user, I want to review and approve the plan before execution so I maintain control.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | A validated plan has been generated (via AI or template) | The plan is presented | The CLI displays a human-readable summary table showing each step number, action, target resource, and estimated impact |
| 2 | The user is reviewing the plan in interactive mode | They type `yes` or `y` at the approval prompt | The plan is marked as approved and saved; the user is informed they can now run `rot-balance apply` |
| 3 | The user is reviewing the plan | They type `no` or `n` | The plan is discarded, no state file is written, and the CLI exits cleanly with a message |
| 4 | The CLI is running in non-interactive mode (e.g., CI pipeline with `--yes` flag) | A plan is generated | The plan is auto-approved, and a warning is logged that human review was skipped |

**Story Points:** 2
**Priority:** P0
**Dependencies:** US-008 or US-011

---

## Epic 4: Transactional Execution

### US-013: Single-Instance Execution Lock

**User Story**
As a user, I want the execution locked to one instance so concurrent runs cannot corrupt state.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | No other rot-balance apply process is running | The user runs `rot-balance apply` | A lock file is created at `~/.rot-balance/apply.lock` containing the PID and timestamp, and execution proceeds |
| 2 | A rot-balance apply process is already running (lock file exists with a live PID) | Another `rot-balance apply` is attempted | The second instance exits immediately with an error: `"Another apply is running (PID XXXX, started at TIMESTAMP). Aborting."` |
| 3 | A stale lock file exists (PID no longer running, e.g., after a crash) | The user runs `rot-balance apply` | The CLI detects the stale lock, removes it, logs a warning about the previous unclean exit, and proceeds |

**Story Points:** 3
**Priority:** P0
**Dependencies:** US-012

---

### US-014: Step Checkpointing

**User Story**
As a DevOps engineer, I want each step checkpointed to disk so I can recover from crashes.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | Execution of the plan has started | Each step completes successfully | A checkpoint file at `~/.rot-balance/checkpoint.json` is updated with the step index, status (`completed`), and a timestamp before the next step begins |
| 2 | A checkpoint file from a previous incomplete run exists | The user runs `rot-balance apply` | The CLI detects the checkpoint, displays which steps completed and which remain, and offers to resume from the last incomplete step |
| 3 | All steps have completed successfully | Execution finishes | The checkpoint file is updated to `status: completed` for the entire plan and the lock file (US-013) is removed |

**Story Points:** 5
**Priority:** P0
**Dependencies:** US-013

---

### US-015: Safe Key Rotation Ordering

**User Story**
As a user, I want the new key created and consumers updated before the old key is deactivated so there is no downtime window.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | The apply command is executing a rotation plan for an AWS IAM key | A `create_key` step runs | A new access key is created for the IAM user and both the new key ID and secret are held in memory (never written to disk in plaintext) |
| 2 | A new key has been created | The `update_secret` steps run | All GitHub repository secrets that reference the old key are updated to the new key value, and each update is verified via the GitHub API |
| 3 | All consumers have been updated and verified | The `deactivate_key` step runs | The old key is deactivated (not deleted) so it can be reactivated during rollback if needed |
| 4 | The old key has been deactivated and a configurable grace period (default 0, configurable via `--grace-period`) has elapsed | The `delete_key` step runs | The old key is permanently deleted from AWS IAM |

**Story Points:** 8
**Priority:** P0
**Dependencies:** US-014

---

### US-016: Automatic Rollback on Failure

**User Story**
As a user, I want automatic rollback on failure so my production environment stays intact.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | A step fails during plan execution (e.g., GitHub API returns 403 on secret update) | The failure is detected | The CLI halts forward execution immediately and begins the rollback sequence |
| 2 | Rollback is triggered and prior steps have been checkpointed | The rollback sequence runs | Each completed step is undone in reverse order: updated secrets are reverted to the old key, deactivated keys are reactivated, and newly created keys are deleted |
| 3 | Rollback itself encounters an error (e.g., cannot reactivate old key) | The rollback step fails | The CLI logs the rollback failure with full context, writes a `~/.rot-balance/incident.json` report, and exits with a non-zero code and manual remediation instructions |
| 4 | The plan completes without errors | Execution finishes | No rollback is triggered and the checkpoint file reflects full success |

**Story Points:** 13
**Priority:** P0
**Dependencies:** US-014, US-015

---

### US-017: Graceful Signal Handling

**User Story**
As a user, I want graceful handling of Ctrl+C so an interrupted rotation does not leave orphaned keys.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | The apply command is executing and the user presses Ctrl+C (SIGINT) | The signal is received | The CLI finishes the currently executing step (if safe) before initiating shutdown, rather than terminating immediately |
| 2 | SIGINT has been received and the current step has completed | The graceful shutdown runs | The checkpoint file is updated to reflect the last completed step, the lock file is retained (indicating incomplete run), and the user is informed they can resume with `rot-balance apply` |
| 3 | The user sends a second SIGINT within 5 seconds of the first | The second signal is received | The CLI performs an immediate hard shutdown, writes whatever checkpoint state is available, and prints a warning that manual intervention may be required |

**Story Points:** 5
**Priority:** P1
**Dependencies:** US-014

---

## Epic 5: Resilience & Edge Cases

### US-018: Pre-Flight Permission Checks

**User Story**
As a user, I want pre-flight permission checks so I know about auth failures before any changes happen.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | An approved plan exists and the user runs `rot-balance apply` | Before any mutation step executes | The CLI performs dry-run permission checks: verifies `iam:CreateAccessKey`, `iam:UpdateAccessKey`, `iam:DeleteAccessKey` on AWS, and `repo` scope plus write access on each target GitHub repository |
| 2 | All permission checks pass | Pre-flight completes | A `[PRE-FLIGHT OK]` message is printed and execution proceeds to the first plan step |
| 3 | One or more permission checks fail | Pre-flight completes | The CLI lists every failing check with the resource, required permission, and current status, then exits with a non-zero code without making any changes |
| 4 | The user passes `--skip-preflight` | The apply command starts | Pre-flight checks are skipped and a warning is logged; execution proceeds directly |

**Story Points:** 5
**Priority:** P0
**Dependencies:** US-013

---

### US-019: Crash Recovery

**User Story**
As a user, I want crash recovery so a power failure mid-rotation does not leave me in an unknown state.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | A previous `rot-balance apply` crashed (stale lock file, incomplete checkpoint) | The user runs `rot-balance apply` | The CLI detects the incomplete state, displays a summary of what completed and what did not, and asks whether to resume, rollback, or abort |
| 2 | The user chooses to resume | Recovery proceeds | Execution restarts from the first incomplete step, using checkpoint data to skip already-completed steps |
| 3 | The user chooses to rollback | Recovery proceeds | The rollback sequence (US-016) is initiated from the last completed step, restoring the pre-rotation state |
| 4 | The user chooses to abort | Recovery proceeds | No changes are made, the lock file is removed, and the user is given instructions for manual assessment |

**Story Points:** 8
**Priority:** P0
**Dependencies:** US-014, US-016

---

### US-020: Actionable Error Messages

**User Story**
As a user, I want clear error messages with remediation steps so I can fix issues myself.

**Acceptance Criteria**

| # | Given | When | Then |
|---|-------|------|------|
| 1 | Any rot-balance command encounters a known error condition | The error is caught | The CLI prints a structured error containing: error code (e.g., `E1001`), human-readable description, and one or more suggested remediation steps |
| 2 | The AWS `iam:CreateAccessKey` call fails with `LimitExceeded` (user already has 2 keys) | The error is caught | The message reads: `"E2001: Cannot create new access key for user X -- AWS limit of 2 keys reached. Remediation: Delete an unused key with 'aws iam delete-access-key' or deactivate one first."` |
| 3 | An unexpected or unknown error occurs | The error is caught | The CLI prints the raw error alongside a generic message: `"E9999: Unexpected error. Please run with --verbose and report the output at <issue tracker URL>."` |

**Story Points:** 3
**Priority:** P1
**Dependencies:** None

---

## Backlog Summary

| Epic | Stories | Total Points | P0 | P1 | P2 |
|------|---------|--------------|----|----|-----|
| 1. Initialization & Configuration | US-001, US-002, US-003 | 13 | 2 | 1 | 0 |
| 2. Credential Discovery | US-004, US-005, US-006, US-007 | 17 | 2 | 2 | 0 |
| 3. AI-Driven Planning | US-008, US-009, US-010, US-011, US-012 | 19 | 4 | 1 | 0 |
| 4. Transactional Execution | US-013, US-014, US-015, US-016, US-017 | 34 | 4 | 1 | 0 |
| 5. Resilience & Edge Cases | US-018, US-019, US-020 | 16 | 2 | 1 | 0 |
| **Totals** | **20 stories** | **99 pts** | **14** | **6** | **0** |

## Dependency Graph

```
US-001 (init)
 +---> US-002 (keychain)
 |      +---> US-003 (AI engine)
 |             +---> US-008 (AI plan)
 +---> US-004 (AWS scan)
        +---> US-005 (secret-free output)
        +---> US-006 (key age)
        +---> US-007 (GitHub mapping)
        |      +---> US-008 (AI plan)
        +---> US-011 (template plan)

US-008 / US-011 ---> US-009 (schema validation)
                       +---> US-010 (logical order)

US-009 + US-010 ---> US-012 (plan review)
                       +---> US-013 (execution lock)
                              +---> US-014 (checkpointing)
                              |      +---> US-015 (safe ordering)
                              |      |      +---> US-016 (rollback)
                              |      +---> US-017 (signal handling)
                              |      +---> US-019 (crash recovery)
                              +---> US-018 (pre-flight checks)

US-020 (error messages) ---> [no dependencies]
```

## Suggested Sprint Plan (MVP / P0 Stories)

**Sprint 1 -- Foundation (21 pts)**
- US-001: Interactive Setup Wizard (5 pts)
- US-003: AI Engine Selection (3 pts)
- US-004: AWS IAM Access Key Scanning (5 pts)
- US-005: Secret-Free Discovery Output (2 pts)
- US-008: AI-Generated Rotation Plan (8 pts -- start)

**Sprint 2 -- Planning & Validation (14 pts)**
- US-008: AI-Generated Rotation Plan (complete)
- US-009: JSON Schema Validation (3 pts)
- US-010: Logical Order Validation (3 pts)
- US-012: Plan Review and Approval (2 pts)
- US-013: Single-Instance Lock (3 pts)

**Sprint 3 -- Execution & Safety (31 pts)**
- US-014: Step Checkpointing (5 pts)
- US-015: Safe Key Rotation Ordering (8 pts)
- US-016: Automatic Rollback (13 pts)
- US-018: Pre-Flight Permission Checks (5 pts)

**Sprint 4 -- Resilience & Hardening (8 pts)**
- US-019: Crash Recovery (8 pts)
- Integration testing across all P0 stories
