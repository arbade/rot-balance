# Phase 2: Competitive Analysis & Product Strategy Canvas

> pm-skills methodology: `/strategy`, `/competitive-analysis`

---

## 1. Market Landscape Overview

The AI agent orchestration market in 2026 is fragmented across four quadrants:

```
                    HIGH INTELLIGENCE
                    (AI-native, agents)
                          |
        CrewAI            |          rot-balance ← TARGET
        AutoGen/MAF       |          (fills the gap)
        LangGraph         |
                          |
 HIGH ────────────────────┼──────────────────── LOW
 COMPLEXITY               |               COMPLEXITY
                          |
        n8n               |          Vercel AI SDK
        Zapier            |          Composio
        Semantic Kernel   |
                          |
                    LOW INTELLIGENCE
                    (workflow/tool-based)
```

**rot-balance targets the uniquely vacant "high intelligence, low complexity" quadrant** — AI-native agent orchestration that's actually simple to use.

---

## 2. Competitor Deep Dives

### 2.1 BMAD (Breakthrough Method of Agile AI-Driven Development)

| Attribute | Detail |
|-----------|--------|
| **What it does** | Open-source methodology with 12+ specialized AI agent personas (analyst, architect, dev, QA) mirroring a real agile team |
| **Architecture** | Agent-based with role personas, skills, plugins. Context-window-aware. Markdown-driven |
| **Supported models** | Model-agnostic (prompt-based, works with any LLM via IDE) |
| **SaaS integrations** | None — IDE-focused (Claude Code, Cursor, Windsurf) |
| **Distribution** | Git clone / markdown files loaded into AI IDE |
| **Pricing** | Free, MIT |
| **Key strength** | Proven methodology, deep agent persona design, community adoption |
| **Key limitation** | **No runtime execution.** It's a methodology, not a framework. No API, no SDK, no programmatic agent execution, no SaaS connectors |
| **rot-balance advantage** | Takes BMAD's methodology and makes it executable as a real runtime framework |

### 2.2 LangChain / LangGraph

| Attribute | Detail |
|-----------|--------|
| **What it does** | Python/JS framework for chaining LLM calls; LangGraph adds stateful graph-based orchestration with checkpointing |
| **Architecture** | Chain-based (LangChain) / directed graph with state (LangGraph) |
| **Supported models** | OpenAI, Anthropic, Google, Cohere, HuggingFace, local — 700+ integrations |
| **SaaS integrations** | 700+ via community packages |
| **Distribution** | pip, npm (`@langchain/core`) |
| **Pricing** | MIT open-source. LangSmith: Free (5K traces/mo), Plus $39/mo, Enterprise custom. LangGraph Platform: paid hosted |
| **Key strength** | Largest ecosystem, most integrations, production-proven |
| **Key limitation** | Steep learning curve, frequent breaking API changes, over-engineered abstractions, Python-first (JS is second-class), no built-in transactional rollback |
| **rot-balance advantage** | TypeScript-first, dramatically simpler API, built-in transactional safety, no abstraction tax |

### 2.3 CrewAI

| Attribute | Detail |
|-----------|--------|
| **What it does** | Multi-agent orchestration where role-based AI agents collaborate via delegation. Claims 60% of Fortune 500 |
| **Architecture** | Agent-based with crew/task/process model. Sequential, hierarchical, custom flows |
| **Supported models** | OpenAI, Anthropic, Google, local via LiteLLM |
| **SaaS integrations** | 100+ built-in tools + Composio for 250+ apps |
| **Distribution** | pip only. Enterprise SaaS |
| **Pricing** | Free (50 exec/mo), Pro $25/mo (100 exec), Enterprise $60K-$120K/yr |
| **Key strength** | Best multi-agent patterns, strong enterprise adoption, good DX |
| **Key limitation** | **Python-only**, execution-based pricing explodes at scale, no TypeScript, memory management issues |
| **rot-balance advantage** | TypeScript-native, no per-execution pricing, built-in rollback, npm distribution |

### 2.4 Microsoft Agent Framework (AutoGen + Semantic Kernel)

| Attribute | Detail |
|-----------|--------|
| **What it does** | Unified .NET + Python SDK for single/multi-agent systems with MCP and A2A protocol support. Merged from AutoGen + Semantic Kernel (April 2026) |
| **Architecture** | Async actor-model with event-driven messaging, GroupChat, workflow orchestration |
| **Supported models** | Azure OpenAI, OpenAI, Anthropic, Google, local |
| **SaaS integrations** | Azure ecosystem (AI Foundry, Cosmos DB), MCP protocol |
| **Distribution** | pip, NuGet. No npm |
| **Pricing** | Free open-source. Azure infra costs for production |
| **Key strength** | Microsoft backing, deep Azure integration, enterprise credibility |
| **Key limitation** | Heavy Azure coupling, .NET-first, complex setup, API instability during consolidation, no npm package |
| **rot-balance advantage** | Zero cloud dependency, TypeScript-native, simpler mental model, runs anywhere |

### 2.5 Vercel AI SDK

| Attribute | Detail |
|-----------|--------|
| **What it does** | TypeScript toolkit for AI-powered web apps with streaming UI, tool calling, structured output, multi-provider AI Gateway |
| **Architecture** | SDK-based with React/Vue/Svelte hooks. AI Gateway for routing/retries/caching |
| **Supported models** | OpenAI, Anthropic, Google, Mistral, Cohere via AI Gateway |
| **SaaS integrations** | None — web-focused, tool calling for custom integrations |
| **Distribution** | npm (`ai`, `@ai-sdk/openai`, etc.) |
| **Pricing** | Free open-source. AI Gateway pay-as-you-go. Vercel hosting: Free → Pro $20/mo |
| **Key strength** | Best TypeScript DX, streaming UI, Vercel ecosystem |
| **Key limitation** | **Web-app focused only.** No backend agent orchestration, no multi-agent patterns, no SaaS connectors, no transactional safety, no rollback |
| **rot-balance advantage** | Backend-native agent orchestration, multi-agent support, transactional execution, SaaS connectors |

### 2.6 n8n

| Attribute | Detail |
|-----------|--------|
| **What it does** | Open-source workflow automation with visual editor and AI agent nodes across 400+ integrations |
| **Architecture** | Visual DAG editor with AI agent nodes embedded in workflows |
| **Supported models** | OpenAI, Anthropic, Google, local via AI agent node |
| **SaaS integrations** | 400+ native |
| **Distribution** | npm (`n8n`), Docker, SaaS cloud |
| **Pricing** | Self-hosted free. Cloud: €24-€800/mo. Execution-based |
| **Key strength** | Visual editor, huge integration catalog, self-hostable |
| **Key limitation** | AI is supplementary (not AI-native), limited agent-to-agent communication, visual editor constrains complex logic, not a framework for programmatic use |
| **rot-balance advantage** | Code-first, AI-native, composable agents, programmatic SDK |

### 2.7 Composio

| Attribute | Detail |
|-----------|--------|
| **What it does** | Integration platform providing 900+ pre-built, AI-optimized tool connectors with managed auth |
| **Architecture** | Tool/integration layer — framework-agnostic |
| **Supported models** | Model-agnostic (provides tools, not orchestration) |
| **SaaS integrations** | 900+ |
| **Distribution** | pip, npm (`composio-core`). SaaS dashboard |
| **Pricing** | Free tier, $29/mo (startups), $229/mo (SMB), Enterprise custom |
| **Key strength** | Largest AI-optimized integration catalog, managed auth |
| **Key limitation** | **Integration layer only** — needs a separate agent framework, no orchestration, no state management, no rollback |
| **rot-balance advantage** | Full orchestration + can consume Composio's tools as a plugin layer |

### 2.8 Claude Agent SDK / OpenAI Agents SDK

| Attribute | Detail |
|-----------|--------|
| **What it does** | Vendor-specific agent frameworks (Claude: Agent SDK + Managed Agents; OpenAI: Agents SDK, successor to Swarm) |
| **Architecture** | Agent-loop based with tool use. Claude: bash/file/MCP. OpenAI: handoffs, guardrails, tracing |
| **Supported models** | **Single-vendor locked.** Claude SDK: Claude only. OpenAI SDK: OpenAI only |
| **SaaS integrations** | Claude: MCP servers (growing). OpenAI: hosted tools (code interpreter, file search) |
| **Distribution** | npm/pip |
| **Pricing** | Claude: included in Max $100/mo, per-token API. OpenAI: per-token API |
| **Key strength** | Deepest integration with their respective models, managed hosting |
| **Key limitation** | **Vendor lock-in.** Cannot switch models. Cannot use both Claude AND GPT in the same workflow. No transactional rollback across SaaS integrations |
| **rot-balance advantage** | Multi-model (use Claude AND GPT in same workflow), multi-SaaS, transactional safety, vendor-neutral |

---

## 3. Feature Comparison Matrix

| Capability | rot-balance | BMAD | LangChain | CrewAI | MS MAF | Vercel AI | n8n | Composio | Claude/OpenAI SDK |
|-----------|:-----------:|:----:|:---------:|:------:|:------:|:---------:|:---:|:--------:|:-----------------:|
| TypeScript-native | **Yes** | No | Partial | No | No | **Yes** | Yes | Yes | Yes |
| npm installable | **Yes** | No | Yes | No | No | **Yes** | Yes | Yes | Yes |
| Multi-model support | **Yes** | Yes* | **Yes** | Yes | Yes | **Yes** | Yes | N/A | **No** |
| Agent personas/roles | **Yes** | **Yes** | No | **Yes** | Yes | No | No | No | No |
| Multi-SaaS connectors | **Yes** | No | **Yes** | Yes | Partial | No | **Yes** | **Yes** | Partial |
| Transactional execution | **Yes** | No | No | No | Partial | No | No | No | No |
| LIFO rollback | **Yes** | No | No | No | No | No | No | No | No |
| State checkpointing | **Yes** | No | **Yes** | No | **Yes** | No | Yes | No | No |
| Zero-knowledge security | **Yes** | N/A | No | No | No | No | No | No | No |
| CLI + SDK dual interface | **Yes** | No | No | No | No | No | CLI | No | Yes |
| Declarative workflows | **Yes** | Yes* | Yes | Yes | Yes | No | **Yes** | No | No |
| Plugin architecture | **Yes** | **Yes** | **Yes** | Yes | **Yes** | Yes | **Yes** | N/A | Partial |
| Self-hostable | **Yes** | N/A | **Yes** | Yes | Yes | Partial | **Yes** | No | No |
| Free & open-source | **Yes** | **Yes** | **Yes** | Partial | **Yes** | **Yes** | **Yes** | Partial | No |

*BMAD: methodology-level, not runtime

---

## 4. Product Strategy Canvas

### Vision
**Make multi-model AI agent orchestration as reliable and simple as database transactions.**

### Target Segment
Senior TypeScript/Node.js developers building AI-powered automations, DevOps tooling, and backend agent workflows — who currently either (a) use Python frameworks reluctantly, (b) roll custom orchestration code, or (c) are locked into single-vendor SDKs.

### Unique Value Proposition
> **rot-balance is the only TypeScript-native AI orchestration framework that combines multi-model intelligence, multi-SaaS connectivity, and transactional execution safety — installable with a single `npm install`.**

### Unfair Advantage
1. **Transactional execution with LIFO rollback** — no other AI framework has this
2. **Zero-knowledge security** — secrets never touch the LLM or leave the local process
3. **BMAD-inspired methodology made executable** — proven agent persona patterns, now as runtime code
4. **TypeScript-native in a Python-dominated market** — serves the underserved TS developer population

### Key Metrics
- Weekly active installations (npm)
- Successful workflow executions per month
- Rollback-prevented incidents (safety metric)
- Model providers used per workflow (multi-model adoption)
- Plugin ecosystem growth (community connectors)

### Cost Structure
- Open-source maintenance (core team time)
- CI/CD infrastructure (GitHub Actions — free for OSS)
- Documentation hosting (Vercel/Netlify — free tier)
- npm registry (free)

### Revenue Streams (Future)
- **rot-balance Cloud** — managed execution with observability dashboard
- **Enterprise Support** — SLA-backed support contracts
- **Premium Plugins** — certified enterprise connectors (SAP, ServiceNow, Salesforce)

---

## 5. Strategic Positioning Statement

**For** TypeScript developers building AI-powered automations,
**Who** need multi-model agent orchestration across SaaS platforms,
**rot-balance** is an open-source AI orchestration framework
**That** provides transactional execution safety with automatic rollback.
**Unlike** LangChain (complex, Python-first), CrewAI (Python-only, expensive), and vendor SDKs (model-locked),
**rot-balance** is TypeScript-native, model-agnostic, and treats every workflow step like a database transaction — if anything fails, everything rolls back cleanly.

---

## 6. What rot-balance is NOT

| It is NOT | Instead it IS |
|-----------|--------------|
| A BMAD fork or clone | BMAD-inspired, standalone runtime framework |
| A workflow GUI builder (like n8n) | Code-first framework with CLI + SDK |
| A SaaS platform | Self-hosted open-source tool, installable via npm |
| An LLM wrapper (like LiteLLM) | Full orchestration framework with state management, rollback, and plugin system |
| A replacement for Composio | Composable with Composio — rot-balance orchestrates, Composio provides connectors |
| Only a key rotation tool | The key rotation use-case was the genesis; the architecture generalizes to any multi-step AI agent workflow |
