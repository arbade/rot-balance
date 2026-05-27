# rot-balance (bmad-rot) -- Go-to-Market Launch Plan

**Project:** rot-balance -- AI-driven enterprise key rotation CLI  
**MVP Scope:** AWS IAM + GitHub Secrets  
**License:** Open Source (Apache 2.0)  
**Target Audience:** DevOps engineers, SREs, platform teams, security engineers

---

## Launch Timeline

The launch plan spans 9 weeks: 4 weeks of pre-launch preparation, launch week, and 4 weeks of post-launch momentum building.

### Pre-Launch Phase (Weeks -4 to -1)

| Week | Activities | Deliverables |
|------|-----------|--------------|
| **Week -4** | Finalize README, CONTRIBUTING.md, and LICENSE. Set up GitHub repo with branch protection, issue templates, and discussion categories. Record first asciinema demo (basic AWS IAM rotation). Draft "Why AI-Driven Key Rotation" blog post. | Repo publicly visible (or ready to flip to public). Blog post draft complete. |
| **Week -3** | Write Getting Started guide and Architecture doc. Set up documentation site (GitHub Pages or mkdocs). Create Homebrew tap repo (`homebrew-tap`). Build Docker image and push to GitHub Container Registry (ghcr.io). Prepare goreleaser config for multi-platform binaries. | Docs site deployed. Homebrew formula tested. Docker image tagged `rc1`. |
| **Week -2** | Record full video demo (5-7 min walkthrough). Write comparison matrix (rot-balance vs. aws-rotate-key vs. manual rotation vs. Vault). Seed 5-10 `good first issue` items. Draft all social media copy (HN, Reddit, Twitter/X, LinkedIn). Brief 3-5 trusted DevOps practitioners for early feedback. | Video uploaded (unlisted). Social copy in review. Early feedback incorporated. |
| **Week -1** | Final release candidate testing on Linux, macOS, Windows. Publish release binaries via goreleaser to GitHub Releases. Push Docker image tagged `v1.0.0`. Submit Homebrew formula PR. Prepare apt/yum repository (Cloudsmith or Packagecloud). Register `rot-balance` Scoop bucket for Windows. Finalize `go install` path. Dry-run all social posts. | All distribution channels staged. RC approved by early reviewers. |

### Launch Week (Week 0)

| Day | Activities |
|-----|-----------|
| **Monday** | Tag `v1.0.0` on GitHub. Merge Homebrew formula. Push apt/yum packages. Publish Docker `latest` tag. Verify `go install github.com/rot-balance/rot-balance@v1.0.0` works. |
| **Tuesday** | Publish "Why AI-Driven Key Rotation" blog post on company blog and cross-post to dev.to and Hashnode. Share on Twitter/X and LinkedIn with video demo clip. |
| **Wednesday** | Submit to Hacker News (Show HN: rot-balance -- AI-driven key rotation for AWS and GitHub). Post to Reddit r/devops and r/golang. Share in CNCF Slack #security and #tools channels. |
| **Thursday** | Post to Reddit r/netsec with security-focused angle. Engage with all comments and issues filed on Day 1-2. Publish comparison blog post ("rot-balance vs. Manual Key Rotation: A Benchmark"). |
| **Friday** | Weekly metrics snapshot. Triage all incoming issues. Respond to every GitHub Discussion. Write a "Week 1 Retrospective" internal note. If launch traction is strong, submit to DevOps Weekly and GoLang Weekly newsletters. |

### Post-Launch Phase (Weeks +1 to +4)

| Week | Activities | Goals |
|------|-----------|-------|
| **Week +1** | Engage with community feedback. Fix any critical bugs reported. Publish a "What We Learned from Launching rot-balance" post. Submit to relevant newsletter roundups (DevOps Weekly, SRE Weekly, GoLang Weekly, TLDR). | Maintain response time < 24h on all issues. Ship v1.0.1 patch if needed. |
| **Week +2** | Merge first external contributor PR. Host an informal AMA on GitHub Discussions or Reddit. Start writing "Adding a Custom Provider" tutorial to encourage plugin contributions. | >= 3 external PRs in review. Tutorial draft complete. |
| **Week +3** | Publish "Adding a Custom Provider" guide. Start planning v1.1 features based on community requests. Submit a CFP for a lightning talk at a DevOps meetup or conference. | v1.1 roadmap published as GitHub Milestone. CFP submitted. |
| **Week +4** | Full metrics review against launch success criteria. Publish a public "Month One Report" with transparent metrics. Plan sustained community engagement cadence. | All success criteria evaluated. Ongoing engagement plan documented. |

---

## Distribution Channels

### Primary Channels

| Channel | Command / URL | Notes |
|---------|--------------|-------|
| **GitHub Releases** | `https://github.com/rot-balance/rot-balance/releases` | Multi-platform binaries (linux/amd64, linux/arm64, darwin/amd64, darwin/arm64, windows/amd64). Checksums and SBOM included. Built by goreleaser in CI. |
| **go install** | `go install github.com/rot-balance/rot-balance@latest` | Requires Go 1.22+. Simplest path for Go developers. |
| **Homebrew** | `brew install rot-balance/tap/rot-balance` | Maintained via a dedicated `homebrew-tap` repository. Formula auto-updated by goreleaser on each release. |
| **Docker** | `docker pull ghcr.io/rot-balance/rot-balance:v1.0.0` | Minimal distroless image. Multi-arch (amd64, arm64). Useful for CI pipelines and Kubernetes CronJobs. |

### Secondary Channels

| Channel | Command / URL | Notes |
|---------|--------------|-------|
| **apt (Debian/Ubuntu)** | `sudo apt install rot-balance` | Hosted on Cloudsmith or Packagecloud. GPG-signed repository. |
| **yum (RHEL/Fedora/Amazon Linux)** | `sudo yum install rot-balance` | Same hosting as apt. RPM packages built by nfpm via goreleaser. |
| **Scoop (Windows)** | `scoop install rot-balance` | Scoop bucket maintained alongside Homebrew tap. Targets Windows DevOps engineers and CI on Windows runners. |

### Installation Verification

Every distribution channel page will include a verification one-liner:

```bash
rot-balance version && rot-balance doctor
```

The `doctor` subcommand checks for required credentials (AWS, GitHub token), validates config, and confirms network reachability to target APIs.

---

## Documentation Plan

### Core Documents

| Document | Location | Purpose | Owner |
|----------|----------|---------|-------|
| **README.md** | Repo root | First impression. Badges, one-liner description, quick-start, feature list, architecture diagram (Mermaid), contributing link. | Maintainer |
| **Getting Started Guide** | `docs/getting-started.md` | Step-by-step: install, configure AWS credentials, create rotation config, run first dry-run, run first live rotation. Under 10 minutes. | Maintainer |
| **Architecture Document** | `docs/architecture.md` | System design: rotation state machine, provider plugin interface, rollback mechanism, AI integration points, config schema. Target audience: contributors and security auditors. | Maintainer |
| **API / CLI Reference** | `docs/cli-reference.md` | Auto-generated from Cobra command tree. Every command, subcommand, flag, and environment variable documented. | CI (auto-generated) |
| **Configuration Reference** | `docs/config-reference.md` | Every config file field with type, default, description, and example. Generated from struct tags or JSON Schema. | CI (auto-generated) |
| **CONTRIBUTING.md** | Repo root | Dev setup, code style, PR process, testing guide, `good first issue` pointer. | Maintainer |
| **SECURITY.md** | Repo root | Responsible disclosure policy, supported versions, PGP key for reports. | Maintainer |
| **CHANGELOG.md** | Repo root | Keep-a-changelog format. Auto-populated by goreleaser from conventional commits. | CI (auto-generated) |

### Demo Assets

| Asset | Format | Description |
|-------|--------|-------------|
| **Quick demo** | asciinema (SVG embed in README) | 60-second recording: install via `go install`, create config, `--dry-run`, live rotate. Looping GIF for social sharing. |
| **Full walkthrough** | Video (YouTube / Loom, 5-7 min) | End-to-end: problem statement, install, configure, rotate AWS key, verify GitHub Secret updated, show rollback on injected failure. |
| **Architecture diagram** | Mermaid (rendered in docs) | Visual flow: CLI entry -> config validation -> provider selection -> rotation state machine -> rollback path. |

---

## Community Engagement Plan

### Launch Day Channels

| Platform | Target Community | Post Strategy |
|----------|-----------------|---------------|
| **Hacker News** | General tech/startup audience | "Show HN" post. Title: "Show HN: rot-balance -- AI-driven zero-downtime key rotation for AWS and GitHub." Keep the description factual, emphasize the problem, link to repo. |
| **Reddit r/devops** | DevOps practitioners | Frame around the pain point: "We built an open-source CLI that rotates AWS IAM keys and syncs to GitHub Secrets with zero downtime." Include asciinema GIF. |
| **Reddit r/golang** | Go developers | Focus on the Go implementation: "rot-balance: A Go CLI for automated key rotation with a plugin provider architecture." Highlight clean code, test coverage, contribution opportunities. |
| **Reddit r/netsec** | Security professionals | Security-first angle: "Automated key rotation with built-in rollback, secret redaction, and dry-run validation." Link to SECURITY.md and threat model. |
| **CNCF Slack** | Cloud-native community | Post in #security and #tools. Brief message with link. Offer to answer questions in-thread. |
| **Twitter/X** | DevOps / security influencers | Thread format: (1) Problem statement, (2) What rot-balance does, (3) 30-sec video clip, (4) Link to repo. Tag relevant accounts (@awscloud, @github). |
| **LinkedIn** | Enterprise decision-makers | Professional tone. Emphasize compliance, audit trail, zero-downtime. Link to blog post rather than repo directly. |

### Ongoing Engagement (Post-Launch)

- **GitHub Discussions:** Monitor daily. Respond within 24 hours. Pin a "Welcome & FAQ" thread.
- **Issue triage:** Label all issues within 48 hours. Use `good first issue`, `help wanted`, `bug`, `enhancement` labels consistently.
- **Monthly community update:** Post a brief update in GitHub Discussions summarizing new features, metrics, and roadmap.
- **Conference talks:** Submit CFPs to KubeCon, HashiConf, GopherCon, and regional DevOps meetups starting Week +3.

---

## Content Marketing Plan

### Blog Posts

| # | Title | Publish Date | Platform | Angle |
|---|-------|-------------|----------|-------|
| 1 | "Why AI-Driven Key Rotation Matters for Modern DevOps" | Launch Day (Week 0, Tuesday) | Company blog, dev.to, Hashnode | Problem-solution. Why manual rotation is broken. How AI predicts rotation windows and validates propagation. |
| 2 | "rot-balance vs. Manual Rotation vs. Vault: An Honest Comparison" | Week 0, Thursday | Company blog, dev.to | Fair comparison matrix. Acknowledge Vault strengths. Position rot-balance as lightweight, focused, and zero-infrastructure. |
| 3 | "What We Learned Launching an Open-Source Security Tool" | Week +1 | Company blog, dev.to | Transparent retrospective. Real metrics, real feedback, real lessons. Builds trust. |
| 4 | "Building a Key Rotation Provider Plugin in 100 Lines of Go" | Week +3 | Company blog, dev.to | Tutorial format. Shows extensibility. Drives contributor interest. |

### Video Content

| # | Title | Format | Distribution |
|---|-------|--------|-------------|
| 1 | "rot-balance in 60 Seconds" | asciinema GIF / short-form video | README, Twitter/X, LinkedIn |
| 2 | "Full Walkthrough: Zero-Downtime AWS Key Rotation" | 5-7 min screencast | YouTube, blog post embed |
| 3 | "Contributing to rot-balance: Dev Setup & First PR" | 8-10 min screencast | YouTube, CONTRIBUTING.md link |

---

## Success Criteria

### Launch Week Targets (Week 0)

| Metric | Target | Source |
|--------|--------|--------|
| GitHub stars | >= 200 | GitHub API |
| Unique binary downloads (all channels) | >= 500 | GitHub Releases + Homebrew analytics + Docker Hub pulls |
| GitHub issues filed | >= 20 (bugs + feature requests) | GitHub Issues |
| Hacker News front page | Top 30 for >= 2 hours | HN API / manual observation |
| Blog post views | >= 5,000 combined | Analytics dashboard |

### First Month Targets (Week 0 through Week +4)

| Metric | Target | Source |
|--------|--------|--------|
| GitHub stars | >= 500 | GitHub API |
| Cumulative downloads | >= 1,000 | All channels combined |
| External contributor PRs (merged or in review) | >= 10 | GitHub PR list |
| GitHub Discussions threads | >= 15 | GitHub Discussions |
| Newsletter mentions | >= 3 (DevOps Weekly, GoLang Weekly, TLDR, SRE Weekly) | Manual tracking |
| Security vulnerabilities reported | 0 critical, 0 high | GitHub Security Advisories + SECURITY.md reports |

### Qualitative Success Signals

- At least one "I replaced my cron script with rot-balance" testimonial.
- At least one external blog post or tweet thread reviewing rot-balance.
- At least one feature request for a provider beyond AWS/GitHub (signals product-market fit).

---

## Risk Mitigation

### Risk 1: Negative Community Feedback

**Scenario:** Hacker News or Reddit commenters criticize the tool as unnecessary, overly complex, or poorly implemented.

**Mitigation Plan:**
- **Before launch:** Have 3-5 trusted practitioners review the tool and docs. Incorporate their feedback. Identify likely objections and prepare honest, respectful responses.
- **During launch:** Monitor all channels hourly on launch day. Respond to every piece of constructive criticism within 2 hours. Acknowledge valid points explicitly ("You are right that X could be simpler -- we have filed issue #Y to address it").
- **Tone guidelines:** Never be defensive. Thank critics. Distinguish between "this is broken" (fix it) and "I would not use this" (that is fine, it is not for everyone). Never argue.
- **Escalation:** If a thread turns hostile, disengage politely after one clarifying response. Do not feed trolls.

### Risk 2: Security Vulnerability Discovered Post-Launch

**Scenario:** A user or researcher discovers that rot-balance leaks secrets, has an injection vulnerability, or mishandles credentials.

**Mitigation Plan:**
- **SECURITY.md** published before launch with a clear responsible disclosure process and a dedicated email (security@rot-balance.dev or maintainer PGP key).
- **Response SLA:** Acknowledge report within 24 hours. Assess severity within 48 hours. Ship patch within 72 hours for critical/high severity.
- **Communication:** If the vulnerability is critical, publish a GitHub Security Advisory immediately upon patch release. Post a brief, factual disclosure in the same channels where the tool was announced. No spin -- just facts, impact, fix, and timeline.
- **Process:** Every security fix gets a post-mortem added to a `docs/security-postmortems/` directory. Include root cause, detection gap, and preventive measure.
- **Preventive:** Run `gosec`, `trufflehog`, and `gitleaks` in CI on every commit. Enable GitHub Dependabot and CodeQL scanning.

### Risk 3: Low Adoption / No Traction

**Scenario:** The launch posts get minimal engagement, downloads are under 100, and no external contributors appear.

**Mitigation Plan:**
- **Diagnosis (Week +1):** Analyze where users drop off. Is it awareness (low impressions), interest (low click-through), or activation (install but never rotate)?
- **Awareness fix:** Reach out directly to 10 DevOps influencers / bloggers with a personalized message and offer to do a joint walkthrough.
- **Interest fix:** Improve the README with a more compelling problem statement, real-world cost of manual rotation (hours wasted, incidents caused), and a 30-second GIF.
- **Activation fix:** Simplify onboarding. Add a `rot-balance init` wizard that generates a working config from interactive prompts.
- **Pivot timeline:** If adoption is below 25% of targets by Week +2, run a user research sprint (5 interviews with target persona) before investing in new features.

### Risk 4: Cloud Provider API Breakage

**Scenario:** AWS changes the IAM API or GitHub changes the Secrets API in a way that breaks rot-balance.

**Mitigation Plan:**
- **Detection:** Nightly integration tests against live AWS and GitHub sandbox accounts (using minimal-privilege credentials stored in GitHub Actions secrets).
- **Response:** API breakage is treated as P0. Fix within 48 hours. Communicate via GitHub issue pinned to the repo.
- **Prevention:** Pin AWS SDK and GitHub client library versions. Monitor release notes for both APIs. Subscribe to AWS and GitHub changelogs.

### Risk 5: Accidental Secret Exposure in Demo or Docs

**Scenario:** A maintainer accidentally includes a real AWS key in a demo recording, blog post, or documentation screenshot.

**Mitigation Plan:**
- **Pre-publish checklist:** Every demo, recording, and screenshot must be reviewed by a second person before publishing.
- **Automated scanning:** Run `gitleaks` as a pre-commit hook on the documentation and marketing repos, not just the code repo.
- **Demo accounts:** All demos use dedicated AWS accounts with keys that are rotated immediately after recording. GitHub tokens are scoped to throwaway repositories.
- **Emergency response:** If a leak is detected post-publish, rotate the exposed credential within 15 minutes, then remove the content.

---

## RACI Matrix

| Activity | Responsible | Accountable | Consulted | Informed |
|----------|------------|-------------|-----------|----------|
| Code quality & release | Engineering Lead | Project Owner | Security Advisor | Community |
| Documentation | Engineering Lead | Project Owner | Early Reviewers | Community |
| Blog posts & content | Content Lead | Project Owner | Engineering Lead | Community |
| Social media posts | Content Lead | Project Owner | Engineering Lead | Community |
| Community engagement | Engineering Lead | Project Owner | Content Lead | Community |
| Security response | Engineering Lead | Project Owner | Security Advisor | Community, affected users |
| Metrics tracking | Engineering Lead | Project Owner | -- | All stakeholders |

---

## Metrics Tracking

All metrics will be tracked in a shared dashboard updated weekly. Sources:

- **GitHub:** Stars, forks, issues, PRs, discussions, release downloads (via GitHub API).
- **Homebrew:** `brew analytics formula rot-balance` (30/90/365 day install counts).
- **Docker:** ghcr.io pull counts via GitHub Packages API.
- **Blog:** Page views, time on page, referral sources (via analytics platform).
- **Social:** Impressions, engagement, click-through (native analytics per platform).

Weekly metrics snapshots will be posted in an internal channel and summarized in the monthly community update.

---

*This plan is a living document. Adjust timelines and tactics based on real-world feedback and metrics as they emerge.*
