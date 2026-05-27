# Phase 5: OKRs, North Star Metric & GTM Launch Plan

> pm-skills methodology: `/plan-okrs`, `/north-star`, `/plan-launch`

---

## 1. North Star Metric

### **"Weekly Successful Workflow Executions"**

A "successful workflow execution" is defined as a rot-balance workflow that:
- Completes all steps without rollback, OR
- Fails and successfully rolls back to a clean state (safety worked)

This metric captures both value delivery (workflows ran) and reliability (rollback success).

### Supporting Metrics

| Type | Metric | What It Tells Us |
|------|--------|-----------------|
| **Leading** | npm weekly installs | Acquisition / awareness |
| **Leading** | `rot-balance init` completions | Activation / onboarding success |
| **Leading** | Unique plugins per workflow (avg) | Ecosystem depth / multi-SaaS adoption |
| **Leading** | AI engines configured per installation | Multi-model adoption |
| **Lagging** | Rollback success rate | Safety / reliability |
| **Lagging** | Mean time to first successful workflow | Time-to-value |
| **Lagging** | GitHub issues filed (bugs vs. feature requests) | Product quality & demand signal |
| **Lagging** | Community PRs merged | Ecosystem health |

---

## 2. OKRs (v1.0 — 8 Week Sprint)

### Objective 1: Build a Reliable, Production-Grade Core Engine

| Key Result | Baseline | Target | Measurement |
|-----------|----------|--------|-------------|
| KR-1.1: Core package unit test coverage | 0% | >= 90% | `vitest --coverage` in CI |
| KR-1.2: Rollback engine passes all 10 documented sad paths | 0/10 | 10/10 | Integration test suite with simulated failures |
| KR-1.3: Full workflow execution latency (4-step AWS+GitHub) | N/A | < 60 seconds | Benchmark test in CI |
| KR-1.4: Zero state corruption across 100 simulated crash scenarios | N/A | 0 corruptions | Chaos test: kill -9 at random execution points, verify state.json integrity |

### Objective 2: Guarantee Zero Secret Exposure

| Key Result | Baseline | Target | Measurement |
|-----------|----------|--------|-------------|
| KR-2.1: Plaintext secrets in AI payloads | N/A | 0 (zero) | Automated test: inject known secrets, verify sanitizer catches 100% |
| KR-2.2: Plaintext secrets in state.json / audit.log | N/A | 0 (zero) | Automated test: grep for secret patterns after 50 workflow runs |
| KR-2.3: Security review by external reviewer | 0 | 1 completed | Publish security model doc, request community security review |
| KR-2.4: `npm audit` vulnerabilities in dependencies | Unknown | 0 critical, 0 high | Weekly automated audit in CI |

### Objective 3: Achieve Meaningful Open-Source Adoption

| Key Result | Baseline | Target | Measurement |
|-----------|----------|--------|-------------|
| KR-3.1: GitHub stars | 0 | >= 500 | GitHub API (30 days after public launch) |
| KR-3.2: npm weekly downloads | 0 | >= 1,000 | npm stats (4 weeks after first publish) |
| KR-3.3: Community-contributed plugins or PRs | 0 | >= 5 | GitHub PR count from non-maintainers |
| KR-3.4: Documentation: 100% of public API exports documented | 0% | 100% | TypeDoc coverage report |

---

## 3. Timeline (8 Weeks to v1.0)

| Week | Milestone | Key Deliverables |
|------|-----------|-----------------|
| **W1** | Foundation | Monorepo setup (Turbo + pnpm), core types, plugin interface, lock manager, basic test infrastructure |
| **W2** | Engine Core | State machine, checkpointer (fsync), execution engine skeleton, parameter resolver |
| **W3** | AI Layer | Anthropic adapter, OpenAI adapter, Ollama adapter, AI fallback chain, schema validator |
| **W4** | Rollback & Security | LIFO rollback engine, signal handler, metadata sanitizer, OS keychain integration, audit logger |
| **W5** | Plugins | AWS IAM plugin (discover + actions + rollback), GitHub plugin (update-secret + rollback) |
| **W6** | CLI & UX | yargs CLI skeleton, init wizard, plan review, progress display, status command |
| **W7** | Integration & Polish | End-to-end workflow tests, YAML parser, headless mode, DryRun validator, chaos tests |
| **W8** | Launch Prep | Documentation, README, examples, npm publish dry-run, security review, performance benchmarks |

---

## 4. GTM Launch Plan

### 4.1 Pre-Launch (Weeks 7-8)

| Day | Action |
|-----|--------|
| W7 Mon | README finalized with architecture diagram, quickstart, and animated demo (asciinema) |
| W7 Wed | Documentation site live (VitePress on Vercel): Getting Started, Plugin Guide, API Reference, Security Model |
| W7 Fri | Example workflows committed: key-rotation, deploy-notifier, incident-responder |
| W8 Mon | npm publish `@rot-balance/*` packages as v0.9.0-beta.1 |
| W8 Wed | Beta testing with 5-10 developers from network; collect feedback |
| W8 Fri | Fix critical beta feedback; tag v1.0.0-rc.1 |

### 4.2 Launch Day

| Step | Action |
|------|--------|
| 1 | `npm publish` all packages as v1.0.0 |
| 2 | GitHub Release with changelog, binaries, and installation instructions |
| 3 | Post to Hacker News: "Show HN: rot-balance — TypeScript-native AI agent orchestration with transactional rollback" |
| 4 | Post to Reddit: r/typescript, r/devops, r/node, r/MachineLearning |
| 5 | Tweet thread explaining the problem + solution + 30-second demo GIF |
| 6 | LinkedIn post targeting DevOps and Platform Engineering communities |
| 7 | Post in CNCF Slack #cloud-native and #devops channels |

### 4.3 Post-Launch (Weeks 1-4)

| Week | Action |
|------|--------|
| **L+1** | Monitor GitHub issues, respond to all within 24h. Publish "How I Built rot-balance" blog post |
| **L+2** | Publish first community plugin guide. Ship v1.1.0 with top-requested feature from launch feedback |
| **L+3** | Record video demo / walkthrough (10 min). Submit CFP to DevOps conferences |
| **L+4** | Month-one metrics review. Blog post: "1 Month of rot-balance: Lessons Learned" |

### 4.4 Distribution Channels

| Channel | Method |
|---------|--------|
| **npm** | `npm install rot-balance` (CLI), `npm install @rot-balance/core` (SDK) |
| **npx** | `npx rot-balance init` (zero-install trial) |
| **Docker** | `ghcr.io/arbade/rot-balance:latest` |
| **GitHub Releases** | Pre-built binaries via `pkg` for standalone distribution |
| **Homebrew** | `brew install rot-balance` (via custom tap) |
| **GitHub Actions** | `uses: arbade/rot-balance-action@v1` marketplace action |

### 4.5 Documentation Plan

| Document | Purpose | Status |
|----------|---------|--------|
| README.md | Overview, quickstart, 30-second install | Required |
| docs/getting-started.md | Step-by-step first workflow | Required |
| docs/architecture.md | System design for contributors | Required |
| docs/security-model.md | Zero-knowledge approach explained | Required |
| docs/plugin-guide.md | How to build a custom plugin | Required |
| API Reference (TypeDoc) | Auto-generated from JSDoc | Required |
| docs/examples/ | 4+ example workflows | Required |
| CONTRIBUTING.md | How to contribute | Required |
| SECURITY.md | Vulnerability reporting process | Required |
| CHANGELOG.md | Auto-generated via changesets | Required |

---

## 5. Success Criteria Summary

### Launch Week (first 7 days)

| Metric | Target |
|--------|--------|
| GitHub stars | >= 100 |
| npm installs | >= 200 |
| GitHub issues filed | >= 10 |
| Critical bugs | 0 |
| Security vulnerabilities reported | 0 |

### First Month (30 days)

| Metric | Target |
|--------|--------|
| GitHub stars | >= 500 |
| npm weekly downloads | >= 1,000 |
| Community PRs | >= 5 |
| Community plugins published | >= 1 |
| Average time to first workflow | < 30 minutes |
| Rollback success rate (community reported) | 100% |

---

## 6. Risk Mitigation

| Risk | Mitigation |
|------|-----------|
| **Negative HN reception** ("yet another framework") | Lead with the transactional safety angle — unique differentiator, not "another LLM wrapper" |
| **Security vulnerability discovered at launch** | SECURITY.md with clear reporting process; pre-arranged 24h response SLA; security@ email monitored |
| **Low adoption** | Focus on the key-rotation use case first (concrete pain point), not generic orchestration (abstract value) |
| **AI framework fatigue in community** | Position as "database transactions for AI workflows" — different category than LangChain/CrewAI |
| **npm supply chain concerns** | Publish under `@rot-balance` org scope; 2FA required; provenance attestations; minimal dependencies |
