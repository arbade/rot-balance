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
</p>

<p align="center">
  <code>npm install -g rot-balance</code>
</p>

---

> **rot-balance** treats infrastructure operations as database transactions. It orchestrates multi-step workflows across cloud providers and SaaS platforms using AI, and if anything fails mid-workflow, it automatically rolls back every completed step in reverse order. It ships with a **MITRE ATT&CK-mapped cloud security scanner**, a **116-check GDPR compliance auditor**, and a **professional infrastructure diagramming engine** that outputs draw.io files with official AWS/Azure/GCP icons.

---

## Table of Contents

- [Why rot-balance?](#why-rot-balance)
- [How It Works](#how-it-works)
- [Architecture](#architecture)
- [Quick Start](#quick-start)
- [Cloud Security Audit](#cloud-security-audit)
- [Infrastructure Diagrams](#infrastructure-diagrams)
- [GDPR Compliance Scanner](#gdpr-compliance-scanner)
- [Plugins](#plugins)
- [AI Engines](#ai-engines)
- [Security Model](#security-model)
- [Skills & Agents](#skills--agents)
- [IDE Integration (MCP)](#ide-integration-mcp)
- [CLI Reference](#cli-reference)
- [Configuration](#configuration)
- [Programmatic Usage](#programmatic-usage)
- [Development](#development)
- [Roadmap](#roadmap)
- [License](#license)

---

## Why rot-balance?

A single key rotation touches AWS IAM, GitHub Actions, Kubernetes, and Slack &mdash; four platforms, eight API calls, all of which must succeed atomically. If step 3 fails but steps 1 and 2 already ran, you have orphaned credentials and configuration drift.

**rot-balance treats every operation as a transaction:**

```
BEGIN                                          # lock acquired
  Step 1: AWS  -> create new access key        ok (rollback: delete key)
  Step 2: K8s  -> update secret                ok (rollback: restore old)
  Step 3: CI   -> update GitHub Actions secret  FAILED
ROLLBACK                                       # automatic LIFO undo
  Undo Step 2: K8s  -> restore old secret      ok
  Undo Step 1: AWS  -> delete new key          ok
DONE -- zero drift, zero orphaned credentials
```

### How it compares

| Capability | rot-balance | Terraform | Vault | Shell scripts |
|---|:---:|:---:|:---:|:---:|
| Transactional rollback (LIFO) | Yes | Partial | No | No |
| AI-driven plan generation | 13 models | No | No | No |
| Multi-SaaS orchestration | 11 plugins, 131 actions | Provider-scoped | Secrets only | Ad hoc |
| MITRE ATT&CK cloud audit | 60+ rules, 8 categories | No | No | No |
| GDPR compliance scanner | 116 checks, 13 domains | No | No | No |
| Infrastructure diagrams (draw.io) | Official icons | No | No | No |
| Zero-knowledge secrets | SecretBox | State file | Centralized | .env |
| MCP IDE integration | Native | No | No | No |

---

## How It Works

rot-balance follows a **Plan, Approve, Execute, Verify** cycle:

```mermaid
flowchart LR
    A[Plan] -->|AI or YAML| B[Approve]
    B -->|Human or auto| C[Execute]
    C -->|Step by step| D[Verify]
    C -->|On failure| E[Rollback]
    E -->|LIFO undo| F[Rolled Back]
    D -->|All passed| G[Completed]
```

1. **Plan** &mdash; Describe your goal in natural language or use a predefined YAML template. The AI engine generates a multi-step execution plan.
2. **Approve** &mdash; Review every step before execution. In CI/CD, use `--auto-approve`.
3. **Execute** &mdash; Each step runs through the Orchestrator with 9 security gates. Every successful step registers a rollback function.
4. **Verify** &mdash; The state machine tracks progress. The checkpointer persists state to survive crashes.
5. **Rollback** &mdash; On any failure, the RollbackEngine unwinds completed steps in LIFO order, like `ROLLBACK` in SQL.

---

## Architecture

```mermaid
graph TB
    subgraph Interfaces
        CLI[CLI - 7 commands]
        MCP[MCP Server]
        Skills[Skills & Agents]
    end

    subgraph Core["@rot-balance/core"]
        Orchestrator
        StateMachine[State Machine - 8 states]
        Rollback[Rollback Engine - LIFO]
        AgentRT[Agent Runtime]
        WorkflowRunner[Workflow Runner]
        Checkpointer
        LockMgr[Lock Manager]
        Compliance[Compliance Scanner]
    end

    subgraph Security
        SecretBox[SecretBox - zero knowledge]
        Policy[Execution Policy - 9 gates]
        Guard[AI Output Guard]
        Sanitizer[Sanitizer - 8 patterns]
    end

    subgraph Adapters["AI Adapters (13)"]
        Anthropic & OpenAI & Google & Azure_AI[Azure OpenAI]
        Bedrock & Mistral & Cohere & Groq
        DeepSeek & xAI & Ollama & OpenRouter & CLIBridge[CLI Bridge]
    end

    subgraph Plugins["Plugins (11 - 131 actions)"]
        AWS & GitHub & Slack & K8s[Kubernetes]
        GCP & Azure_P[Azure] & Jira & Linear
        Bitbucket & GitLab & Privacy[Privacy Crawler]
    end

    CLI --> Core
    MCP --> Core
    Skills --> Core
    Core --> Security
    Core --> Adapters
    Core --> Plugins
```

### Core Engine

| Component | Purpose |
|---|---|
| **Orchestrator** | Executes workflows step-by-step, resolves parameters, manages plugin lifecycle |
| **StateMachine** | 8-state FSM: `pending` &rarr; `running` &rarr; `completed` / `failed` &rarr; `rolling_back` &rarr; `rolled_back` |
| **RollbackEngine** | Stores undo functions in a LIFO stack; executes reverse on failure |
| **AgentRuntime** | Runs multi-turn AI agents with tool calling, handoffs, and turn limits |
| **WorkflowRunner** | Orchestrates multi-phase pipelines with phase gates and agent coordination |
| **Checkpointer** | Persists execution state to `.rot-balance/state.json` (file mode `0o600`) |
| **LockManager** | PID-based file lock prevents concurrent execution |
| **ComplianceScanner** | Bridges YAML compliance definitions to runtime plugins for autonomous auditing |

### State Machine

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> running : start()
    running --> completed : complete()
    running --> failed : fail()
    failed --> rolling_back : rollback()
    rolling_back --> rolled_back : success
    rolling_back --> partially_failed : partial failure
```

---

## Quick Start

### Install

```bash
npm install -g rot-balance
```

**Requirements:** Node.js >= 20.0.0

### 1. Initialize

```bash
rot-balance init
```

The interactive wizard walks you through selecting cloud providers, AI engine, and plugins. It generates `rot-balance.config.yaml` with `$ENV_VAR` credential references &mdash; raw secrets are never stored in config files.

```bash
# Non-interactive
rot-balance init --yes --plugins aws,github,slack --engine anthropic
```

### 2. Discover

Scan all configured providers and build a resource inventory:

```bash
rot-balance discover
rot-balance discover --providers aws,github
rot-balance discover --json --output inventory.json
```

### 3. Plan

Describe your goal in natural language:

```bash
rot-balance plan --goal "Rotate all AWS IAM keys older than 90 days"
rot-balance plan --goal "Sync secrets from AWS Secrets Manager to K8s and GitHub Actions"
rot-balance plan --goal "Run a full GDPR compliance audit on our AWS account"
```

Or use a template:

```bash
rot-balance plan --template key-rotation
rot-balance plan --template secret-sync
```

### 4. Execute

```bash
rot-balance apply                   # interactive approval per step
rot-balance apply --dry-run         # validate without executing
rot-balance apply --auto-approve    # CI/CD mode
```

### 5. Rollback

```bash
rot-balance status                  # execution state and progress
rot-balance rollback                # manual LIFO undo
```

### End-to-end example

```bash
$ rot-balance plan --goal "Rotate the AWS access key for user deploy-bot"

Plan generated (4 steps):
  1. aws/create-access-key        -> create new key for deploy-bot
  2. kubernetes/update-secret     -> update K8s secret with new key
  3. github/update-secret         -> update GitHub Actions secret
  4. aws/deactivate-access-key    -> deactivate old key

$ rot-balance apply

  Step 1/4: aws/create-access-key .............. ok (rollback registered)
  Step 2/4: kubernetes/update-secret ........... ok (rollback registered)
  Step 3/4: github/update-secret ............... FAILED (403 Forbidden)

  Initiating rollback...
  Undo 2/4: kubernetes/update-secret ........... ok (restored)
  Undo 1/4: aws/create-access-key .............. ok (deleted)

  Status: rolled_back (0 drift, 0 orphaned credentials)
```

---

## Cloud Security Audit

Multi-account, multi-cloud threat detection mapped to the **MITRE ATT&CK Cloud Matrix**. Analyzes CloudTrail, Azure Activity Logs, and GCP Cloud Audit Logs over a configurable time window.

### 8-Category Threat Taxonomy

```mermaid
graph LR
    subgraph Detection["8-Category Threat Taxonomy"]
        C1[1. Identity & Access<br/>T1078, T1110]
        C2[2. IAM Mutations<br/>T1136, T1098]
        C3[3. Defense Evasion<br/>T1562]
        C4[4. Data Exfiltration<br/>T1537]
        C5[5. Network Tampering<br/>T1562.007]
        C6[6. Resource Hijacking<br/>T1496]
        C7[7. Anomaly Detection<br/>T1087, T1580]
        C8[8. Service-Specific<br/>KMS, Secrets, S3]
    end
```

| Category | Examples | Severity |
|---|---|---|
| **Identity & Access** | Console login without MFA, root activity, impossible travel, brute force | CRITICAL |
| **IAM Mutations** | User/role creation, policy attachment, MFA removal, privilege escalation | CRITICAL |
| **Defense Evasion** | CloudTrail tampering, Config disabled, flow log deletion, KMS key deletion | CRITICAL |
| **Data Exfiltration** | S3 public access, snapshot sharing, public bucket policies | CRITICAL |
| **Network Tampering** | Security groups opened to 0.0.0.0/0, NACL changes, VPC peering | CRITICAL |
| **Resource Hijacking** | Mass instance creation (crypto mining), SSH key imports, GPU instances | HIGH |
| **Anomaly Detection** | Datacenter IPs, TOR exit nodes, off-hours activity, AccessDenied spikes | HIGH |
| **Service-Specific** | KMS decrypt spikes, Secrets Manager access, S3 mass fetch, cost recon | MEDIUM-HIGH |

### Key capabilities

- **60+ detection rules** with MITRE ATT&CK technique IDs (T1078, T1562, T1537, etc.)
- **Cross-account correlation**: shared IPs, synchronized timing, failed federation, user agent patterns
- **False positive filtering**: service-linked roles, CI/CD pipelines, IaC tools, SCP denials
- **Remediation commands**: every finding includes a specific CLI command to fix it
- **Interactive checkpoints**: pause after each phase for user direction
- **Notifications**: Slack (via plugin) or Microsoft Teams (Adaptive Card webhook)
- **Reports**: Markdown + PDF with verdict (CLEAN / SUSPICIOUS / COMPROMISED)

```bash
rot-balance agent --workflow cloud-security-audit
```

---

## Infrastructure Diagrams

Scans cloud infrastructure and generates professional architecture diagrams using **official cloud provider icon libraries**.

```mermaid
graph TB
    subgraph AWS["AWS - us-east-1"]
        subgraph VPC["VPC: prod-vpc (10.0.0.0/16)"]
            subgraph Public["Public Subnet"]
                ALB[ALB: prod-alb]
                NAT[NAT Gateway]
            end
            subgraph Private["Private Subnet"]
                EC2_1[EC2: web-1]
                EC2_2[EC2: web-2]
            end
            subgraph Data["Data Subnet"]
                RDS[(RDS: prod-db<br/>PostgreSQL 15)]
                Redis[ElastiCache]
            end
        end
        S3[(S3: prod-assets)]
        Lambda{{Lambda: resize-img}}
    end

    Internet((Internet)) --> ALB
    ALB --> EC2_1 & EC2_2
    EC2_1 & EC2_2 --> RDS
    EC2_1 & EC2_2 --> Redis
    Lambda --> S3
```

### Output formats

| Format | File | Opens with |
|---|---|---|
| **draw.io XML** | `.drawio` | [app.diagrams.net](https://app.diagrams.net), draw.io desktop |
| **Mermaid** | `.mmd` | GitHub, VS Code, any Mermaid renderer |
| **Inventory** | `.md` | Any markdown viewer |

### Official icon libraries

| Provider | Library | Icon count |
|---|---|---|
| **AWS** | `mxgraph.aws4.*` (EC2, RDS, Lambda, S3, ALB, VPC groups, etc.) | 1,000+ |
| **Azure** | `img/lib/azure2/*` SVGs (VMs, SQL, AKS, Functions, Storage, etc.) | 500+ |
| **GCP** | `mxgraph.gcp2.*` hex icons (Compute Engine, Cloud SQL, GKE, etc.) | 70+ |

### 15 automated security checks

During resource discovery, the scanner detects and flags:

- Open security groups (SSH/RDP/all ports to 0.0.0.0/0)
- Publicly accessible databases
- Unencrypted storage and databases
- Load balancers without WAF
- Default VPC usage
- Orphaned volumes and unused IPs
- Missing VPC Flow Logs
- Containers running as root
- Lambda functions with admin IAM roles
- Buckets without versioning

```bash
rot-balance agent --workflow infra-scan
```

---

## GDPR Compliance Scanner

**116 checks across 13 domains** mapped against EU Regulation 2016/679. Coverage: 36 of 46 operational GDPR articles (78%).

```mermaid
pie title GDPR Coverage by Chapter
    "Ch.2 Principles (7/7)" : 7
    "Ch.3 Data Subject Rights (11/12)" : 11
    "Ch.4 Controller/Processor (13/20)" : 13
    "Ch.5 International Transfers (5/7)" : 5
```

### Domains

| # | Domain | Weight | Checks | GDPR Articles |
|---|---|:---:|:---:|---|
| 1 | Transparency & Privacy Notices | 9% | 16 | Art. 12, 13, 14 |
| 2 | Privacy by Design & Default | 7% | 10 | Art. 5, 25 |
| 3 | Consent Management | 8% | 7 | Art. 6, 7, 8 |
| 4 | Data Inventory & Mapping | 8% | 8 | Art. 30 |
| 5 | DSAR Readiness | 8% | 8 | Art. 15-17, 20 |
| 6 | Extended Rights | 7% | 12 | Art. 18-22, 77 |
| 7 | Processor Management | 8% | 12 | Art. 24-29 |
| 8 | DPIA Process | 8% | 10 | Art. 35, 36 |
| 9 | Breach Notification | 8% | 6 | Art. 33, 34 |
| 10 | DPO Designation | 6% | 5 | Art. 37-39 |
| 11 | Cross-Border Transfer | 9% | 7 | Art. 44-49 |
| 12 | Data Retention | 8% | 6 | Art. 5(1)(e), 17 |
| 13 | Encryption & Security | 6% | 9 | Art. 32 |

### Scan types

- **Auto (24 checks)** &mdash; Fully autonomous: executes AWS security scans, crawls privacy notices, detects cloud regions
- **Hybrid (28 checks)** &mdash; Automated keyword analysis + AI quality evaluation
- **Interview (64 checks)** &mdash; Guided human attestation for organizational controls

### Scoring

```
score = status x severity_multiplier
     Pass = 1.0, Partial = 0.6, Fail = 0.0, N/A = excluded
     Critical = 1.5x, High = 1.2x, Medium = 1.0x
Grades: A (90-100), B (75-89), C (60-74), D (40-59), F (0-39)
```

```bash
rot-balance plan --goal "Run a full GDPR compliance audit"
rot-balance apply
```

---

## Plugins

**11 plugins** providing **131 actions**. Every mutating action registers a rollback function.

| Plugin | Actions | Reversible | Discovery | Key capabilities |
|---|:---:|:---:|:---:|---|
| **AWS** | 19 | 6 | Full | IAM keys, Secrets Manager, SSM, Lambda, STS, S3/CloudTrail/KMS/MFA/password policy audit |
| **GitHub** | 24 | 10 | Full | Repo/org/environment secrets, issues, PRs, branches, workflows, releases, branch protection |
| **Slack** | 14 | 6 | Full | Messages, channels, reactions, files, threads |
| **Kubernetes** | 12 | 6 | Full | Secrets, ConfigMaps, deployments, rollouts, pods, namespaces |
| **GCP** | 12 | 4 | Full | Service account keys, Secret Manager, IAM bindings, Cloud Run |
| **Azure** | 12 | 5 | Full | App registrations, client secrets, Key Vault, RBAC, resource groups |
| **Jira** | 10 | 4 | Partial | Issues, sprints, epics, JQL, transitions, watchers |
| **Linear** | 9 | 5 | Full | Issues, projects, cycles, labels, comments |
| **Bitbucket** | 9 | 3 | Full | Pipeline variables, branch restrictions, workspace security scan |
| **GitLab** | 8 | 2 | Full | CI/CD variables, protected branches, group security scan |
| **Privacy Crawler** | 2 | 0 | &mdash; | Crawl URLs, verify GDPR Art. 12-14 transparency |

<details>
<summary><strong>AWS plugin details (19 actions)</strong></summary>

**Credential management:** `create-access-key`, `deactivate-access-key`, `delete-access-key`, `get-caller-identity`, `assume-role`

**Secrets & parameters:** `put-secret`, `get-secret`, `put-parameter`, `get-parameter`, `create-iam-role`, `attach-role-policy`, `invoke-lambda`

**Security posture (GDPR Art. 32):** `check-s3-encryption`, `check-cloudtrail`, `check-kms-rotation`, `check-iam-password-policy`, `check-mfa-enforcement`, `check-access-key-age`, `security-posture-scan`
</details>

<details>
<summary><strong>GitHub plugin details (24 actions)</strong></summary>

**Secrets (3 scopes):** repo, org, and environment-level secrets + GitHub App client secrets

**Repository:** create repo, branches, files, branch protection rules

**Issues & PRs:** create/close/merge PRs, request reviewers, labels, comments

**CI/CD:** trigger/cancel workflows, create releases
</details>

---

## AI Engines

**13 adapters** with automatic fallback chains:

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
|---|---|---|---|
| `anthropic` | Anthropic | Claude Opus, Sonnet, Haiku | Structured output, streaming |
| `openai` | OpenAI | GPT-4o, o1, o3, o4-mini | Function calling, streaming |
| `google` | Google | Gemini 2.5 Pro, Flash | Structured output, streaming |
| `azure` | Azure OpenAI | GPT-4o, Phi-4 | Enterprise deployment |
| `bedrock` | AWS Bedrock | Claude, Titan, Llama | IAM auth, no API keys |
| `mistral` | Mistral AI | Large, Medium | EU-hosted |
| `cohere` | Cohere | Command R+ | RAG-optimized |
| `groq` | Groq | Llama, Mixtral | Ultra-fast inference |
| `deepseek` | DeepSeek | V3, Coder | Cost-efficient |
| `xai` | xAI | Grok | Real-time data |
| `ollama` | Local | Any GGUF model | Fully offline |
| `openrouter` | OpenRouter | 100+ models | Multi-provider routing |
| `cli-bridge` | Local CLI | gemini, claude | Bridge to local CLI tools |

---

## Security Model

### SecretBox &mdash; zero-knowledge wrapper

```typescript
const secret = new SecretBox("sk-ant-api03-...");

secret.toString()    // "[REDACTED]"
secret.toJSON()      // "[REDACTED]"
JSON.stringify(obj)  // {"key": "[REDACTED]"}
console.log(secret)  // SecretBox [REDACTED]

secret.unwrap()      // "sk-ant-api03-..." (explicit access only)
secret.destroy()     // zero-fills internal buffer
```

### 9 execution security gates

Every workflow step passes through:

```mermaid
flowchart TB
    Input[Step Input] --> G1[1. Policy validation]
    G1 --> G2[2. Plugin existence]
    G2 --> G3[3. Action declaration]
    G3 --> G4[4. Parameter schema]
    G4 --> G5[5. Env var allowlist]
    G5 --> G6[6. AI parameter policy]
    G6 --> G7[7. Path safety]
    G7 --> G8[8. Sequence integrity]
    G8 --> G9[9. Dependency graph]
    G9 --> Exec[Execute with rollback registration]
```

### Secret pattern detection

| Pattern | Example match |
|---|---|
| AWS Access Key ID | `AKIA` + 16 chars |
| AWS Secret Access Key | 40-char base64 |
| GitHub Token | `ghp_*`, `ghs_*` |
| Slack Token | `xoxb-*`, `xoxp-*` |
| OpenAI API Key | `sk-` + 20 chars |
| Anthropic API Key | `sk-ant-` + 80 chars |
| JWT | `eyJ` (3 dot-separated segments) |
| High-entropy strings | Shannon entropy > 4.5, length > 20 |

---

## Skills & Agents

### Agents

Each agent is an executable runtime persona: the orchestrator loads its system prompt and exposes only the plugin actions it is permitted to call (least-privilege). Auditors are read-only; only `key-guardian` may mutate credentials; `rot-master` and `dpo-advisor` coordinate/review and call no tools.

| Agent | Role | Plugin access | Temp |
|---|---|---|:---:|
| **rot-master** | Master orchestrator &mdash; routes goals to specialized agents | none (routing only) | 0.5 |
| **cloud-sentinel** | Multi-cloud security analyst &mdash; MITRE ATT&CK threat detection | aws, gcp, azure, slack (read-only + notify) | 0.2 |
| **infra-mapper** | Infrastructure mapping &mdash; resource discovery and architecture diagrams | aws, gcp, azure (read-only) | 0.2 |
| **key-guardian** | Key rotation and credential management | aws, gcp, azure, kubernetes (mutating) | 0.2 |
| **crypto-auditor** | Encryption and security audit | aws, gcp, azure, kubernetes (read-only) | 0.2 |
| **gdpr-inspector** | GDPR compliance auditor &mdash; 13 domains, 116 checks | privacy-crawler | 0.2 |
| **dpo-advisor** | Data Protection Officer advisor | none (review only) | 0.3 |

### Skills

| Skill | Purpose |
|---|---|
| `cloud-security-audit` | Multi-account threat detection with MITRE ATT&CK mapping, 60+ rules, cross-account correlation |
| `infra-scan` | Infrastructure scanning with official draw.io icons, 15 security checks |
| `gdpr-audit` | Full GDPR compliance audit across 13 domains, 116 checks |
| `gdpr-quick-check` | Fast compliance temperature check (~5 min) |
| `compliance-report` | Generate formatted compliance report from audit data |
| `key-rotation` | Discover stale credentials and rotate with transactional rollback |
| `secret-sync` | Synchronize secrets across cloud providers and CI/CD platforms |
| `security-audit` | Comprehensive encryption, access control, and logging audit |

### Workflows

Run a workflow with `rot-balance agent --workflow <id>`. Each phase runs its assigned specialist agent; gates pause for approval where a human checkpoint matters.

| Workflow (`id`) | Lead agent | Phases | Gate pattern |
|---|---|:---:|---|
| `rotate-keys` | key-guardian | 4 | auto &rarr; approval &rarr; approval &rarr; auto |
| `security-audit-deep` | crypto-auditor | 3 | auto &rarr; auto &rarr; auto |
| `gdpr-full-audit` | gdpr-inspector &rarr; dpo-advisor | 3 | auto &rarr; approval &rarr; auto |
| `cloud-security-audit` | cloud-sentinel | 3 | approval &rarr; auto &rarr; approval |
| `infra-scan` | infra-mapper | 3 | approval &rarr; auto &rarr; auto |

The generic `standard`, `party`, and `security-audit` templates remain available for general infrastructure work.

---

## IDE Integration (MCP)

The `@rot-balance/mcp-server` package enables rot-balance inside any MCP-compatible IDE:

```json
{
  "mcpServers": {
    "rot-balance": {
      "command": "npx",
      "args": ["@rot-balance/mcp-server"]
    }
  }
}
```

Works with **Cursor**, **VS Code Copilot**, **JetBrains AI**, and **Claude Code**.

### Claude Code slash commands

```
/rot-balance:rot-master              # main menu
/rot-balance:cloud-security-audit    # MITRE ATT&CK cloud audit
/rot-balance:infra-scan              # architecture diagram
/rot-balance:gdpr-audit              # GDPR compliance
/rot-balance:key-rotation            # credential rotation
/rot-balance:secret-sync             # secret synchronization
```

---

## CLI Reference

```
rot-balance <command> [options]

Commands:
  init          Initialize configuration        --yes --plugins --engine --ide
  discover      Scan providers for resources     --providers --output --json
  plan          Generate execution plan          --goal --template --engine --model
  apply         Execute plan                     --plan --dry-run --auto-approve
  status        Show execution state
  rollback      Undo completed steps             --run-id --auto-approve
  agent         Launch interactive AI agent       --workflow --agent --goal
```

---

## Configuration

```yaml
version: "1"

ai:
  engine: anthropic
  model: claude-sonnet-4-20250514
  fallback:
    engine: openai
    model: gpt-4o
    fallback:
      engine: ollama
      model: llama3.1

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
  slack:
    credentials:
      token: $SLACK_BOT_TOKEN

policy:
  maxSteps: 20
  maxDurationMs: 300000
  requireApproval: true
  allowedPlugins: [aws, github, slack, kubernetes]
  allowAIParameterGeneration: false
```

---

## Programmatic Usage

```typescript
import { Orchestrator, ComplianceScanner, SecretBox } from "@rot-balance/core";
import { AwsPlugin } from "@rot-balance/plugin-aws";
import { GitHubPlugin } from "@rot-balance/plugin-github";
import { AnthropicAdapter } from "@rot-balance/ai-anthropic";

const orchestrator = new Orchestrator();
orchestrator.registerPlugin("aws", new AwsPlugin());
orchestrator.registerPlugin("github", new GitHubPlugin());
orchestrator.setAIEngine(new AnthropicAdapter());

const plan = await orchestrator.plan("Rotate deploy-bot AWS keys");
const result = await orchestrator.apply(plan);

if (result.status === "failed") {
  console.log("Rolled back:", result.rollbackResults);
}
```

### Writing a plugin

```typescript
import type { Plugin, ActionResult } from "@rot-balance/core";

export class MyPlugin implements Plugin {
  readonly name = "my-plugin";
  readonly actions = {
    "do-something": {
      name: "do-something",
      description: "Does something",
      inputSchema: { type: "object", properties: {}, required: [] },
      reversible: true,
    },
  };

  async execute(action: string, params: Record<string, unknown>): Promise<ActionResult> { /* ... */ }
  async rollback(action: string, params: Record<string, unknown>, result: ActionResult) {
    return async () => { /* undo */ };
  }
}
```

---

## Development

```bash
git clone https://github.com/arbade/rot-balance.git
cd rot-balance
pnpm install
pnpm run build       # build all 27 packages
pnpm run test        # run test suites
pnpm run typecheck   # TypeScript strict mode
pnpm run lint        # Biome formatter
```

### Project structure

```
rot-balance/
  packages/
    core/                    Orchestrator, StateMachine, RollbackEngine, Security
    cli/                     CLI binary (7 commands, 8 skills, 7 agents)
    mcp-server/              MCP protocol server for IDE integration
    ai-{provider}/           13 AI engine adapters
    plugin-{provider}/       11 SaaS plugins (131 actions)
  skills/                    8 composable skill definitions
  .rot-balance/              Agent personas, workflows, compliance checks
  .github/workflows/         CI (Node 20, 22) + release pipeline
```

### npm packages

All packages are published under the `@rot-balance` scope on npm:

| Package | Description |
|---|---|
| [`rot-balance`](https://www.npmjs.com/package/rot-balance) | CLI tool |
| [`@rot-balance/core`](https://www.npmjs.com/package/@rot-balance/core) | Core engine |
| [`@rot-balance/mcp-server`](https://www.npmjs.com/package/@rot-balance/mcp-server) | MCP IDE integration |
| `@rot-balance/ai-*` | 13 AI adapters |
| `@rot-balance/plugin-*` | 11 SaaS plugins |

[View all packages &rarr;](https://www.npmjs.com/org/rot-balance)

---

## Roadmap

- [ ] Remediation engine &mdash; auto-fix compliance failures
- [ ] Continuous monitoring &mdash; scheduled scans with drift detection
- [ ] SOC 2 / ISO 27001 modules
- [ ] Terraform state integration
- [ ] Web dashboard for compliance scoring
- [ ] Webhook triggers (CloudTrail, GitHub, Slack)
- [ ] Multi-tenant mode (multiple AWS accounts / GitHub orgs)

---

## Contributing

Contributions are welcome. Please open an issue or submit a pull request.

```bash
pnpm install && pnpm run build && pnpm run test && pnpm run lint
```

---

## Acknowledgments

- **[pm-skills](https://github.com/phuryn/pm-skills)** &mdash; Structured skill/command architecture pattern
- **[MITRE ATT&CK](https://attack.mitre.org/)** &mdash; Cloud threat detection framework
- **[GDPR.eu](https://gdpr.eu/)** &mdash; EU Regulation 2016/679 reference

---

## License

[MIT](LICENSE)
