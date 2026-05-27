# Phase 1: Product Discovery & Assumption Mapping

> pm-skills methodology: `/discover` — Opportunity Solution Trees, Assumption Mapping, Continuous Discovery

---

## 1. What is rot-balance, Really?

### The Elevator Pitch
**rot-balance** is an open-source, npm-installable AI orchestration framework that enables developers to build, compose, and execute multi-step AI agent workflows across any combination of LLM providers and SaaS platforms — with enterprise-grade transactional safety, automatic rollback, and zero-knowledge security.

### The Core Insight
The AI agent ecosystem in 2026 is fragmented:
- **BMAD** is brilliant for methodology but has no runtime — it's markdown files loaded into an IDE
- **LangChain/LangGraph** is powerful but Python-first, over-engineered, and has a steep learning curve
- **CrewAI** is Python-only with execution-based pricing that explodes at scale
- **Vercel AI SDK** is TypeScript-native but web-app focused — no backend agent orchestration
- **n8n/Zapier** are workflow tools with AI bolted on, not AI-native frameworks
- **Composio** solves integrations but has no orchestration layer
- **Claude Agent SDK / OpenAI Agents SDK** are model-locked to their respective providers

**The gap:** There is no TypeScript-native, npm-installable, model-agnostic AI orchestration framework that combines:
1. BMAD-style agent personas and methodology
2. Multi-model support (Anthropic, OpenAI, Google, Ollama, Azure OpenAI, AWS Bedrock)
3. Multi-SaaS connectors (GitHub, Slack, Jira, Linear, AWS, GCP, Azure, etc.)
4. Enterprise resilience (transactional execution, LIFO rollback, state checkpointing)
5. Zero-knowledge security (secrets never leave the local machine or hit an LLM)
6. Single `npm install rot-balance` distribution

rot-balance fills this exact gap.

---

## 2. Opportunity Solution Tree

```
                    DESIRED OUTCOME
          "Developers can build reliable AI agent
           workflows across any model + any SaaS"
                          |
          ┌───────────────┼───────────────┐
          |               |               |
    OPPORTUNITY 1    OPPORTUNITY 2    OPPORTUNITY 3
    "No TS-native    "Agent workflows  "AI frameworks
     multi-model      break silently    lack SaaS
     orchestrator"    with no recovery"  connectors"
          |               |               |
    ┌─────┼─────┐    ┌────┼────┐    ┌─────┼─────┐
    |     |     |    |    |    |    |     |     |
  SOL-1 SOL-2 SOL-3 SOL-4 SOL-5  SOL-6 SOL-7 SOL-8
```

### Opportunity 1: No TypeScript-native multi-model orchestrator
| Solution | Description | Confidence |
|----------|------------|------------|
| SOL-1 | Unified AI Engine abstraction layer with adapter pattern | High |
| SOL-2 | Model-specific prompt optimization per provider | Medium |
| SOL-3 | Automatic fallback chain (Claude → GPT → Ollama) | High |

### Opportunity 2: Agent workflows break silently with no recovery
| Solution | Description | Confidence |
|----------|------------|------------|
| SOL-4 | Transactional state machine with fsync checkpointing | High |
| SOL-5 | LIFO rollback engine for multi-step workflows | High |

### Opportunity 3: AI frameworks lack SaaS connectors
| Solution | Description | Confidence |
|----------|------------|------------|
| SOL-6 | Plugin-based SaaS adapter system | High |
| SOL-7 | MCP protocol support for tool integration | Medium |
| SOL-8 | Composio-compatible tool format for 900+ integrations | Medium |

---

## 3. Assumption Map

### Critical Assumptions (Must Validate Before Building)

| ID | Assumption | Risk Level | Validation Method | Status |
|----|-----------|------------|-------------------|--------|
| A-01 | TypeScript developers need a multi-model orchestration framework | **HIGH** | Developer surveys, npm download trends for ai-sdk, langchain-js | Pending |
| A-02 | BMAD-style agent personas add value in a runtime framework (not just IDE prompts) | **HIGH** | Build prototype, test with 10 developers, measure task completion rate vs. raw API calls | Pending |
| A-03 | Transactional safety (rollback) is a real pain point for agent workflows | **HIGH** | Interview 15 DevOps/Platform engineers who've had agent failures in production | Pending |
| A-04 | Developers will choose an open-source framework over vendor-locked SDKs (Claude SDK, OpenAI SDK) | **MEDIUM** | GitHub star velocity comparison, community sentiment analysis | Pending |
| A-05 | npm distribution is the right channel (vs. Docker, binary, SaaS) | **MEDIUM** | Analyze distribution patterns of successful TS dev tools (tsx, turbo, vitest) | Pending |

### Validated Assumptions (From Market Research)

| ID | Assumption | Evidence |
|----|-----------|----------|
| V-01 | Multi-model support is demanded | LangChain has 700+ model integrations; Vercel AI SDK added AI Gateway for multi-provider routing |
| V-02 | Python dominance in AI is creating a TS gap | Vercel AI SDK (29K+ stars), LangChain.js exists but is second-class citizen |
| V-03 | Enterprise teams need resilience patterns | Microsoft Agent Framework added checkpointing; LangGraph added time-travel debugging |
| V-04 | SaaS integration fragmentation is real | Composio raised funding specifically for this problem (900+ integrations) |
| V-05 | BMAD methodology resonates with developers | BMAD-METHOD GitHub repo growing; multiple guides and adoption stories |

### Invalidated / Risky Assumptions

| ID | Assumption | Why Risky |
|----|-----------|-----------|
| X-01 | "AI frameworks are too complex" — maybe developers WANT complexity for control | LangChain has 95K+ stars despite complexity complaints |
| X-02 | "Single binary is best" — npm ecosystem prefers modular packages | Monorepo with `@rot-balance/*` scoped packages may be better than single package |

---

## 4. Jobs To Be Done (JTBD)

### Primary Job
> **When I** am building an AI-powered automation that spans multiple LLM providers and SaaS platforms,
> **I want to** define agent workflows declaratively with guaranteed execution safety,
> **So I can** ship reliable AI features without worrying about partial failures, vendor lock-in, or secret leakage.

### Supporting Jobs

| Job ID | Job Statement | Frequency | Importance |
|--------|--------------|-----------|------------|
| J-01 | When I switch AI providers, I want to swap the model without rewriting my workflow logic | Monthly | Critical |
| J-02 | When an API call fails mid-workflow, I want automatic rollback so my systems stay consistent | Weekly | Critical |
| J-03 | When I onboard a new SaaS tool, I want to plug it into existing workflows without modifying the orchestrator | Monthly | High |
| J-04 | When I need to audit AI workflows, I want a complete execution trace with no plaintext secrets | Quarterly | High |
| J-05 | When I prototype an agent, I want to go from idea to working CLI tool in under 30 minutes | Weekly | High |
| J-06 | When I deploy to CI/CD, I want the same framework to run headlessly with JSON output | Weekly | Medium |

---

## 5. Value Proposition Canvas

### Customer Profile

**Customer Segment:** Senior backend/fullstack TypeScript developers building AI-powered features and automations

| Category | Details |
|----------|---------|
| **Jobs** | Build multi-step AI workflows, integrate SaaS APIs, ensure reliability, maintain security compliance |
| **Pains** | Vendor lock-in (Claude-only, GPT-only), silent workflow failures, secret leakage risks, Python-first ecosystem friction, boilerplate for each new integration |
| **Gains** | Ship AI features faster, sleep at night (rollback safety), swap models freely, single dependency for the whole orchestration layer |

### Value Map

| Category | Details |
|----------|---------|
| **Products & Services** | `rot-balance` — npm-installable AI orchestration framework with CLI + SDK |
| **Pain Relievers** | Multi-model adapter (no vendor lock-in), transactional execution (no silent failures), zero-knowledge security (no secret leakage), TypeScript-native (no Python friction) |
| **Gain Creators** | Plugin SaaS connectors (ship integrations fast), BMAD-inspired agent personas (proven methodology), `npm install` simplicity (zero setup friction), declarative workflow definitions (less code) |

---

## 6. Experiment Backlog

| # | Experiment | Hypothesis | Success Metric | Effort |
|---|-----------|-----------|----------------|--------|
| E-01 | Build a "Hello World" multi-model agent that calls Claude, falls back to GPT, falls back to Ollama | TypeScript developers find the API intuitive | 8/10 developers complete the task in <10 min | 1 week |
| E-02 | Build a GitHub → Slack notification agent with rollback | Transactional safety prevents orphaned Slack messages on GitHub API failure | 100% rollback success in 50 simulated failure scenarios | 1 week |
| E-03 | Publish `rot-balance` to npm, share on Twitter/Reddit, measure organic installs | There is latent demand for a TS AI orchestration framework | 100+ installs in first week without paid promotion | 2 days |
| E-04 | Port a real BMAD workflow (e.g., code review agent) to rot-balance | BMAD methodology translates to runtime agent execution | Agent produces equivalent quality output to manual BMAD prompt | 1 week |

---

## 7. Discovery Decision Log

| Date | Decision | Rationale |
|------|---------|-----------|
| 2026-05-21 | **TypeScript, not Go** | Target audience is TS/JS developers; npm distribution is critical; Go binary approach limits ecosystem composability |
| 2026-05-21 | **Framework, not just key-rotation CLI** | The original PRD described a key-rotation tool; the architecture (multi-provider, multi-consumer, transactional execution, rollback) generalizes to ANY multi-step AI agent workflow |
| 2026-05-21 | **BMAD-inspired, not BMAD-dependent** | Take the methodology (agent personas, structured planning, deterministic execution) but build a standalone runtime with no dependency on BMAD repo |
| 2026-05-21 | **npm monorepo with scoped packages** | `@rot-balance/core`, `@rot-balance/cli`, `@rot-balance/plugin-aws`, etc. — follows Vercel AI SDK and LangChain.js patterns |
| 2026-05-21 | **Open-source MIT** | Maximizes adoption; competitive moat is execution quality, not licensing |
