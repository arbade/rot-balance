# rot-balance — Claude Code Memory Export

> Exported from `/Users/arbade/.claude/projects/-Users-arbade-Desktop-rot-balance/memory/`
> Date: 2026-05-26

---

## File: MEMORY.md (Index)

# Memory Index

- [rot-balance Project](project_bmad-rot.md) — TypeScript AI orchestration framework; 23 packages, 897 tests, multi-model, multi-SaaS, transactional rollback
- [pm-skills Framework](reference_pm-skills.md) — phuryn/pm-skills repo with 65 agentic PM skills for product management workflow
- [Full Audit 2026-05-25](project_audit-2025-05-25.md) — pm-skills audit results: 3 security fixes, 3 missing user stories, doc updates needed

---

## File: project_bmad-rot.md

---
name: project-bmad-rot
description: "rot-balance is a TypeScript-native, npm-installable AI orchestration framework with multi-model support, multi-SaaS plugins, and transactional execution with LIFO rollback"
metadata: 
  node_type: memory
  type: project
  originSessionId: 33adab06-4039-4b3b-bf70-130629bc95db
---

rot-balance is an open-source AI orchestration framework — BMAD-inspired but standalone.

**Why:** The AI agent ecosystem is fragmented: LangChain is Python-first, CrewAI is Python-only, vendor SDKs are model-locked, BMAD has no runtime. There's no TypeScript-native, npm-installable, multi-model AI orchestration framework with transactional safety.

**How to apply:** This is a pnpm monorepo (Turborepo) with scoped packages:
- `@rot-balance/core` — orchestrator, state machine, rollback engine, security layer
- `rot-balance` (CLI) — yargs-based CLI with init/discover/plan/apply/status/rollback
- `@rot-balance/ai-*` — 12 AI engine adapters
- `@rot-balance/plugin-*` — 8 SaaS connector plugins (99 actions total)

**Key architectural decisions (2026-05-21):**
- TypeScript, not Go (npm distribution is critical for target audience)
- Framework, not just key-rotation CLI (architecture generalizes to any multi-step AI workflow)
- BMAD-inspired agent personas as runtime concept, not IDE-only markdown
- Transactional execution with LIFO rollback (unique differentiator — no other AI framework has this)
- Zero-knowledge security: secrets never leave local process or reach any LLM

**Stack:** TypeScript 5.x, Node 20+ LTS, pnpm workspaces, Turborepo, vitest, yargs, zod

**PM methodology:** Using [[pm-skills-framework]] (phuryn/pm-skills) for discovery, strategy, PRD, stories, OKRs, GTM.

**Completion status (2026-05-25):**
- Core engine: DONE — 72 tests, ExecuteOptions (onProgress) callbacks added
- 12 AI adapters: DONE — 221 tests (Anthropic, OpenAI, Ollama, Google, Bedrock, Azure, Mistral, Cohere, DeepSeek, Groq, xAI, OpenRouter)
- 8 SaaS plugins (v0.2.0): DONE — 465 tests, 99 actions (AWS 15, GitHub 14, Slack 12, K8s 12, GCP 12, Azure 12, Jira 10, Linear 9)
- CLI: DONE — 104 tests (94 unit + 10 E2E), all 6 commands wired, onProgress per-step spinners
- MCP Server: DONE — 5 tools (status, discover, plan, apply, rollback), 4 resources (config, state, plugins, templates), 35 tests
- **23 packages build, 897 tests all pass**
- Workflow templates: key-rotation.yaml, secret-sync.yaml

**Next steps (from 2026-05-25 audit — see [[audit-2025-05-25]]):**
- Fix 3 security findings: config hardcoded credential block, MCP SecretBox wrapping, MCP error sanitization
- Update gap analysis doc (07-gap-analysis.md) — 897 tests, 23 packages, MCP done
- npm publish preparation — `npm install -g rot-balance` kurulum testi
- v1.1 candidates: OS keychain (US-012), audit logger (US-013), resume command (PMV-011)

---

## File: project_audit-2025-05-25.md

---
name: audit-2025-05-25
description: "pm-skills full audit results (2026-05-25): 23 packages, 897 tests, 3 security findings, 3 missing user stories, action items for next session"
metadata:
  type: project
  originSessionId: 33adab06-4039-4b3b-bf70-130629bc95db
---

## pm-skills Uçtan Uca Audit (2026-05-25)

### Current State
- 23 packages, 23/23 build, 44/44 typecheck, **897 tests 0 failures**
- 114 TypeScript source files, ~69K lines
- npm pack: core 176 kB (85 files), cli 109 kB (55 files)
- pnpm audit: 3 moderate (all devDependency — vite/esbuild in vitest), 0 critical/high
- MCP server fully implemented: 5 tools, 4 resources, 35 tests

### Security Findings (3 items to fix)

**1. MEDIUM — Config allows hardcoded credentials**
- `packages/cli/src/config.ts:73-76`: If credential value doesn't start with `$`, it falls through as raw string
- Fix: Add validation in `validateConfig()` to reject credential values not starting with `$`
- **Why:** Contradicts "no open doors" principle; user could accidentally write `api_key: "sk-live-abc123"` in YAML

**2. LOW — MCP server doesn't wrap credentials in SecretBox**
- `packages/mcp-server/src/tools.ts`: credentials passed as raw strings to loadPlugin()
- Fix: Wrap in SecretBox or at minimum sanitize error responses
- **Why:** If plugin.initialize() throws with credential fragment in error message, it leaks to MCP client

**3. LOW — MCP error responses not sanitized**
- `packages/mcp-server/src/tools.ts`: error messages returned directly without sanitizeString()
- Fix: Run all MCP tool error responses through sanitizeString() before returning

### Missing User Stories (3 items — not blocking v1.0 but noted in PRD)

**4. US-012: OS Keychain Integration — NOT IMPLEMENTED**
- PRD says P0, currently using $ENV_VAR pattern instead
- Decision: $ENV_VAR is industry standard (12-factor app), keychain is nice-to-have for v1.1
- No code change needed now, but gap analysis doc should note the decision

**5. US-013: Audit Logger — NOT IMPLEMENTED**
- PRD wants append-only JSONL audit log
- Checkpointer saves state.json but that's not an audit trail (it overwrites)
- v1.1 candidate

**6. PMV-011: Partial Re-Entry (resume from failed step) — NOT IMPLEMENTED**
- `rot-balance status` shows where execution stopped, but no `rot-balance resume` command
- v1.1 candidate

### Documentation Updates Needed

**7. Gap analysis doc outdated**
- `docs/pm-skills/07-gap-analysis.md` says 897 tests, 22 packages — now 897 tests, 23 packages
- MCP listed as "Nice-to-Have v1.1" but is now DONE
- Scorecard needs update to reflect current state

**8. Memory file outdated**
- [[project-bmad-rot]] says 897 tests, needs update to 897

### Non-Issues (Verified OK)
- ESM-only output: PRD mentioned "ESM + CJS dual" but `"type": "module"` with Node16 moduleResolution is the modern standard. CJS not needed for target audience.
- All 14 PRD features (FR-001→014) implemented
- All 10 policy validation checks in place
- 6 security gates in orchestrator
- SecretBox has 5 serialization overrides + recursive scrub
- Sanitizer has 7 patterns + Shannon entropy
- AI Output Guard has 6 checks + 9 injection patterns

### How to apply
Next session: fix items 1-3 (security), update items 7-8 (docs/memory), then proceed to npm publish preparation.

---

## File: reference_pm-skills.md

---
name: pm-skills-framework
description: phuryn/pm-skills GitHub repo — 65 agentic PM skills and 36 workflows across 8 plugins for AI-driven product management
metadata: 
  node_type: memory
  type: reference
  originSessionId: 33adab06-4039-4b3b-bf70-130629bc95db
---

**Source:** https://github.com/phuryn/pm-skills (MIT license, by Pawel Huryn / The Product Compass)

8 plugins: pm-product-discovery, pm-product-strategy, pm-execution, pm-market-research, pm-data-analytics, pm-go-to-market, pm-marketing-growth, pm-toolkit.

Key workflows relevant to [[project-bmad-rot]]: `/discover`, `/strategy`, `/write-prd`, `/plan-okrs`, `/write-stories`, `/sprint`, `/plan-launch`, `/competitive-analysis`, `/north-star`.

Encodes frameworks: Teresa Torres (Continuous Discovery), Marty Cagan (INSPIRED), JTBD, Lean Canvas, RICE/ICE prioritization, OKRs.
