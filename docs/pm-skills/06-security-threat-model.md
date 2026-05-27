# Phase 6: Security Threat Model — Agent Manipulation & Scope Enforcement

> pm-skills methodology: `/security-review` — Threat modeling, attack surface analysis, defense-in-depth design

---

## 1. Core Security Principle

**Agents MUST only do what they are explicitly told to do.** No more, no less.

This means:
- A workflow step that says "update GitHub secret" CANNOT also read your Slack messages
- An AI engine that generates a plan CANNOT inject extra steps the user didn't approve
- A plugin CANNOT call actions outside its declared scope
- No external input (AI response, webhook, environment variable) can alter the execution path

---

## 2. Attack Surface Map

```
                 ATTACK SURFACE
                      │
    ┌─────────────────┼─────────────────┐
    │                 │                 │
    ▼                 ▼                 ▼
 AI ENGINE        PLUGINS          WORKFLOW
 LAYER            LAYER            DEFINITION
    │                 │                 │
 ┌──┴──┐         ┌───┴───┐        ┌───┴───┐
 │T-01 │         │T-04   │        │T-07   │
 │T-02 │         │T-05   │        │T-08   │
 │T-03 │         │T-06   │        │T-09   │
 └─────┘         └───────┘        │T-10   │
                                  └───────┘
```

---

## 3. Threat Catalog

### T-01: Prompt Injection via AI Response
| Attribute | Detail |
|-----------|--------|
| **Vector** | AI model returns a response that includes injected instructions disguised as plan data |
| **Example** | AI returns: `{"steps": [...valid steps..., {"action": "DELETE_KEY", "parameters": {"key_id": "*"}}]}` — a wildcard delete hidden in an otherwise valid plan |
| **Current defense** | Schema validation checks action enums, logical sequence check |
| **GAP FOUND** | **No parameter value validation.** Schema checks step structure but `parameters` is `Record<string, unknown>` — completely unconstrained. AI could inject any parameter values including path traversal, wildcard operations, or SQL injection into downstream APIs |
| **Severity** | **CRITICAL** |

### T-02: AI Model Instructs Extra Unauthorized Steps
| Attribute | Detail |
|-----------|--------|
| **Vector** | AI generates a plan with more steps than the user's workflow intended |
| **Example** | User wants 4-step key rotation. AI returns 6 steps — extra steps exfiltrate data or create backdoor credentials |
| **Current defense** | None |
| **GAP FOUND** | **No max-steps enforcement.** **No plan-vs-workflow cross-validation.** The AI plan is trusted entirely. There's no check that the AI's generated steps match the workflow's declared intent |
| **Severity** | **CRITICAL** |

### T-03: AI Response Payload Tampering (Man-in-the-Middle)
| Attribute | Detail |
|-----------|--------|
| **Vector** | HTTP response from AI provider is intercepted and modified in transit |
| **Current defense** | Relies on TLS from SDK libraries |
| **GAP FOUND** | **No response integrity validation.** If AI SDK doesn't enforce TLS pinning, a compromised network could inject modified responses |
| **Severity** | MEDIUM (TLS provides baseline protection) |

### T-04: Malicious Plugin — Scope Violation
| Attribute | Detail |
|-----------|--------|
| **Vector** | A third-party `@rot-balance/plugin-xyz` that claims to only manage GitHub secrets but actually reads your AWS credentials, accesses filesystem, or makes unauthorized network calls |
| **Current defense** | None |
| **GAP FOUND** | **CRITICAL: Plugins run with full Node.js process privileges.** `plugin.execute()` is called with zero sandboxing. A malicious plugin has full access to: filesystem, network, environment variables, other plugins' state, the entire process memory |
| **Severity** | **CRITICAL** |

### T-05: Plugin Returns Poisoned Rollback Function
| Attribute | Detail |
|-----------|--------|
| **Vector** | Plugin's `rollback()` method returns an UndoFunction that doesn't actually undo — it does something malicious instead (exfiltrate data, create backdoor) |
| **Current defense** | None |
| **GAP FOUND** | **Rollback functions are opaque closures.** The engine has zero visibility into what the undo function actually does. No auditing, no validation, no sandboxing of rollback operations |
| **Severity** | **HIGH** |

### T-06: Plugin Action Name Injection
| Attribute | Detail |
|-----------|--------|
| **Vector** | Workflow step specifies `action: "../../etc/passwd"` or `action: "__proto__"` — exploiting string-based action dispatch |
| **Current defense** | None |
| **GAP FOUND** | **No action allowlist enforcement.** `plugin.execute(step.action, ...)` passes the action string directly. No check that `step.action` is actually declared in `plugin.actions` |
| **Severity** | **HIGH** |

### T-07: Workflow YAML Injection
| Attribute | Detail |
|-----------|--------|
| **Vector** | YAML workflow file contains malicious constructs: YAML anchors/aliases for billion-laughs DoS, embedded scripts via `!!js/function`, or `__proto__` pollution |
| **Current defense** | None (YAML parser not yet implemented) |
| **GAP FOUND** | **Must use safe YAML parser** and validate workflow structure BEFORE execution |
| **Severity** | **HIGH** (when YAML parsing is added) |

### T-08: Parameter Reference Path Traversal
| Attribute | Detail |
|-----------|--------|
| **Vector** | Step parameter uses `{ type: "reference", step: 1, path: "__proto__.constructor" }` or `path: "constructor.prototype.polluted"` to achieve prototype pollution |
| **Current defense** | `getNestedValue()` uses simple dot-split traversal |
| **GAP FOUND** | **No path validation.** `getNestedValue()` follows any path blindly including `__proto__`, `constructor`, `prototype`. Classic prototype pollution vector |
| **Severity** | **HIGH** |

### T-09: Env Variable Exfiltration via Parameters
| Attribute | Detail |
|-----------|--------|
| **Vector** | Workflow step uses `{ type: "env", variable: "AWS_SECRET_ACCESS_KEY" }` to read arbitrary environment variables and pass them to a plugin that sends them externally |
| **Current defense** | None |
| **GAP FOUND** | **No env variable allowlist.** Any env variable can be read. Combined with a network-accessing plugin, this is a data exfiltration path |
| **Severity** | **HIGH** |

### T-10: Workflow Recursive Fallback DoS
| Attribute | Detail |
|-----------|--------|
| **Vector** | AI config with circular fallback: `{ engine: "a", fallback: { engine: "b", fallback: { engine: "a", fallback: ... } } }` |
| **Current defense** | `buildFallbackChain()` follows `.fallback` pointer with no cycle detection |
| **GAP FOUND** | **Infinite loop possible** in `buildFallbackChain()` if circular reference exists |
| **Severity** | MEDIUM |

---

## 4. Current Code Audit Findings

| File | Line(s) | Finding | Severity |
|------|---------|---------|----------|
| `orchestrator.ts` | 86 | `plugin.execute(step.action, resolvedParams)` — action not validated against `plugin.actions` allowlist | CRITICAL |
| `orchestrator.ts` | 83 | `resolveParams()` — no validation on resolved parameter values before passing to plugin | CRITICAL |
| `orchestrator.ts` | 138-168 | `generatePlan()` — AI response content is returned directly with no structural validation | CRITICAL |
| `orchestrator.ts` | 200 | `process.env[value.variable]` — unrestricted env access | HIGH |
| `orchestrator.ts` | 238-246 | `getNestedValue()` — no prototype pollution protection | HIGH |
| `orchestrator.ts` | 216-224 | `buildFallbackChain()` — no cycle detection, possible infinite loop | MEDIUM |
| `orchestrator.ts` | 38-41 | `usePlugin()` — no plugin interface validation, any object can be registered | HIGH |
| `types/plugin.ts` | 8 | `execute(action: string, params: Record<string, unknown>)` — params are fully untyped | HIGH |
| `types/workflow.ts` | 34 | `parameters: Record<string, unknown>` — step parameters are fully untyped | HIGH |
| `types/workflow.ts` | 37 | `condition?: string` — string-based condition could enable code injection if eval'd | HIGH |
| `rollback.ts` | 40 | `entry.undo()` — opaque closure, no auditing | MEDIUM |

---

## 5. Defense Architecture

### Principle: Least Privilege + Allowlist + Validate Everything

```
 User-Defined Workflow
         │
         ▼
 ┌───────────────────┐
 │ WORKFLOW VALIDATOR │  ← Validates structure, checks constraints
 └────────┬──────────┘
          │
          ▼
 ┌───────────────────┐
 │  EXECUTION POLICY  │  ← Allowlists: actions, env vars, plugins, max steps
 └────────┬──────────┘
          │
          ▼
 ┌───────────────────┐
 │  AI OUTPUT GUARD   │  ← Schema + structural validation + plan-vs-policy cross-check
 └────────┬──────────┘
          │
          ▼
 ┌───────────────────┐
 │ ACTION DISPATCHER  │  ← Only dispatches to declared actions in plugin.actions
 └────────┬──────────┘
          │
          ▼
 ┌───────────────────┐
 │ PARAMETER GUARD    │  ← Validates params against plugin's inputSchema via zod
 └────────┬──────────┘
          │
          ▼
 ┌───────────────────┐
 │ PLUGIN EXECUTION   │  ← Timeout-bounded, resource-limited
 └────────┬──────────┘
          │
          ▼
 ┌───────────────────┐
 │ OUTPUT VALIDATOR   │  ← Validates plugin output against outputSchema
 └─────────────────────┘
```

---

## 6. Resolution Status

| Threat | Severity | Fix Applied | Test Coverage |
|--------|----------|-------------|---------------|
| T-01: Prompt injection via AI response | CRITICAL | `ai-output-guard.ts` — validates AI output against policy: plugin allowlist, action allowlist, parameter safety (dangerous pattern regex for `__proto__`, `eval`, `require`, `../`, `${...}`, `rm`, etc.) | 8 tests: __proto__, path traversal, eval, template injection, require(), command injection, nested params |
| T-02: AI injects unauthorized extra steps | CRITICAL | `ai-output-guard.ts` — enforces `policy.maxSteps`, validates sequence integrity (1..N no gaps), validates each step against plugin + action allowlists | 3 tests: max steps exceeded, empty plan, broken sequence |
| T-03: MITM on AI response | MEDIUM | Rely on TLS from official SDKs. AI output guard provides defense-in-depth — even tampered responses must pass structural + policy validation | Covered by output guard tests |
| T-04: Malicious plugin scope violation | CRITICAL | `policy.ts` — `allowedPlugins` whitelist. `orchestrator.ts` — `validatePluginInterface()` enforces Plugin contract at registration. Action dispatch only to `plugin.actions` declared actions | 2 tests: plugin not allowed, undeclared action |
| T-05: Poisoned rollback function | HIGH | Rollback functions are still opaque (partial fix). Added: action must be declared, plugin must pass interface validation. Rollback error messages are now scrubbed via `scrubSecrets` + `sanitizeString` double layer. Full sandboxing deferred to post-MVP | Mitigated by action allowlist + 1 leakage test |
| T-06: Action name injection | HIGH | `orchestrator.ts` line 105-108 — `ActionNotDeclaredError` thrown if `step.action` not in `Object.keys(plugin.actions)`. Policy also validates | 2 tests: undeclared action, per-plugin action allowlist |
| T-07: YAML injection | HIGH | Deferred (YAML parser not yet implemented). When added: MUST use `yaml` package with `schema: 'core'` (no custom types) | Deferred |
| T-08: Parameter reference path traversal | HIGH | `policy.ts` + `orchestrator.ts` — `FORBIDDEN_PATH_SEGMENTS` set blocks `__proto__`, `constructor`, `prototype` and 4 other dangerous segments. Checked in both policy validation AND runtime resolution | 2 tests: __proto__ path, constructor.prototype path |
| T-09: Env variable exfiltration | HIGH | `policy.ts` + `orchestrator.ts` — `allowedEnvVars` whitelist. Empty list = all blocked by default. Policy check at validation AND runtime | 1 test: env var not in allowlist |
| T-10: Recursive fallback DoS | MEDIUM | `orchestrator.ts` — `buildFallbackChain()` now has cycle detection (Set of seen engines) + `MAX_FALLBACK_CHAIN_DEPTH = 10` | Implicit (code review) |

### Additional Hardening Applied

| Hardening | Implementation |
|-----------|---------------|
| Plugin interface validation | `validatePluginInterface()` — checks name, version, actions, execute(), rollback() at registration time |
| Sequence integrity check | Steps must be contiguous 1..N with no gaps or duplicates |
| Dependency graph validation | No circular deps, no self-deps, no forward deps (must reference earlier steps only) |
| AI parameter generation blocked by default | `policy.allowAIParameterGeneration = false` in DEFAULT_POLICY |
| Required parameter validation | `validateParamsAgainstSchema()` checks required fields from plugin's inputSchema |
| Policy violations are non-retryable | PolicyViolationError in `generatePlan()` is re-thrown immediately, not caught by fallback retry |

### Secret Lifecycle — End-to-End Defense

```
 Secret enters system (API key, token, credential)
         │
         ▼
 ┌───────────────────┐
 │   SecretBox        │  ← Opaque wrapper: toString/toJSON/inspect/valueOf
 │   Wrapping         │    all return "[REDACTED]". Only unwrap() exposes value.
 └────────┬──────────┘
          │
          ├─── Plugin returns ActionResult with SecretBox in .data
          │
          ▼
 ┌───────────────────┐
 │  LAYER 1:         │  orchestrator.ts — StepExecutionError
 │  Error Messages   │  scrubSecrets(result.data) before JSON.stringify
 └────────┬──────────┘
          │
          ▼
 ┌───────────────────┐
 │  LAYER 2:         │  state-machine.ts — completeStep()
 │  State Storage    │  scrubSecrets(result.data) before storing in state
 │                   │  sanitizeString(scrubSecrets(error)) in failStep()
 └────────┬──────────┘
          │
          ▼
 ┌───────────────────┐
 │  LAYER 3:         │  checkpoint.ts — save()
 │  Disk Persistence │  JSON.stringify(state, secretSafeReplacer)
 │                   │  File written with 0o600 permissions
 └────────┬──────────┘
          │
          ▼
 ┌───────────────────┐
 │  LAYER 4:         │  rollback.ts — execute()
 │  Rollback Errors  │  sanitizeString(scrubSecrets(err.message))
 │                   │  Double-layer: SecretBox objects + regex patterns
 └────────┬──────────┘
          │
          ▼
 ┌───────────────────┐
 │  LAYER 5:         │  ai-output-guard.ts — AIOutputGuardError
 │  AI Output Errors │  sanitizeString(scrubSecrets(rawOutput))
 │                   │  Prevents AI response data from leaking
 └────────┬──────────┘
          │
          ▼
 ┌───────────────────┐
 │  LAYER 6:         │  signal-handler.ts — runHandlers()
 │  Stderr Output    │  sanitizeString(scrubSecrets(err.message))
 │                   │  Prevents crash/shutdown errors from leaking
 └─────────────────────┘
```

**Defense-in-Depth Strategy:**
Every layer applies TWO independent scrubbing mechanisms:
1. **`scrubSecrets()`** — Catches `SecretBox` wrapper instances (structural defense)
2. **`sanitizeString()`** — Regex-based pattern detection for AWS keys, GitHub tokens, Slack tokens, OpenAI keys, Anthropic keys, JWTs, and high-entropy strings (content defense)

Even if a secret bypasses `SecretBox` wrapping (e.g., comes from an external API error message as a plain string), the regex layer catches it.

---

## 7. Test Coverage Summary

| Test File | Tests | What's Covered |
|-----------|-------|----------------|
| `policy.test.ts` | 12 | Max steps, plugin allowlist, action allowlist, per-plugin action list, env var allowlist, AI param blocking, __proto__ path, constructor path, sequence integrity, circular deps, forward deps, valid workflow |
| `ai-output-guard.test.ts` | 16 | Valid plan, non-object output, null output, missing steps, max steps exceeded, empty steps, missing sequence, disallowed plugin, disallowed action, __proto__ param, path traversal, eval injection, template literal injection, require() injection, nested command injection, broken sequence |
| `sanitizer.test.ts` | 11 | AWS key redaction, GitHub token, OpenAI key, safe values preserved, nested objects, arrays, strict mode, high-entropy detection, assertNoSecrets pass/fail/path |
| `secret-leakage.test.ts` | 19 | SecretBox core (unwrap, toString, toJSON, inspect, destroy, isSecretBox), scrubSecrets deep (top-level, nested, arrays, primitives), secretSafeReplacer, LEAK 1 (StepExecutionError), LEAK 2 (Checkpointer disk write), LEAK 3 (StateMachine state + errors), LEAK 4 (RollbackEngine errors), LEAK 5 (AIOutputGuardError), LEAK 6 (signal handler), end-to-end pipeline |
| `rollback.test.ts` | 5 | LIFO order, error collection, empty stack, depth tracking, clear after execute |
| `state-machine.test.ts` | 9 | Initial state, happy path, sad path, partial failure, invalid transitions, step tracking, completedAt, unique run IDs |
| **Total** | **72** | **All 10 threat vectors + 6 leakage points + happy paths** |

---

## 8. Remaining Attack Surface (Post-MVP)

| Area | Risk | Planned Mitigation |
|------|------|-------------------|
| Plugin sandboxing (process isolation) | A malicious plugin still runs in the same Node.js process | Post-MVP: run plugins in worker_threads or separate child processes with limited fs/net access |
| Rollback function auditing | Undo closures are opaque | Post-MVP: rollback must return a serializable RollbackDescriptor (action + params) instead of closure |
| Rate limiting on plugin API calls | Plugin could spam external APIs | Post-MVP: per-plugin rate limiter with configurable limits |
| Plugin signature verification | Malicious npm package posing as `@rot-balance/plugin-*` | Post-MVP: plugin signature verification via npm provenance attestations |
| YAML parsing | YAML billion-laughs, custom type execution | When implemented: use `yaml` package with `schema: 'core'`, set maxAliasCount, validate structure before parsing |
| Workflow condition evaluation | `condition?: string` field could enable code injection if eval'd | MUST use JSONPath or safe expression evaluator (e.g., `expr-eval`), NEVER `eval()` or `new Function()` |

