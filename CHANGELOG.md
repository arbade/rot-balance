# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [0.3.0] - 2026-06-01

### Added

**Executable specialist agents**
- The seven specialist personas (`rot-master`, `key-guardian`, `crypto-auditor`, `cloud-sentinel`, `infra-mapper`, `gdpr-inspector`, `dpo-advisor`) are now first-class runtime agents in `DEFAULT_AGENTS`, not documentation-only. The `AgentRuntime` loads, prompts, and tool-calls them directly. The five generic agents (`pm`, `architect`, `security`, `devops`, `qa`) are unchanged.
- Each specialist is wired to real plugin actions with least-privilege `allowedPlugins`/`allowedActions`: auditors (`crypto-auditor`, `cloud-sentinel`, `infra-mapper`) are read-only; `key-guardian` is the only agent permitted mutating credential actions; `rot-master` and `dpo-advisor` are coordination/review-only (`allowedPlugins: []`, zero tools).
- Five specialist workflow templates wiring those agents: `rotate-keys`, `security-audit-deep`, `gdpr-full-audit`, `cloud-security-audit`, `infra-scan`. The original `standard`, `party`, and `security-audit` templates are unchanged.

**Tests**
- `definitions.test.ts`: preservation checks (all 5 generic + 7 specialist agents and all workflow templates present) plus a wiring check that cross-validates every `allowedActions` key against the real `plugin.actions` of each plugin.
- `plugin-gitlab` and `plugin-bitbucket`: functional HTTP-mocked tests (happy path, auth headers, error mapping) in addition to the existing metadata tests.

### Changed

- All 27 packages bumped to `0.3.0`.

### Fixed

- `pnpm run lint` (and therefore CI) is green again: `biome.json` now ignores generated runtime state (`**/.rot-balance/**`) and scan outputs (`*inventory.json`) that tests rewrite.
- GDPR check-count corrected to **13 domains / 116 checks** across all command/skill wrapper descriptions (previously some still read "8 domains / 56 checks"); GDPR quick-check corrected to 13 questions.

### Removed

- Untracked accidentally-committed artifacts from version control (debug `test-ai.js` scripts, duplicate `*inventory.json` scan outputs, `memory-export.md`, runtime `plan.json`/`state.json`). Files remain on disk; they are now git-ignored.

## [0.2.0] - 2026-05-30

### Added

**Cloud Security Audit**
- MITRE ATT&CK technique IDs mapped to all 60+ detection rules (T1078, T1098, T1136, T1537, T1562, T1496, etc.)
- Prerequisites section with required IAM permissions and CLI version matrix
- 3 interactive user checkpoints (account discovery, log collection, threat detection)
- False positive filtering rules for 8 common noise patterns (service-linked roles, CI/CD pipelines, IaC tools, SCP denials)
- Remediation command mapping for 10 finding types (MFA enablement, SG restriction, CloudTrail re-enable, etc.)
- Follow-up suggestions linking to related skills after audit completion
- Trigger phrases in skill description for automatic activation

**Infrastructure Diagrams**
- 20+ new resource discovery commands (ECR, VPC Flow Logs, WAF, GuardDuty, Private Endpoints, Managed Identities, VPN tunnels, etc.)
- 8 new relationship mappings (ASG to Launch Template, WAF to ALB, VPC Endpoint to Service, etc.)
- 15 automated security observation checks (open SGs, public databases, unencrypted storage, default VPC, orphaned volumes, missing Flow Logs, etc.)
- Azure and GCP Mermaid diagram examples (previously AWS only)
- Prerequisites section with IAM permissions matrix
- 2 interactive user checkpoints (discovery summary, security observations)
- Follow-up suggestions

**Both Skills**
- Output-first design pattern (report template before instructions)
- Named frameworks (8-Category Threat Taxonomy, MITRE ATT&CK Cloud Matrix)
- Checkpoint-driven interaction model
- Trigger phrases for auto-activation

**Infrastructure**
- Official draw.io icon libraries for all 3 providers (AWS `mxgraph.aws4.*`, Azure `img/lib/azure2/*`, GCP `mxgraph.gcp2.*`)
- Provider-specific group/container shapes (AWS VPC groups, Azure swimlane containers, GCP styled containers)
- 3 provider-specific XML templates with full style strings
- Biome formatter configuration (format-only, linter disabled)
- npm publish script (`scripts/publish.sh`)
- LICENSE, README, and keywords added to all 27 packages
- Comprehensive README with Mermaid diagrams for GitHub and npm

### Changed

- Cloud security audit: detection tables now include MITRE ID column
- Cloud security audit: output format includes remediation commands per finding
- Infra scan: description updated with trigger phrases
- Infra scan: security observations expanded from 3 examples to 15 automated checks
- Agent definitions: cloud-sentinel gains `mitre-attack-cloud-matrix`, `remediation-guidance`, `false-positive-filtering` expertise
- Agent definitions: infra-mapper gains `security-observation-detection`, `multi-cloud-relationship-mapping` expertise
- Workflow definitions: threat-detection phase references MITRE taxonomy
- CI workflow: removed explicit pnpm version (reads from `packageManager` in package.json)

### Fixed

- CI pipeline: resolved `pnpm/action-setup@v4` conflict with `packageManager` field
- Biome lint: added `.turbo` to ignore list

## [0.1.0] - 2026-05-25

### Added
- Core orchestration engine with 8-state FSM and transactional execution
- LIFO rollback engine with continue-on-failure
- Zero-knowledge security layer (SecretBox, AI output guard, metadata sanitizer)
- 12 AI engine adapters (Anthropic, OpenAI, Ollama, Google, Bedrock, Azure, Mistral, Cohere, DeepSeek, Groq, xAI, OpenRouter)
- 8 SaaS plugins with 99 actions (AWS, GitHub, Slack, Kubernetes, GCP, Azure, Jira, Linear)
- CLI with 6 commands (init, discover, plan, apply, status, rollback)
- Interactive setup wizard with @clack/prompts
- Workflow templates (key-rotation, secret-sync)
- 852 tests across 22 packages
- CI/CD pipeline (GitHub Actions, Node.js 20/22)
