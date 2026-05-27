# bmad-rot: Product Architecture Discussion

## Using pm-skills as the Product Management Framework

**Date:** 2026-05-21
**Context:** Evaluating [phuryn/pm-skills](https://github.com/phuryn/pm-skills) (65 agentic skills, 36 chained workflows, 8 plugins) as the PM scaffold for the bmad-rot project.

---

## 1. Why pm-skills Fits bmad-rot

### Natural Alignment

The pm-skills framework is a collection of structured AI-agent skills for product management — covering discovery, strategy, execution, market research, GTM, and analytics. bmad-rot is itself an AI-agent-driven tool built on the BMAD methodology. There is a philosophical symmetry here: **we would be using agentic PM skills to plan and manage an agentic DevSecOps product.**

Key alignment points:

| pm-skills Capability | bmad-rot Application |
|---|---|
| `/discover` — Opportunity Solution Trees, assumption mapping | Map the key rotation problem space: which cloud providers, which consumer patterns, which failure modes matter most |
| `/strategy` — Product Strategy Canvas, competitive analysis | Position bmad-rot against existing tools (aws-rotate-iam-keys, rotator-cli, Vault auto-rotation) and define the differentiated value |
| `/write-prd` — Structured PRD generation | Formalize the PRD (already drafted) into the pm-skills PRD template with RICE/ICE scoring on features |
| `/plan-okrs` — Objectives & Key Results | Set measurable launch targets (e.g., "90%+ code coverage on rollback engine", "< 500ms plan generation latency") |
| `/write-stories` — User story generation | Break the PRD into implementable stories for the Go codebase: discovery engine, plan generator, execution engine, rollback subsystem |
| `/plan-launch` — GTM strategy | Plan the open-source launch: README, docs site, Homebrew tap, GitHub Actions marketplace listing |

### Methodological Depth

pm-skills encodes proven PM frameworks:
- **Teresa Torres' Continuous Discovery** — ideal for iterating on which cloud providers and consumer platforms to support next (post-MVP pipeline decisions)
- **Lean Canvas / Business Model Canvas** — useful for positioning bmad-rot in the open-source ecosystem vs. enterprise licensing
- **JTBD (Jobs To Be Done)** — frames the core job: "When I have aging cloud credentials scattered across CI/CD pipelines, I want to rotate them safely without downtime, so I can maintain security compliance without manual toil"
- **RICE/ICE Prioritization** — score MVP features (AWS IAM support) against post-MVP candidates (GCP, Azure, Vault, K8s Secrets)

---

## 2. Proposed pm-skills Workflow for bmad-rot

### Phase 1: Discovery & Validation

```
/discover → Assumption Mapping
```

**Key assumptions to test:**
1. Teams rotate keys manually and find it painful (validate via developer surveys / community signals)
2. Existing tools (aws-rotate-iam-keys) are too narrow — teams need multi-cloud, multi-consumer rotation
3. LLM-driven planning adds real value over static rule-based rotation templates
4. The "zero-knowledge" security model (no secrets sent to LLM) is a hard requirement for enterprise adoption

**Experiment designs:**
- Build a minimal `discover` command (AWS only) and test with 5-10 DevOps engineers
- Compare LLM-generated rotation plans vs. hardcoded template plans — measure accuracy, edge case coverage, user trust

### Phase 2: Strategy & Positioning

```
/strategy → Product Strategy Canvas
/competitive-analysis → Landscape Map
```

**Competitive landscape:**

| Tool | Approach | Limitation bmad-rot Addresses |
|---|---|---|
| aws-rotate-iam-keys | Shell script, AWS-only | No multi-cloud, no consumer updates, no rollback |
| HashiCorp Vault Dynamic Secrets | Enterprise Vault dependency | Requires Vault infrastructure; bmad-rot is zero-dependency |
| Cloud-native rotation (AWS Secrets Manager) | Per-provider, tightly coupled | No cross-cloud orchestration, no AI-driven planning |
| Manual runbooks | Human-driven, error-prone | The entire problem statement |

**bmad-rot's differentiated position:** The only tool that combines (a) multi-cloud credential discovery, (b) AI-driven rotation planning with zero-knowledge security, (c) transactional execution with automatic LIFO rollback, and (d) zero-dependency single binary distribution.

### Phase 3: Execution Planning

```
/write-prd → Formalized PRD (refine existing draft)
/plan-okrs → Launch OKRs
/write-stories → Backlog Generation
/sprint → Sprint Planning
```

**Suggested OKRs for v1.0:**

**Objective:** Ship a production-grade, trusted key rotation CLI for AWS + GitHub

| Key Result | Target |
|---|---|
| Core engine code coverage | > 90% |
| Rollback engine passes all sad-path scenarios | 100% (12 defined failure vectors) |
| Discovery-to-apply latency (single key, AWS+GitHub) | < 30 seconds |
| Zero plaintext secret exposure in LLM payloads | Verified by automated security test suite |
| Community adoption signal | 50+ GitHub stars in first 30 days |

**Story breakdown (MVP scope):**

1. **Init System** — `bmad-rot init` wizard with OS keychain integration
2. **AWS Discovery Engine** — Scan IAM users, map key metadata, produce sanitized inventory
3. **Consumer Mapper** — Detect where keys are used (GitHub Secrets as first consumer)
4. **AI Plan Generator** — Structured prompt → JSON schema plan via Anthropic/OpenAI/Ollama
5. **Schema Validator** — JSON Schema validation + logical sequence verification
6. **Execution Engine** — Atomic step runner with fsync checkpointing
7. **Rollback Subsystem** — LIFO state walker with split-brain detection
8. **Lock Manager** — File-based concurrency control (.rot-balance.lock)
9. **Signal Handler** — SIGINT/SIGTERM interception with graceful shutdown
10. **DryRun Validator** — Pre-flight permission checks across all plan endpoints

### Phase 4: Go-to-Market

```
/plan-launch → GTM Strategy
/battlecard → Competitive Positioning
/north-star → Success Metrics
```

**GTM approach for an open-source DevSecOps tool:**
- Launch on GitHub with comprehensive README, architecture docs, and animated terminal demo (asciinema)
- Homebrew tap for macOS, apt/yum repos for Linux, Scoop for Windows
- GitHub Actions marketplace action for CI/CD integration
- Blog post on "Why AI-Driven Key Rotation" targeting DevOps / Platform Engineering communities
- Submit to Hacker News, DevOps subreddits, CNCF Slack

**North Star Metric:** Number of successful zero-downtime key rotations executed per month

---

## 3. Architecture Discussion Points

### 3.1 The LLM Value Question

The most critical assumption to validate: **does LLM-driven planning actually add value over deterministic templates?**

**Arguments for LLM planning:**
- Handles novel topologies (e.g., a key used in 7 different consumers across 3 providers) without pre-coded rules
- Can reason about dependency ordering in complex graphs
- Adapts to new providers/consumers without code changes — just prompt updates
- Can explain *why* it chose a particular rotation sequence (auditability)

**Arguments against (risks):**
- Hallucination risk — LLM might produce invalid action sequences
- Latency overhead — API call adds seconds vs. instant template lookup
- Cost per rotation — API pricing adds up at scale
- Determinism — same input might produce different plans

**Mitigation (already in PRD):**
- Strict JSON Schema enforcement via structured outputs
- Logical sequence validation (fail-fast on impossible orderings)
- Fallback to hardcoded templates when LLM output fails validation
- Local Ollama option eliminates cost and latency for teams that need it

**Recommendation:** Ship with *both* — LLM planning as the default intelligent path, and a `--template` flag for deterministic template-based rotation when teams want guaranteed reproducibility.

### 3.2 The Go Single-Binary Decision

Strong choice. Rationale:
- DevOps engineers expect `curl | tar | ./binary` installation
- No runtime dependencies = runs in any CI/CD container
- Cross-compilation is trivial with `GOOS`/`GOARCH`
- Excellent concurrency primitives for the execution engine
- Static linking means the binary runs on minimal Alpine containers

### 3.3 State Machine Design

The PRD describes a linear state machine (discover → plan → apply). Consider whether the execution engine should support **partial re-entry**:

- If a rotation fails at step 4/7 and rollback succeeds, can the user fix the issue and re-run from step 4?
- The `state.json` checkpoint file should encode enough context for this
- This avoids re-creating keys that were already successfully provisioned

### 3.4 Multi-Tenancy & CI/CD Mode

The PRD focuses on interactive CLI usage. For enterprise adoption, consider:
- **Headless mode** (`--non-interactive --plan-file rotation.json`) for CI/CD pipelines
- **Scheduled rotation** (cron-compatible exit codes and JSON output)
- **Multi-account orchestration** (rotate keys across 50 AWS accounts in a single run)

---

## 4. Recommended Next Steps

| # | Action | pm-skills Command | Output |
|---|---|---|---|
| 1 | Validate core assumptions with developer interviews | `/discover` | Assumption map + experiment results |
| 2 | Finalize competitive positioning | `/competitive-analysis` | Competitive landscape document |
| 3 | Refine PRD with RICE-scored features | `/write-prd` | Scored, prioritized PRD |
| 4 | Generate user stories from PRD | `/write-stories` | Backlog of 15-20 stories |
| 5 | Set launch OKRs | `/plan-okrs` | OKR document |
| 6 | Sprint plan for MVP (4 weeks) | `/sprint` | Sprint backlog |
| 7 | Initialize Go project scaffold | — (engineering) | `go mod init`, directory structure, CI pipeline |
| 8 | Build discovery engine (AWS) | — (engineering) | Working `bmad-rot discover` |

---

## 5. Open Questions

1. **Licensing model?** MIT (maximum adoption) vs. BSL (protect commercial interests) vs. Apache 2.0 (patent grant)?
2. **Should the AI coordinator selection be per-command or global config?** (e.g., use Claude for planning but Ollama for cost-sensitive CI runs)
3. **How do we handle key rotation for keys that bmad-rot itself uses?** (The tool needs cloud API access — does it rotate its own credentials?)
4. **Should plan approval be interactive-only, or support async approval workflows?** (e.g., generate plan → post to Slack → teammate approves → apply)
5. **What's the telemetry story?** Opt-in usage analytics for an open-source tool, or strictly zero telemetry?
