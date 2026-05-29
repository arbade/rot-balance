<p align="center">
  <h1 align="center">rot-balance</h1>
</p>

<p align="center">
  <strong>AI-Driven Workflow Orchestration with Transactional Safety</strong><br/>
  Multi-model &bull; Multi-cloud &bull; Zero-knowledge security &bull; Every step is reversible
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/rot-balance"><img src="https://img.shields.io/npm/v/rot-balance?color=blue&style=flat-square" alt="npm" /></a>
  <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-yellow?style=flat-square" alt="MIT License" /></a>
  <a href="https://github.com/arbade/rot-balance"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen?style=flat-square" alt="PRs Welcome" /></a>
</p>

---

**rot-balance** orchestrates multi-step workflows across cloud providers and SaaS platforms using AI. If anything fails mid-workflow, it automatically rolls back every completed step in reverse order — like a database transaction, but for your entire infrastructure.

```
BEGIN
  Step 1: AWS  → create new access key         ✓ (rollback registered)
  Step 2: K8s  → update secret                 ✓ (rollback registered)
  Step 3: CI   → update GitHub Actions secret   ✗ FAILED
ROLLBACK
  Undo Step 2: K8s  → restore old secret       ✓
  Undo Step 1: AWS  → delete new key           ✓
DONE — zero drift, zero orphaned credentials
```

## Install

```bash
npm install -g rot-balance
```

**Requirements:** Node.js >= 20.0.0

## Quick Start

### 1. Initialize your project

```bash
rot-balance init
```

The interactive wizard walks you through selecting cloud providers, AI engine, and plugins. It generates a `rot-balance.config.yaml` with `$ENV_VAR` references — raw secrets are never stored in config files.

```bash
# Non-interactive
rot-balance init --yes --plugins aws,github,slack --engine anthropic
```

### 2. Discover your infrastructure

Scan all configured providers and build an inventory of every credential, secret, key, and resource:

```bash
rot-balance discover
rot-balance discover --providers aws,github
rot-balance discover --json --output inventory.json
```

### 3. Plan with AI

Describe what you want in natural language and let AI generate a workflow plan:

```bash
rot-balance plan --goal "Rotate all AWS IAM keys older than 90 days"
rot-balance plan --goal "Sync secrets from AWS Secrets Manager to K8s and GitHub Actions"
rot-balance plan --goal "Run a full GDPR compliance audit on our AWS account"
```

Or use a predefined template:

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

### 5. Monitor and rollback

```bash
rot-balance status                  # execution state & progress
rot-balance rollback                # manual LIFO undo
```

## End-to-End Example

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

## How It Works

rot-balance follows a **Plan → Approve → Execute → Verify** cycle:

```
  ┌─────────┐    ┌──────────┐    ┌─────────┐    ┌────────┐
  │  PLAN   │───>│ APPROVE  │───>│ EXECUTE │───>│ VERIFY │
  │ AI gen  │    │ Human or │    │ Step by │    │ State  │
  │ or YAML │    │ auto     │    │ step    │    │ check  │
  └─────────┘    └──────────┘    └────┬────┘    └────────┘
                                      │
                                      v
                                 ┌─────────┐
                                 │ROLLBACK │ <── on failure
                                 │  (LIFO) │
                                 └─────────┘
```

Every successful step registers an undo function. On any failure, the Rollback Engine unwinds completed steps in LIFO order — like `ROLLBACK` in SQL.

## Architecture

rot-balance is a monorepo with **27 packages**:

| Layer | Packages | Description |
|-------|:--------:|-------------|
| **Core** | 1 | Orchestrator, StateMachine, RollbackEngine, AgentRuntime, ComplianceScanner, SecretBox |
| **CLI** | 1 | 7 commands: `init`, `discover`, `plan`, `apply`, `status`, `rollback`, `agent` |
| **MCP Server** | 1 | IDE integration (Cursor, VS Code Copilot, JetBrains) |
| **AI Adapters** | 13 | Anthropic, OpenAI, Google, Azure, Bedrock, Mistral, Cohere, Groq, DeepSeek, xAI, Ollama, OpenRouter, CLI Bridge |
| **Plugins** | 11 | AWS, GitHub, Slack, Kubernetes, GCP, Azure, Jira, Linear, Bitbucket, GitLab, Privacy Crawler |

## Plugins — 11 plugins, 131 actions

Every mutating action registers a rollback function for transactional safety.

| Plugin | Actions | Capabilities |
|--------|:-------:|-------------|
| **AWS** | 19 | IAM keys, Secrets Manager, SSM, Lambda, STS, S3 encryption audit, CloudTrail, KMS rotation, MFA enforcement |
| **GitHub** | 24 | Repo/org/environment secrets, issues, PRs, branches, workflows, releases, branch protection |
| **Slack** | 14 | Messages, channels, reactions, files, threads |
| **Kubernetes** | 12 | Secrets, ConfigMaps, deployments, rollouts, pods, namespaces |
| **GCP** | 12 | Service account keys, Secret Manager, IAM bindings, Cloud Run |
| **Azure** | 12 | App registrations, client secrets, Key Vault, RBAC, resource groups |
| **Jira** | 10 | Issues, sprints, epics, JQL search, transitions, watchers |
| **Linear** | 9 | Issues, projects, cycles, labels, comments |
| **Bitbucket** | 9 | Pipeline variables, branch restrictions, workspace security scan |
| **GitLab** | 8 | CI/CD variables, protected branches, project settings, group security scan |
| **Privacy Crawler** | 2 | Crawl URLs and verify GDPR Art. 12-14 transparency requirements |

## AI Engines — 13 adapters

Supports automatic fallback chains. If your primary model is unavailable, it seamlessly falls back:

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

| Adapter | Provider | Models |
|---------|----------|--------|
| `anthropic` | Anthropic | Claude Opus, Sonnet, Haiku |
| `openai` | OpenAI | GPT-4o, o1, o3, o4-mini |
| `google` | Google | Gemini 2.5 Pro, Flash |
| `azure` | Azure OpenAI | GPT-4o, Phi-4 |
| `bedrock` | AWS Bedrock | Claude, Titan, Llama |
| `mistral` | Mistral AI | Mistral Large, Medium |
| `cohere` | Cohere | Command R+ |
| `groq` | Groq | Llama, Mixtral |
| `deepseek` | DeepSeek | DeepSeek V3, Coder |
| `xai` | xAI | Grok |
| `ollama` | Ollama | Any GGUF model (fully offline) |
| `openrouter` | OpenRouter | 100+ models |
| `cli-bridge` | Local CLI | gemini, claude CLI tools |

## GDPR Compliance Scanner

Built-in scanner covering **116 checks across 13 domains** against EU Regulation 2016/679:

| Domain | Checks | GDPR Articles |
|--------|:------:|---------------|
| Transparency & Privacy Notices | 16 | Art. 12, 13, 14 |
| Privacy by Design & Default | 10 | Art. 5, 25 |
| Consent Management | 7 | Art. 6, 7, 8 |
| Data Inventory & Mapping | 8 | Art. 30 |
| DSAR Readiness | 8 | Art. 15, 16, 17, 20 |
| Extended Rights | 12 | Art. 18-22, 77 |
| Processor Management | 12 | Art. 24-29 |
| DPIA Process | 10 | Art. 35, 36 |
| Breach Notification | 6 | Art. 33, 34 |
| DPO Designation | 5 | Art. 37, 38, 39 |
| Cross-Border Transfer | 7 | Art. 44-49 |
| Data Retention | 6 | Art. 5(1)(e), 17 |
| Encryption & Security | 9 | Art. 32 |

```bash
rot-balance plan --goal "Run a full GDPR compliance audit"
rot-balance apply
```

## Skills & Agents

rot-balance includes a multi-agent system with specialized AI agents:

| Agent | Role |
|-------|------|
| **rot-master** | Master orchestrator — routes goals to specialized agents |
| **key-guardian** | Key rotation & credential management |
| **crypto-auditor** | Encryption & security audit |
| **cloud-sentinel** | Multi-cloud threat detection & cross-account correlation |
| **infra-mapper** | Infrastructure discovery & architecture diagrams |

### 8 Composable Skills

| Skill | What it does |
|-------|-------------|
| `key-rotation` | Discover stale credentials, rotate them with transactional rollback |
| `secret-sync` | Synchronize secrets across cloud providers and CI/CD platforms |
| `security-audit` | Comprehensive security posture assessment |
| `gdpr-audit` | Full GDPR compliance audit across 13 domains, 116 checks |
| `gdpr-quick-check` | Fast compliance temperature check (~5 min) |
| `compliance-report` | Generate formatted compliance report from audit data |
| `cloud-security-audit` | Multi-account CloudTrail/Activity Log/Audit Log analysis with 8 threat detection categories |
| `infra-scan` | Scan infrastructure and generate draw.io architecture diagrams with official AWS/Azure/GCP icons |

### Claude Code Integration

Use rot-balance skills directly from Claude Code:

```
/rot-balance:rot-master              # Main menu
/rot-balance:infra-scan              # Architecture diagram
/rot-balance:gdpr-audit              # GDPR audit
/rot-balance:cloud-security-audit    # Cloud security
/rot-balance:key-rotation            # Key rotation
```

### MCP Server — IDE Integration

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

Works with Cursor, VS Code Copilot, JetBrains AI, and any MCP-compatible tool.

## Infrastructure Diagrams

The `infra-scan` skill generates professional architecture diagrams using **official cloud provider icons**:

- **AWS**: Official `mxgraph.aws4.*` stencils (VPC groups, EC2, RDS, Lambda, S3, ALB, etc.)
- **Azure**: Official `img/lib/azure2/*` SVG icons (VMs, SQL Database, AKS, Functions, etc.)
- **GCP**: Official `mxgraph.gcp2.*` hex icons (Compute Engine, Cloud SQL, GKE, Cloud Functions, etc.)

Output formats:
- **draw.io XML** (`.drawio`) — Open in [app.diagrams.net](https://app.diagrams.net) or draw.io desktop
- **Mermaid text** (`.mmd`) — Viewable in GitHub, VS Code, or any Mermaid renderer

```bash
rot-balance agent --workflow infra-scan
```

## Security Model

### SecretBox — Zero-Knowledge Wrapper

```typescript
const secret = new SecretBox("sk-ant-api03-...");

secret.toString()    // "[REDACTED]"
secret.toJSON()      // "[REDACTED]"
JSON.stringify(obj)  // {"key": "[REDACTED]"}

secret.unwrap()      // "sk-ant-api03-..." (explicit access only)
secret.destroy()     // zero-fills internal buffer
```

### 9 Execution Security Gates

Every workflow step passes through 9 validation gates:

1. **Policy Validation** — workflow must match execution policy
2. **Plugin Existence** — referenced plugin must be registered
3. **Action Declaration** — action must exist in plugin.actions
4. **Parameter Schema** — validated against JSON Schema
5. **Env Var Allowlist** — only policy-approved env vars
6. **AI Parameter Policy** — AI-generated params blocked unless allowed
7. **Path Safety** — prototype pollution prevention
8. **Sequence Integrity** — steps must be 1..N contiguous
9. **Dependency Graph** — no circular or forward dependencies

### Secret Detection — 8 patterns

Blocks exposure of AWS keys, GitHub tokens, Slack tokens, OpenAI keys, Anthropic keys, JWTs, and high-entropy strings.

## Configuration

```yaml
version: "1"

ai:
  engine: anthropic
  model: claude-sonnet-4-20250514
  fallback:
    engine: openai
    model: gpt-4o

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
```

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

## Programmatic Usage

```typescript
import { Orchestrator, ComplianceScanner, SecretBox } from "@rot-balance/core";
import { AwsPlugin } from "@rot-balance/plugin-aws";
import { GitHubPlugin } from "@rot-balance/plugin-github";
import { AnthropicAdapter } from "@rot-balance/ai-anthropic";

// Initialize
const orchestrator = new Orchestrator();
orchestrator.registerPlugin("aws", new AwsPlugin());
orchestrator.registerPlugin("github", new GitHubPlugin());
orchestrator.setAIEngine(new AnthropicAdapter());

// Plan and execute
const plan = await orchestrator.plan("Rotate deploy-bot AWS keys");
const result = await orchestrator.apply(plan);

if (result.status === "failed") {
  console.log("Rolled back:", result.rollbackResults);
}
```

## Docker

```bash
docker run --rm \
  -e AWS_ACCESS_KEY_ID=$AWS_ACCESS_KEY_ID \
  -e AWS_SECRET_ACCESS_KEY=$AWS_SECRET_ACCESS_KEY \
  ghcr.io/arbade/rot-balance plan --goal "security audit"
```

## Packages

All packages are published under the `@rot-balance` scope:

| Package | npm | Description |
|---------|-----|-------------|
| `rot-balance` | [![npm](https://img.shields.io/npm/v/rot-balance?style=flat-square)](https://www.npmjs.com/package/rot-balance) | CLI tool |
| `@rot-balance/core` | [![npm](https://img.shields.io/npm/v/@rot-balance/core?style=flat-square)](https://www.npmjs.com/package/@rot-balance/core) | Core engine |
| `@rot-balance/mcp-server` | [![npm](https://img.shields.io/npm/v/@rot-balance/mcp-server?style=flat-square)](https://www.npmjs.com/package/@rot-balance/mcp-server) | MCP IDE integration |
| `@rot-balance/ai-anthropic` | [![npm](https://img.shields.io/npm/v/@rot-balance/ai-anthropic?style=flat-square)](https://www.npmjs.com/package/@rot-balance/ai-anthropic) | Anthropic Claude adapter |
| `@rot-balance/ai-openai` | [![npm](https://img.shields.io/npm/v/@rot-balance/ai-openai?style=flat-square)](https://www.npmjs.com/package/@rot-balance/ai-openai) | OpenAI adapter |
| `@rot-balance/ai-google` | [![npm](https://img.shields.io/npm/v/@rot-balance/ai-google?style=flat-square)](https://www.npmjs.com/package/@rot-balance/ai-google) | Google Gemini adapter |
| `@rot-balance/plugin-aws` | [![npm](https://img.shields.io/npm/v/@rot-balance/plugin-aws?style=flat-square)](https://www.npmjs.com/package/@rot-balance/plugin-aws) | AWS IAM, Secrets Manager, security audit |
| `@rot-balance/plugin-github` | [![npm](https://img.shields.io/npm/v/@rot-balance/plugin-github?style=flat-square)](https://www.npmjs.com/package/@rot-balance/plugin-github) | GitHub secrets, issues, PRs, workflows |
| `@rot-balance/plugin-kubernetes` | [![npm](https://img.shields.io/npm/v/@rot-balance/plugin-kubernetes?style=flat-square)](https://www.npmjs.com/package/@rot-balance/plugin-kubernetes) | K8s secrets, deployments, rollouts |

[View all 27 packages on npm →](https://www.npmjs.com/org/rot-balance)

## Contributing

```bash
git clone https://github.com/arbade/rot-balance.git
cd rot-balance
pnpm install
pnpm run build      # build all 27 packages
pnpm run test       # run all tests
pnpm run typecheck  # TypeScript strict mode
```

## License

[MIT](https://github.com/arbade/rot-balance/blob/main/LICENSE)
