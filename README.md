<p align="center">
  <img src=".github/assets/logo.svg" alt="rot-balance" width="120" />
</p>

<h1 align="center">rot-balance</h1>

<p align="center">
  <strong>AI-Driven Agentic Workflow Orchestration with Transactional Safety</strong><br/>
  Multi-model &bull; Multi-cloud &bull; Zero-knowledge security &bull; Every step is reversible
</p>

<p align="center">
  <a href="https://github.com/arbade/rot-balance/actions/workflows/ci.yml"><img src="https://github.com/arbade/rot-balance/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://www.npmjs.com/package/rot-balance"><img src="https://img.shields.io/npm/v/rot-balance?color=blue&style=flat-square" alt="npm" /></a>
  <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-yellow?style=flat-square" alt="MIT License" /></a>
  <a href="https://github.com/arbade/rot-balance/pulls"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen?style=flat-square" alt="PRs Welcome" /></a>
  <a href="https://github.com/phuryn/pm-skills"><img src="https://img.shields.io/badge/methodology-pm--skills-blue?style=flat-square" alt="pm-skills" /></a>
</p>

<p align="center">
  <code>npm install -g rot-balance</code>
  &nbsp;&bull;&nbsp;
  <code>brew install arbade/tap/rot-balance</code>
  &nbsp;&bull;&nbsp;
  <code>docker pull ghcr.io/arbade/rot-balance</code>
</p>

---

> **rot-balance** orchestrates multi-step workflows across cloud providers and SaaS platforms using AI. If anything fails mid-workflow, it automatically rolls back every completed step in reverse order — like a database transaction, but for your entire infrastructure. It also ships with a **116-check GDPR compliance scanner** that autonomously audits your cloud accounts, privacy notices, and organizational controls against all 99 articles of EU Regulation 2016/679.

---

## Table of Contents

- [Why rot-balance?](#why-rot-balance)
- [How It Works](#how-it-works)
- [Architecture](#architecture)
- [Quick Start](#quick-start)
- [Plugins (11 plugins, 131 actions)](#plugins)
- [AI Engines (13 adapters)](#ai-engines)
- [GDPR Compliance Scanner](#gdpr-compliance-scanner)
- [Security Model](#security-model)
- [CLI Reference](#cli-reference)
- [Skills & Agent System](#skills--agent-system)
- [Configuration](#configuration)
- [Development](#development)
- [Roadmap](#roadmap)
- [License](#license)

---

## Why rot-balance?

Modern DevSecOps teams juggle dozens of SaaS platforms, multiple cloud providers, and an ever-growing compliance surface. A single key rotation touches AWS IAM, GitHub Actions secrets, Kubernetes deployments, and Slack notifications — four platforms, eight API calls, all of which must succeed or none should.

**rot-balance solves this by treating infrastructure operations as transactions:**

```
BEGIN                                          # lock acquired
  Step 1: AWS  → create new access key         ✓ (rollback: delete key)
  Step 2: K8s  → update secret                 ✓ (rollback: restore old)
  Step 3: CI   → update GitHub Actions secret   ✗ FAILED
ROLLBACK                                       # automatic LIFO undo
  Undo Step 2: K8s  → restore old secret       ✓
  Undo Step 1: AWS  → delete new key           ✓
DONE — zero drift, zero orphaned credentials
```

No more half-rotated keys. No more "step 3 failed but steps 1 and 2 already ran." No more manual cleanup at 2 AM.

### Key differentiators

| Feature | rot-balance | Terraform | Vault | Manual Scripts |
|---------|:-----------:|:---------:|:-----:|:--------------:|
| Transactional rollback | LIFO | Partial | No | No |
| AI-driven plan generation | 13 models | No | No | No |
| Multi-SaaS orchestration | 11 plugins | Providers | Secrets only | Per-script |
| GDPR compliance scanning | 116 checks | No | No | No |
| Zero-knowledge secrets | SecretBox | State file | Centralized | .env files |
| MCP IDE integration | Native | No | No | No |

---

## How It Works

rot-balance follows a **Plan → Approve → Execute → Verify** cycle inspired by the [pm-skills](https://github.com/phuryn/pm-skills) methodology of structured, repeatable decision frameworks:

```
┌──────────────────────────────────────────────────────────────┐
│                        rot-balance                           │
│                                                              │
│   ┌─────────┐    ┌──────────┐    ┌─────────┐    ┌────────┐  │
│   │  PLAN   │───▶│ APPROVE  │───▶│ EXECUTE │───▶│ VERIFY │  │
│   │         │    │          │    │         │    │        │  │
│   │ AI gen  │    │ Human or │    │ Step by │    │ State  │  │
│   │ or YAML │    │ auto     │    │ step    │    │ check  │  │
│   └─────────┘    └──────────┘    └────┬────┘    └────────┘  │
│                                       │                      │
│                                       ▼                      │
│                                  ┌─────────┐                 │
│                                  │ROLLBACK │ ◀── on failure  │
│                                  │  (LIFO) │                 │
│                                  └─────────┘                 │
└──────────────────────────────────────────────────────────────┘
```

1. **Plan** — Describe your goal in natural language. The AI engine generates a multi-step execution plan, or you use a predefined YAML template.
2. **Approve** — Review every step before execution. In CI/CD, use `--auto-approve`.
3. **Execute** — Each step runs through the Orchestrator with 9 security gates. Every successful step registers a rollback function.
4. **Verify** — State machine tracks progress. Checkpointer persists state to survive crashes.
5. **Rollback** — On any failure, the RollbackEngine unwinds completed steps in LIFO order. Like `ROLLBACK` in SQL.

---

## Architecture

```
                              rot-balance
                                  │
                 ┌────────────────┼────────────────┐
                 ▼                ▼                 ▼
           ┌──────────┐    ┌──────────┐     ┌────────────┐
           │   CLI    │    │   MCP    │     │  Skills &  │
           │ 7 cmds  │    │  Server  │     │  Agents    │
           └────┬─────┘    └────┬─────┘     └─────┬──────┘
                │               │                  │
                └───────────────┼──────────────────┘
                                │
                    ┌───────────▼───────────┐
                    │    @rot-balance/core   │
                    │                       │
                    │  ┌─────────────────┐  │
                    │  │  Orchestrator   │  │  Workflow execution engine
                    │  ├─────────────────┤  │
                    │  │  StateMachine   │  │  8-state FSM
                    │  ├─────────────────┤  │
                    │  │ RollbackEngine  │  │  LIFO undo stack
                    │  ├─────────────────┤  │
                    │  │  AgentRuntime   │  │  Multi-turn AI agents
                    │  ├─────────────────┤  │
                    │  │ WorkflowRunner  │  │  Multi-phase pipelines
                    │  ├─────────────────┤  │
                    │  │  Checkpointer   │  │  Crash-safe persistence
                    │  ├─────────────────┤  │
                    │  │  LockManager    │  │  PID-based concurrency
                    │  ├─────────────────┤  │
                    │  │ComplianceScanner│  │  GDPR auto-audit engine
                    │  └─────────────────┘  │
                    │                       │
                    │  ┌─ Security ───────┐ │
                    │  │ SecretBox        │ │  [REDACTED] on serialize
                    │  │ ExecutionPolicy  │ │  9 validation gates
                    │  │ AI Output Guard  │ │  Blocks secret leakage
                    │  │ Sanitizer        │ │  8 secret patterns
                    │  └─────────────────┘  │
                    └───────────┬───────────┘
                                │
              ┌─────────────────┼─────────────────┐
              ▼                 ▼                  ▼
     ┌─────────────┐   ┌─────────────┐   ┌──────────────┐
     │ AI Adapters │   │   Plugins   │   │  Compliance  │
     │  (13)       │   │  (11, 131   │   │  (13 domains │
     │             │   │   actions)  │   │  116 checks) │
     └─────────────┘   └─────────────┘   └──────────────┘
```

### Core Engine Components

| Component | Responsibility | Lines |
|-----------|---------------|-------|
| **Orchestrator** | Executes workflows step-by-step, resolves parameters, manages plugin lifecycle | 485 |
| **StateMachine** | 8-state FSM: `pending → running → completed/failed → rolling_back → rolled_back` | 92 |
| **RollbackEngine** | Stores undo functions in a LIFO stack, executes reverse on failure | 74 |
| **AgentRuntime** | Runs multi-turn AI agents with tool calling, handoffs, and turn limits | 380+ |
| **WorkflowRunner** | Orchestrates multi-phase workflows with phase gates and agent coordination | 290+ |
| **Checkpointer** | Persists execution state to `.rot-balance/state.json` (mode `0o600`) | 120+ |
| **LockManager** | PID-based file lock prevents concurrent execution | 80+ |
| **ComplianceScanner** | Bridges YAML compliance checks to runtime plugins for autonomous auditing | 350 |

### State Machine

```
                    ┌──────────┐
                    │ pending  │
                    └────┬─────┘
                         │ start()
                         ▼
                    ┌──────────┐
              ┌─────│ running  │─────┐
              │     └──────────┘     │
              │ complete()           │ fail()
              ▼                      ▼
        ┌──────────┐         ┌──────────────┐
        │completed │         │   failed     │
        └──────────┘         └──────┬───────┘
                                    │ rollback()
                                    ▼
                            ┌──────────────┐
                       ┌────│rolling_back  │────┐
                       │    └──────────────┘    │
                       │                        │
                       ▼                        ▼
               ┌─────────────┐        ┌──────────────────┐
               │ rolled_back │        │partially_failed  │
               └─────────────┘        └──────────────────┘
```

---

## Quick Start

### Install

```bash
# npm (global)
npm install -g rot-balance

# Homebrew (macOS)
brew tap arbade/tap
brew install rot-balance

# Docker
docker pull ghcr.io/arbade/rot-balance
```

### 1. Initialize

```bash
rot-balance init
```

Interactive wizard lets you pick plugins and AI engine. Generates `rot-balance.config.yaml` with `$ENV_VAR` credential references — raw secrets are never stored in config files.

```bash
# Non-interactive
rot-balance init --yes --plugins aws,github,slack --engine anthropic
```

### 2. Discover

Scan all configured providers and build an inventory of every credential, secret, key, and resource:

```bash
rot-balance discover                          # scan all providers
rot-balance discover --providers aws,github   # specific providers
rot-balance discover --json --output inv.json # machine-readable
```

### 3. Plan

Let AI generate a workflow plan from natural language:

```bash
rot-balance plan --goal "Rotate all AWS IAM keys older than 90 days"
rot-balance plan --goal "Sync secrets from AWS Secrets Manager to K8s and GitHub Actions"
rot-balance plan --goal "Run a full GDPR compliance audit on our AWS account"
```

Or use a predefined template:

```bash
rot-balance plan --template key-rotation
rot-balance plan --template secret-sync
rot-balance plan --template security-audit
```

### 4. Execute

```bash
rot-balance apply                   # interactive approval per step
rot-balance apply --dry-run         # validate without executing
rot-balance apply --auto-approve    # CI/CD mode
```

### 5. Monitor & Rollback

```bash
rot-balance status                  # execution state & progress
rot-balance rollback                # manual LIFO undo
rot-balance rollback --auto-approve # non-interactive rollback
```

### End-to-End Example: Key Rotation

```bash
$ rot-balance plan --goal "Rotate the AWS access key for user deploy-bot"

Plan generated (4 steps):
  1. aws/create-access-key        → create new key for deploy-bot
  2. kubernetes/update-secret     → update K8s secret with new key
  3. github/update-secret         → update GitHub Actions secret
  4. aws/deactivate-access-key    → deactivate old key

$ rot-balance apply

  Step 1/4: aws/create-access-key .............. ✓ (rollback registered)
  Step 2/4: kubernetes/update-secret ........... ✓ (rollback registered)
  Step 3/4: github/update-secret ............... ✗ FAILED (403 Forbidden)

  Initiating rollback...
  Undo 2/4: kubernetes/update-secret ........... ✓ (restored)
  Undo 1/4: aws/create-access-key .............. ✓ (deleted)

  Status: rolled_back (0 drift, 0 orphaned credentials)
```

---

## Plugins

rot-balance ships with **11 plugins** providing **131 actions** across cloud providers, SaaS platforms, and compliance tools. Every mutating action registers a rollback function.

### Plugin Overview

| Plugin | Actions | Reversible | Discovery | Capabilities |
|--------|:-------:|:----------:|:---------:|-------------|
| **AWS** | 19 | 6 | Full | IAM keys, Secrets Manager, SSM Parameter Store, Lambda, STS, S3 encryption audit, CloudTrail audit, KMS rotation check, MFA enforcement, password policy, security posture scan |
| **GitHub** | 24 | 10 | Full | Repo/org/environment secrets, issues, PRs, branches, workflows, releases, labels, branch protection, app client secrets |
| **Slack** | 14 | 6 | Full | Messages, channels, reactions, files, threads |
| **Kubernetes** | 12 | 6 | Full | Secrets, ConfigMaps, deployments, rollouts, pods, namespaces |
| **GCP** | 12 | 4 | Full | Service account keys, Secret Manager, IAM bindings, Cloud Run |
| **Azure** | 12 | 5 | Full | App registrations, client secrets, Key Vault, RBAC, resource groups |
| **Jira** | 10 | 4 | Partial | Issues, sprints, epics, JQL search, transitions, watchers |
| **Linear** | 9 | 5 | Full | Issues, projects, cycles, labels, comments |
| **Bitbucket** | 9 | 3 | Full | Pipeline variables (repo/workspace/deployment), branch restrictions, security scan |
| **GitLab** | 8 | 2 | Full | CI/CD variables (project/group), protected branches, project settings, security scan |
| **Privacy Crawler** | 2 | 0 | — | Crawl privacy notices, verify GDPR Art. 12-14 transparency requirements |

### Plugin Details

<details>
<summary><strong>AWS</strong> — 19 actions</summary>

**Credential Management:**
- `create-access-key` — Create IAM access key (reversible: deletes on rollback)
- `deactivate-access-key` — Set key to Inactive (reversible: reactivates)
- `delete-access-key` — Permanently delete key
- `get-caller-identity` — Verify credentials via STS
- `assume-role` — Assume IAM role for temporary credentials

**Secrets & Parameters:**
- `put-secret` — Create/update Secrets Manager secret (reversible if new)
- `get-secret` — Retrieve secret value (wrapped in SecretBox)
- `put-parameter` — Create/update SSM parameter (reversible if new)
- `get-parameter` — Retrieve parameter value
- `create-iam-role` — Create IAM role (reversible: deletes)
- `attach-role-policy` — Attach managed policy (reversible: detaches)
- `invoke-lambda` — Invoke Lambda function

**Security Posture Scanning (GDPR Art. 32):**
- `check-s3-encryption` — Audit all S3 buckets: default encryption, public access blocks, versioning, lifecycle rules
- `check-cloudtrail` — Verify CloudTrail: multi-region logging, log file validation
- `check-kms-rotation` — Check automatic key rotation on all customer-managed KMS keys
- `check-iam-password-policy` — Validate password policy: min length, complexity, max age
- `check-mfa-enforcement` — Audit MFA coverage across all IAM users
- `check-access-key-age` — Flag access keys older than threshold (default: 90 days)
- `security-posture-scan` — **Composite scan** — runs all 6 checks, produces scored GDPR Art. 32 report with grade A-F
</details>

<details>
<summary><strong>GitHub</strong> — 24 actions</summary>

**Secrets (3 scopes):**
- `update-secret` / `delete-secret` — Repository-level Actions secrets
- `update-org-secret` / `delete-org-secret` — Organization-level secrets
- `update-environment-secret` / `delete-environment-secret` — Environment-level secrets
- `create-app-client-secret` / `delete-app-client-secret` — GitHub App client secrets

**Repository Management:**
- `create-repo` — Create new repository
- `create-branch` / `delete-branch` — Branch management
- `create-or-update-file` — Commit files via API
- `update-branch-protection` — Configure branch protection rules

**Issues & PRs:**
- `create-issue` — Create issue with labels and assignees
- `create-pr` / `merge-pr` / `close-pr` — Pull request lifecycle
- `request-reviewers` — Request PR reviews
- `add-comment` — Add issue/PR comments
- `create-label` / `add-labels` — Label management

**CI/CD:**
- `trigger-workflow` — Dispatch GitHub Actions workflow
- `cancel-workflow-run` — Cancel running workflow
- `create-release` — Create GitHub release with assets

**Discovery:**
- Full org scanning: personal repos, org repos, environments, secrets, GitHub Apps
</details>

<details>
<summary><strong>Bitbucket</strong> — 9 actions</summary>

- `create-pipeline-variable` / `update-pipeline-variable` / `delete-pipeline-variable` — Repository pipeline variables
- `create-workspace-variable` / `delete-workspace-variable` — Workspace-level variables
- `create-deployment-variable` — Deployment environment variables
- `list-branch-restrictions` — Audit branch protection rules
- `get-repository-settings` — Pipeline config, branching model
- `security-scan` — **Workspace-wide security audit**: unsecured secrets, missing branch protection, public repos

**Discovery:** Workspaces, repositories, pipeline variables, deployment environments, branch restrictions
</details>

<details>
<summary><strong>GitLab</strong> — 8 actions</summary>

- `create-project-variable` / `update-project-variable` / `delete-project-variable` — Project CI/CD variables
- `create-group-variable` / `delete-group-variable` — Group-level variables
- `list-protected-branches` — Audit protected branch configuration
- `get-project-settings` — Visibility, merge request settings, approvals, CI config
- `security-scan` — **Group-wide security audit**: unmasked/unprotected secrets, missing branch protection, force push detection, public projects

**Discovery:** Groups, projects, CI/CD variables, protected branches
</details>

<details>
<summary><strong>Privacy Crawler</strong> — 2 actions</summary>

- `crawl-privacy-notice` — Crawl a website URL, locate the privacy notice page, and analyze it against GDPR Art. 12-14 requirements
- `analyze-text` — Analyze provided privacy notice text directly (no crawling)

**Checks performed:** Controller identity (TN-002), DPO contact (TN-003), processing purposes (TN-004), recipients (TN-006), international transfers (TN-007), retention periods (TN-008), data subject rights (TN-009), consent withdrawal (TN-010), complaint authority (TN-011), readability score (TN-014)
</details>

---

## AI Engines

rot-balance supports **13 AI engine adapters** with automatic fallback chains. If your primary model is unavailable, it seamlessly falls back to the next one:

```yaml
ai:
  engine: anthropic
  model: claude-sonnet-4-20250514
  fallback:
    engine: openai
    model: gpt-4o
    fallback:
      engine: ollama
      model: llama3.1
```

| Adapter | Provider | Models | Notes |
|---------|----------|--------|-------|
| `anthropic` | Anthropic | Claude Opus, Sonnet, Haiku | Structured output, streaming |
| `openai` | OpenAI | GPT-4o, o1, o3, o4-mini | Function calling, streaming |
| `google` | Google | Gemini 2.5 Pro, Flash | Structured output, streaming |
| `azure` | Azure OpenAI | GPT-4o, Phi-4 | Enterprise Azure deployment |
| `bedrock` | AWS Bedrock | Claude, Titan, Llama | IAM-based auth, no API keys |
| `mistral` | Mistral AI | Mistral Large, Medium | EU-hosted option |
| `cohere` | Cohere | Command R+ | RAG-optimized |
| `groq` | Groq | Llama, Mixtral | Ultra-fast inference |
| `deepseek` | DeepSeek | DeepSeek V3, Coder | Cost-efficient |
| `xai` | xAI | Grok | Real-time data |
| `ollama` | Ollama (local) | Any GGUF model | Zero-cloud, fully offline |
| `openrouter` | OpenRouter | 100+ models | Multi-provider routing |
| `cli-bridge` | Local CLI | gemini, claude CLI | Bridge to locally installed CLI tools |

**Max fallback chain depth:** 10 engines

---

## GDPR Compliance Scanner

rot-balance includes a comprehensive GDPR compliance scanner covering **EU Regulation 2016/679** (General Data Protection Regulation). The scanner maps **116 checks across 13 domains** against the operational articles (Art. 5-50, 77-84) of the GDPR.

### Coverage Map

```
GDPR EU 2016/679 — 99 Articles, 11 Chapters
rot-balance coverage: 36/46 operational articles (78%)

Chapter 2: Principles (Art. 5-11)           ████████████████████  7/7   100%
Chapter 3: Data Subject Rights (Art. 12-23) ████████████████████  11/12  92%
Chapter 4: Controller/Processor (Art. 24-43) ████████████████░░░░  13/20  65%
Chapter 5: International Transfers (Art. 44-50) ██████████████░░░░░░  5/7   71%
```

### 13 Compliance Domains

| # | Domain | Weight | Checks | Auto | Hybrid | Interview | GDPR Articles |
|---|--------|:------:|:------:|:----:|:------:|:---------:|---------------|
| 1 | Transparency & Privacy Notices | 9% | 16 | 10 | 4 | 2 | Art. 12, 13, 14 |
| 2 | Privacy by Design & Default | 7% | 10 | 0 | 5 | 5 | Art. 5, 25 |
| 3 | Consent Management | 8% | 7 | 1 | 1 | 5 | Art. 6, 7, 8 |
| 4 | Data Inventory & Mapping | 8% | 8 | 2 | 2 | 4 | Art. 30 |
| 5 | DSAR Readiness | 8% | 8 | 0 | 2 | 6 | Art. 15, 16, 17, 20 |
| 6 | Extended Rights | 7% | 12 | 0 | 3 | 9 | Art. 18-22, 77 |
| 7 | Processor Management | 8% | 12 | 0 | 3 | 9 | Art. 24-29 |
| 8 | DPIA Process | 8% | 10 | 0 | 2 | 8 | Art. 35, 36 |
| 9 | Breach Notification | 8% | 6 | 0 | 2 | 4 | Art. 33, 34 |
| 10 | DPO Designation | 6% | 5 | 1 | 0 | 4 | Art. 37, 38, 39 |
| 11 | Cross-Border Transfer | 9% | 7 | 3 | 0 | 4 | Art. 44-49 |
| 12 | Data Retention | 8% | 6 | 0 | 3 | 3 | Art. 5(1)(e), 17 |
| 13 | Encryption & Security | 6% | 9 | 7 | 1 | 1 | Art. 32 |
| | **Total** | **100%** | **116** | **24** | **28** | **64** | |

### Scan Types

- **Auto (24 checks)** — Fully autonomous. Scanner executes plugin actions (AWS security scans, privacy notice crawling, cloud region detection) and evaluates results without human input.
- **Hybrid (28 checks)** — Scanner performs automated keyword/pattern analysis, then AI evaluates completeness and quality.
- **Interview (64 checks)** — Organizational controls that require human attestation (policies, contracts, training records). The scanner guides the interview process.

### Scoring Model

```
check_score = status × severity_multiplier
domain_score = weighted_avg(check_scores)        # N/A checks excluded
total_score = Σ(domain_score × domain_weight)    # all-N/A domains excluded

Status: Pass (1.0), Partial (0.6), Fail (0.0), N/A (excluded from scoring)
Severity multipliers: Critical (1.5×), High (1.2×), Medium (1.0×)
Grades: A (90-100), B (75-89), C (60-74), D (40-59), F (0-39)
```

### Running a Compliance Scan

```bash
# AI-driven full audit
rot-balance plan --goal "Run a full GDPR compliance audit"
rot-balance apply

# Direct scan via code
import { ComplianceScanner } from "@rot-balance/core";
import { AWSPlugin } from "@rot-balance/plugin-aws";
import { PrivacyCrawlerPlugin } from "@rot-balance/plugin-privacy-crawler";

const scanner = new ComplianceScanner();
scanner.registerPlugin("aws", new AWSPlugin(), { credentials: { ... } });
scanner.registerPlugin("privacy-crawler", new PrivacyCrawlerPlugin(), {});
scanner.loadDomains(await loadComplianceDomains("./compliance/checks"));

const report = await scanner.scan();
console.log(`Score: ${report.totalScore}/100 (${report.grade})`);
console.log(`Critical failures: ${report.summary.critical}`);
```

### Example Report Output

```
=== GDPR Compliance Scan Report ===

Date: 2026-05-27T14:30:00.000Z
Overall Score: 72/100 (Grade: C)

--- Summary ---
Total Checks: 116
  Passed:  18
  Failed:   6
  Partial:  4
  Errors:   0
  Skipped: 88 (interview-only)

Critical Failures: 2
High Failures:     3
Medium Failures:   1

--- Domain Scores ---
[+] Transparency & Privacy Notices         85/100  (8/10 auto-checks passed, weight: 0.09)
[+] Encryption & Technical Security        91/100  (6/7 auto-checks passed, weight: 0.06)
[~] Cross-Border Transfer                  67/100  (2/3 auto-checks passed, weight: 0.09)
[-] Data Retention                          40/100  (0/0 auto-checks passed, weight: 0.08)

--- Failed Checks ---
  [CRITICAL] ES-001: Encryption at Rest (Art. 32(1)(a))
    - S3 bucket "legacy-uploads" has no default encryption

  [HIGH] ES-005: Key Rotation Frequency (Art. 32(1)(d))
    - KMS key "abc123" does not have automatic rotation enabled
    - Access key "AKIA..." for user "deploy-bot" is 147 days old (max: 90)
```

---

## Security Model

rot-balance implements defense-in-depth with multiple security layers:

### SecretBox — Zero-Knowledge Secret Wrapper

```typescript
const secret = new SecretBox("sk-ant-api03-...");

secret.toString()    // → "[REDACTED]"
secret.toJSON()      // → "[REDACTED]"
`${secret}`          // → "[REDACTED]"
JSON.stringify(obj)  // → {"key": "[REDACTED]"}
console.log(secret)  // → SecretBox [REDACTED]

secret.unwrap()      // → "sk-ant-api03-..." (only explicit access)
secret.destroy()     // → zero-fills internal buffer
```

### 9 Execution Security Gates

Every workflow step passes through **9 validation gates** before execution:

```
Step Input
  │
  ├─ 1. Policy Validation        ← workflow must match execution policy
  ├─ 2. Plugin Existence          ← referenced plugin must be registered
  ├─ 3. Action Declaration        ← action must exist in plugin.actions
  ├─ 4. Parameter Schema          ← params validated against JSON Schema
  ├─ 5. Env Var Allowlist         ← only policy-approved env vars accessible
  ├─ 6. AI Parameter Policy       ← AI-generated params blocked unless allowed
  ├─ 7. Path Safety               ← prototype pollution prevention
  ├─ 8. Sequence Integrity        ← steps must be 1..N contiguous
  └─ 9. Dependency Graph          ← no circular or forward dependencies
  │
  ▼
Execution (with rollback registration)
```

### Secret Pattern Detection (8 patterns)

The sanitizer detects and blocks exposure of:

| Pattern | Example |
|---------|---------|
| AWS Access Key ID | `AKIA...` + 16 chars |
| AWS Secret Access Key | 40-char base64 |
| GitHub Token | `ghp_...`, `ghs_...` |
| Slack Token | `xoxb-...`, `xoxp-...` |
| OpenAI API Key | `sk-...` + 20 chars |
| Anthropic API Key | `sk-ant-...` + 80 chars |
| JWT | `eyJ...` (3 dot-separated segments) |
| High-Entropy Strings | Shannon entropy > 4.5, length > 20 |

### AI Output Guard

Prevents AI-generated plans from containing secrets, even if the AI was accidentally given one:

```typescript
import { validateAIOutput } from "@rot-balance/core";

// Throws AIOutputGuardError if plan contains secret patterns
validateAIOutput(aiGeneratedPlan);
```

### Execution Policy

```yaml
policy:
  maxSteps: 20                    # max steps per workflow
  maxDurationMs: 300000           # 5-minute timeout
  allowedPlugins: [aws, github]   # plugin allowlist
  allowedEnvVars: [AWS_REGION]    # env var allowlist
  allowAIParameterGeneration: false  # block AI from generating params
  requireApproval: true           # human approval per step
  requireDryRun: true             # dry-run before real execution
```

---

## CLI Reference

```
rot-balance <command> [options]

Commands:
  init          Initialize configuration        --yes --plugins --engine --ide
  discover      Scan providers for resources     --providers --output --json
  plan          Generate execution plan          --goal --template --engine --model --json
  apply         Execute plan                     --plan --dry-run --auto-approve --json
  status        Show execution state
  rollback      Undo completed steps             --run-id --auto-approve
  agent         Launch interactive AI agent       --workflow --agent --goal --list-agents
```

### Docker Usage

```bash
# Run a scan
docker run --rm \
  -e AWS_ACCESS_KEY_ID=$AWS_ACCESS_KEY_ID \
  -e AWS_SECRET_ACCESS_KEY=$AWS_SECRET_ACCESS_KEY \
  ghcr.io/arbade/rot-balance plan --goal "security audit"

# Interactive mode
docker run --rm -it \
  -v $(pwd)/.rot-balance:/app/.rot-balance \
  ghcr.io/arbade/rot-balance agent
```

---

## Skills & Agent System

rot-balance includes a multi-agent system with specialized AI agents and composable skills, inspired by the [pm-skills](https://github.com/phuryn/pm-skills) methodology of structured decision frameworks:

### Agents

| Agent | Role | Temperature |
|-------|------|:-----------:|
| **rot-master** | Master orchestrator — routes goals to specialized agents | 0.5 |
| **gdpr-inspector** | GDPR compliance auditor — evaluates 13 domains, 116 checks | 0.2 |
| **dpo-advisor** | Data Protection Officer advisor — privacy guidance | 0.3 |
| **key-guardian** | Key rotation & credential management specialist | 0.3 |
| **crypto-auditor** | Encryption & security audit specialist | 0.2 |
| **cloud-sentinel** | Multi-cloud security analyst — threat detection & cross-account correlation | 0.2 |
| **infra-mapper** | Infrastructure mapping — resource discovery & architecture diagrams | 0.2 |

### Skills (8 composable skills)

| Skill | Purpose |
|-------|---------|
| `gdpr-audit` | Full GDPR compliance audit across all 13 domains |
| `gdpr-quick-check` | Fast top-level compliance score (13 questions) |
| `compliance-report` | Generate formatted compliance report from audit data |
| `key-rotation` | Discover stale credentials and rotate them |
| `secret-sync` | Synchronize secrets across cloud providers |
| `security-audit` | Comprehensive security posture assessment |
| `cloud-security-audit` | Multi-account, multi-cloud threat detection (AWS/Azure/GCP) with 8 detection categories, cross-account correlation, Slack/Teams notifications, and PDF reports |
| `infra-scan` | Scan cloud infrastructure and generate architecture diagrams (draw.io XML + Mermaid) with resource inventory |

### Workflows (8 YAML-defined pipelines)

| Workflow | Phases | Agents |
|----------|:------:|:------:|
| GDPR Full Audit | 13 | 1 |
| GDPR Quick Check | 1 | 1 |
| Compliance Report | 1 | 1 |
| Key Rotation | 3 | 1 |
| Secret Sync | 4 | 1 |
| Security Audit | 3 | 1 |
| Cloud Security Audit | 6 | 1 |
| Infra Scan | 4 | 1 |

---

## Configuration

### `rot-balance.config.yaml`

```yaml
version: "1"

# AI engine with fallback chain
ai:
  engine: anthropic
  model: claude-sonnet-4-20250514
  fallback:
    engine: openai
    model: gpt-4o
    fallback:
      engine: ollama
      model: llama3.1

# Plugin credentials (always $ENV_VAR references, never raw values)
plugins:
  aws:
    credentials:
      accessKeyId: $AWS_ACCESS_KEY_ID
      secretAccessKey: $AWS_SECRET_ACCESS_KEY
    options:
      region: eu-west-1
  github:
    credentials:
      token: $GITHUB_TOKEN
  gitlab:
    credentials:
      token: $GITLAB_TOKEN
    options:
      baseUrl: https://gitlab.example.com  # self-hosted support
  bitbucket:
    credentials:
      username: $BITBUCKET_USERNAME
      appPassword: $BITBUCKET_APP_PASSWORD
  slack:
    credentials:
      token: $SLACK_BOT_TOKEN

# Execution policy
policy:
  maxSteps: 20
  maxDurationMs: 300000
  requireApproval: true
  requireDryRun: false
  allowedPlugins: [aws, github, gitlab, slack, kubernetes]
  allowAIParameterGeneration: false
```

---

## Development

### Prerequisites

- Node.js >= 20.0.0
- pnpm >= 9.0.0

### Setup

```bash
git clone https://github.com/arbade/rot-balance.git
cd rot-balance
pnpm install
pnpm run build      # build all 27 packages
pnpm run test       # run 1014 tests
pnpm run typecheck  # TypeScript strict mode
pnpm run lint       # Biome linter
```

### Project Structure

```
rot-balance/
├── packages/
│   ├── core/                    # Orchestrator, StateMachine, RollbackEngine, Security
│   ├── cli/                     # CLI binary (7 commands)
│   ├── mcp-server/              # MCP protocol server for IDE integration
│   ├── ai-anthropic/            # ┐
│   ├── ai-openai/               # │
│   ├── ai-google/               # │
│   ├── ai-azure/                # │
│   ├── ai-bedrock/              # │ 13 AI engine adapters
│   ├── ai-mistral/              # │
│   ├── ai-cohere/               # │
│   ├── ai-groq/                 # │
│   ├── ai-deepseek/             # │
│   ├── ai-xai/                  # │
│   ├── ai-ollama/               # │
│   ├── ai-openrouter/           # │
│   ├── ai-cli-bridge/           # ┘
│   ├── plugin-aws/              # ┐
│   ├── plugin-github/           # │
│   ├── plugin-slack/            # │
│   ├── plugin-kubernetes/       # │
│   ├── plugin-gcp/              # │ 11 SaaS plugins (131 actions)
│   ├── plugin-azure/            # │
│   ├── plugin-jira/             # │
│   ├── plugin-linear/           # │
│   ├── plugin-bitbucket/        # │
│   ├── plugin-gitlab/           # │
│   └── plugin-privacy-crawler/  # ┘
├── .rot-balance/
│   ├── compliance/
│   │   ├── checks/              # 13 YAML domain definitions (116 checks)
│   │   ├── agents/              # AI agent personas (gdpr-inspector, dpo-advisor)
│   │   ├── workflows/           # Compliance workflow definitions
│   │   └── scoring/             # Scoring model configuration
│   ├── core/
│   │   ├── agents/              # Core agents (rot-master)
│   │   └── config.yaml          # User configuration
│   └── security/
│       ├── agents/              # Security agents (key-guardian, crypto-auditor)
│       └── workflows/           # Security workflows (rotate-keys, secret-sync)
├── skills/                      # 6 composable skill definitions
├── commands/                    # Command routing (rot-master)
├── Dockerfile                   # Multi-stage production image
├── .github/workflows/
│   ├── ci.yml                   # Build + test (Node 20, 22)
│   └── release.yml              # Tag → Docker + npm + GitHub Release
└── homebrew/                    # Homebrew formula template
```

### Stats

| Metric | Count |
|--------|------:|
| Packages | 27 |
| TypeScript LOC | 43,920 |
| Test LOC | 18,772 |
| Tests | 1,014 |
| AI Adapters | 13 |
| SaaS Plugins | 11 |
| Plugin Actions | 131 |
| GDPR Domains | 13 |
| Compliance Checks | 116 |
| Security Gates | 9 |
| Secret Patterns | 8 |

### Writing a Plugin

Every plugin implements the `Plugin` interface:

```typescript
import type { Plugin, PluginConfig, ActionResult, UndoFunction } from "@rot-balance/core";

export class MyPlugin implements Plugin {
  readonly name = "my-plugin";
  readonly version = "0.1.0";
  readonly description = "My custom plugin";
  readonly actions = {
    "my-action": {
      name: "my-action",
      description: "Does something",
      inputSchema: { type: "object", properties: { ... }, required: [...] },
      outputSchema: { type: "object", properties: { ... } },
      idempotent: true,
      reversible: true,
      dryRunSupported: false,
    },
  };

  async initialize(config: PluginConfig): Promise<void> { /* setup clients */ }
  async execute(action: string, params: Record<string, unknown>): Promise<ActionResult> { /* run it */ }
  async rollback(action: string, params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    return async () => { /* undo it */ };
  }
  async discover?(config: PluginConfig): Promise<DiscoveryResult> { /* find resources */ }
  async destroy?(): Promise<void> { /* cleanup */ }
}
```

### Writing an AI Adapter

```typescript
import type { AIEngineAdapter, GenerateParams, GenerateResult } from "@rot-balance/core";

export class MyAdapter implements AIEngineAdapter {
  readonly name = "my-engine";
  async generate<T>(params: GenerateParams): Promise<GenerateResult<T>> { /* call your LLM */ }
  async healthCheck(): Promise<HealthCheckResult> { /* verify connectivity */ }
}
```

---

## Roadmap

- [ ] **Remediation engine** — Auto-fix compliance failures (e.g., enable S3 encryption when ES-001 fails)
- [ ] **Continuous monitoring** — Scheduled scans with drift detection and alerting
- [ ] **SOC 2 / ISO 27001 modules** — Extend compliance beyond GDPR
- [ ] **Terraform state integration** — Read Terraform state for infrastructure-aware compliance
- [ ] **Web dashboard** — Visual compliance scoring and trend tracking
- [ ] **Webhook triggers** — React to CloudTrail events, GitHub webhooks, Slack commands
- [ ] **Multi-tenant mode** — Scan multiple AWS accounts / GitHub orgs in one report

---

## Contributing

Contributions are welcome. Please read our contribution guidelines before submitting a PR.

```bash
# Run the full CI pipeline locally
pnpm install
pnpm run build
pnpm run test
pnpm run typecheck
pnpm run lint
```

---

## Acknowledgments

- **[pm-skills](https://github.com/phuryn/pm-skills)** — The structured skill/command/plugin architecture pattern and the philosophy of encoding domain expertise into repeatable, composable frameworks.
- **[GDPR.eu](https://gdpr.eu/)** — Reference source for EU Regulation 2016/679 article mapping and compliance check definitions.

---

## License

[MIT](LICENSE) — arbade
