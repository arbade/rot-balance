# rot-balance (bmad-rot) v1.0 -- OKRs & North Star Metrics

**Version:** 1.0 Pre-Launch  
**Sprint Duration:** 8 weeks  
**Start Date:** Week 1 of development sprint  
**Target Release:** End of Week 8

---

## North Star Metric

> **Number of successful zero-downtime key rotations per month**

This single metric captures the core value proposition of rot-balance: rotating secrets reliably without service interruption. A successful rotation means the old key was replaced, all downstream consumers (GitHub Secrets, CI pipelines, running services) received the new key, and no outage or authentication failure occurred during the window.

### How We Measure It

- Each `rot-balance rotate` invocation emits a structured JSON event (`rotation.completed` or `rotation.failed`) to stdout/stderr and optionally to a configured webhook.
- The CLI maintains a local rotation ledger (`~/.rot-balance/ledger.json`) that records every attempt, its outcome, duration, and whether rollback was triggered.
- For v1.0, the metric is self-reported by the CLI. Post-v1.0, an optional telemetry opt-in will aggregate anonymized counts.

---

## Supporting Metrics

### Leading Indicators (Predictive)

| Metric | Description | Why It Matters |
|--------|-------------|----------------|
| DryRun adoption rate | % of users who run `--dry-run` before live rotation | Higher dry-run usage correlates with fewer failed rotations |
| Schema validation pass rate | % of config files that pass `rot-balance validate` on first attempt | Clean configs lead to clean rotations |
| Mean time to first rotation | Time from `go install` to first successful rotation | Measures onboarding friction |
| Test suite signal quality | Ratio of real bugs caught by tests vs. false-positive failures | Ensures CI is a reliable gate |

### Lagging Indicators (Outcome)

| Metric | Description | Why It Matters |
|--------|-------------|----------------|
| Rollback invocation rate | % of rotations that trigger automatic rollback | Lower is better; indicates rotation reliability |
| Secret leakage incidents | Number of confirmed cases where a rotated secret appeared in logs, stdout, or VCS | Must be zero |
| Mean rotation duration | Wall-clock seconds from rotate start to full propagation | Shorter means less exposure window |
| Post-rotation auth failure rate | % of rotations after which a downstream service reports 401/403 within 5 minutes | Measures true end-to-end success |

---

## Objectives & Key Results

### O1: Engineering Excellence

**Objective:** Ship a v1.0 binary that is fast, small, well-tested, and trivially installable across Linux, macOS, and Windows.

| # | Key Result | Baseline (Today) | Target (Week 8) | Measurement Method |
|---|-----------|-------------------|------------------|--------------------|
| KR1.1 | Unit + integration test code coverage | 0% (greenfield) | >= 80% line coverage | `go test -coverprofile` aggregated via `go tool cover`; reported in CI badge |
| KR1.2 | CI test pass rate on `main` branch | N/A | >= 99% over trailing 50 runs | GitHub Actions workflow success rate; exclude infrastructure flakes via retry annotation |
| KR1.3 | Full CI pipeline duration (lint + test + build + release) | N/A | <= 5 minutes on GitHub Actions `ubuntu-latest` | Measured from workflow `started_at` to `completed_at` via Actions API |
| KR1.4 | Statically-linked release binary size (linux/amd64) | N/A | <= 15 MB | `ls -l` on the artifact produced by `goreleaser`; tracked per release in CHANGELOG |

**Key Initiatives:**
- Adopt table-driven tests from day one; enforce coverage gate in CI (`go test -coverprofile` + threshold check).
- Use `golangci-lint` with a strict config; fail the build on any finding.
- Configure `goreleaser` with `ldflags="-s -w"` and UPX compression to hit binary size target.
- Parallelize CI jobs (lint, test, build) to stay under the 5-minute ceiling.

---

### O2: Security Assurance

**Objective:** Guarantee that rot-balance never leaks secrets, always validates before acting, catches errors in dry-run, and can roll back any rotation atomically.

| # | Key Result | Baseline (Today) | Target (Week 8) | Measurement Method |
|---|-----------|-------------------|------------------|--------------------|
| KR2.1 | Zero secret leakage in logs, stdout, or error messages | 0 incidents (no code yet) | 0 incidents across all test runs, CI logs, and demo recordings | Automated secret-scan step in CI using `trufflehog` or `gitleaks` on every commit; manual review of all asciinema recordings before publishing |
| KR2.2 | Schema/config validation catch rate | N/A | 100% of malformed configs rejected before any API call is made | Fuzzing suite of 50+ invalid config fixtures; `rot-balance validate` must reject all of them with actionable error messages |
| KR2.3 | Rollback success rate | N/A | 100% of triggered rollbacks restore previous key state | Integration test suite that injects failures at each stage (AWS IAM create, GitHub Secrets update, old-key delete) and asserts rollback completes |
| KR2.4 | DryRun detection rate for would-fail rotations | N/A | >= 95% of errors that would occur in live mode are surfaced in `--dry-run` | Comparison test: run `--dry-run` then `--live` against same fixture; catalog which errors dry-run missed; target <= 5% escape rate |

**Key Initiatives:**
- Implement a `SecretRedactor` middleware that wraps all `io.Writer` outputs and scrubs patterns matching AWS key IDs, secret keys, and GitHub tokens.
- Build a `validate` subcommand that performs full JSON Schema (or CUE) validation of rotation configs before any network call.
- Design the rotation engine with explicit state-machine phases; each phase records its "undo" action in the ledger before executing the "do" action.
- Create a chaos-testing harness that uses `httptest` servers to simulate AWS/GitHub API failures at every step.

---

### O3: Adoption & Community

**Objective:** Establish rot-balance as a credible, well-documented open-source tool that attracts early adopters, contributors, and community feedback within the first 8 weeks.

| # | Key Result | Baseline (Today) | Target (Week 8) | Measurement Method |
|---|-----------|-------------------|------------------|--------------------|
| KR3.1 | GitHub stars | 0 | >= 500 | GitHub repo star count; tracked weekly |
| KR3.2 | Unique binary downloads (all platforms, all channels) | 0 | >= 1,000 cumulative | GitHub Releases download count + Homebrew analytics + Docker Hub pulls; summed weekly |
| KR3.3 | External contributor pull requests (merged or in review) | 0 | >= 10 | GitHub PR list filtered by author != maintainer team; counted at Week 8 |
| KR3.4 | Documentation coverage (% of public CLI commands and config fields with docs) | 0% | 100% | Automated check: parse `cobra` command tree and config struct tags; assert every command, flag, and config field has a non-empty description and appears in the docs site |

**Key Initiatives:**
- Write a comprehensive README with badges, quick-start, and architecture diagram on day one.
- Publish a "Getting Started in 5 Minutes" guide with asciinema recordings.
- Add `CONTRIBUTING.md` with clear guidelines, `good first issue` labels, and a development setup script.
- Engage DevOps communities (see GTM Launch Plan) starting 2 weeks before release.
- Set up GitHub Discussions for Q&A and feature requests to lower the barrier for community interaction.

---

## 8-Week Sprint Timeline

| Week | Focus | OKR Milestones |
|------|-------|----------------|
| 1 | Project scaffold, CI/CD, core rotation engine skeleton | KR1.3: CI pipeline operational |
| 2 | AWS IAM provider implementation + unit tests | KR1.1: coverage >= 40% for `provider/aws` |
| 3 | GitHub Secrets provider implementation + unit tests | KR1.1: coverage >= 50% overall |
| 4 | Rotation orchestrator, state machine, rollback logic | KR2.3: rollback integration tests passing |
| 5 | DryRun mode, config validation, secret redaction | KR2.1-2.4: security test suite complete |
| 6 | CLI polish, goreleaser setup, cross-platform builds | KR1.4: binary size confirmed <= 15 MB |
| 7 | Documentation blitz, asciinema demos, community prep | KR3.4: 100% doc coverage |
| 8 | Release candidate, final test pass, public launch | All KRs measured and reported |

---

## Review Cadence

- **Weekly:** KR progress check in standup; update tracking spreadsheet.
- **Mid-Sprint (Week 4):** Formal OKR review. Adjust targets if baseline assumptions were wrong. Escalate any KR at risk.
- **End of Sprint (Week 8):** Final scoring (0.0 -- 1.0 scale per KR). Retrospective on what drove or blocked each result. Feed learnings into v1.1 OKRs.

---

*This document is a living artifact. Update baselines as code lands and re-score KRs weekly.*
