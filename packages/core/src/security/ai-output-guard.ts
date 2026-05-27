import type { ExecutionPolicy } from "./policy.js";
import { scrubSecrets } from "./secret-box.js";
import { sanitizeString } from "./sanitizer.js";

export class AIOutputGuardError extends Error {
  constructor(
    public readonly reason: string,
    public readonly rawOutput: string,
  ) {
    super(`AI output rejected: ${reason}`);
    this.name = "AIOutputGuardError";
    this.rawOutput = sanitizeString(scrubSecrets(rawOutput) as string);
  }
}

export interface AIGeneratedPlan {
  steps: AIGeneratedStep[];
  [key: string]: unknown;
}

export interface AIGeneratedStep {
  sequence: number;
  plugin: string;
  action: string;
  parameters: Record<string, unknown>;
  [key: string]: unknown;
}

export function validateAIOutput(
  raw: unknown,
  policy: ExecutionPolicy,
): AIGeneratedPlan {
  let parsedRaw = raw;

  // Auto-parse string responses (with optional markdown fences)
  if (typeof raw === "string") {
    let cleaned = raw.trim();
    if (cleaned.startsWith("```json")) {
      cleaned = cleaned.replace(/^```json\n/, "").replace(/\n```$/, "").trim();
    } else if (cleaned.startsWith("```")) {
      cleaned = cleaned.replace(/^```.*\n/, "").replace(/\n```$/, "").trim();
    }
    
    try {
      parsedRaw = JSON.parse(cleaned);
    } catch (err) {
      throw new AIOutputGuardError(
        "AI returned non-object output that could not be parsed as JSON",
        truncate(String(raw)),
      );
    }
  }

  // 1. Must be an object
  if (typeof parsedRaw !== "object" || parsedRaw === null || Array.isArray(parsedRaw)) {
    throw new AIOutputGuardError(
      "AI returned non-object output",
      truncate(String(raw)),
    );
  }

  const obj = parsedRaw as Record<string, unknown>;

  // 1.5. reasoning string is encouraged but optional for resilience
  if (obj.reasoning !== undefined && typeof obj.reasoning !== "string") {
    throw new AIOutputGuardError(
      "AI output reasoning must be a string",
      truncate(JSON.stringify(obj)),
    );
  }

  // 2. Must have steps array
  if (!Array.isArray(obj.steps)) {
    throw new AIOutputGuardError(
      "AI output missing 'steps' array",
      truncate(JSON.stringify(obj)),
    );
  }

  const steps = obj.steps as unknown[];

  // 3. Steps count must not exceed policy
  if (steps.length > policy.maxSteps) {
    throw new AIOutputGuardError(
      `AI generated ${steps.length} steps, policy allows maximum ${policy.maxSteps}`,
      truncate(JSON.stringify(obj)),
    );
  }

  if (steps.length === 0) {
    throw new AIOutputGuardError(
      "AI generated empty plan with 0 steps",
      truncate(JSON.stringify(obj)),
    );
  }

  // 4. Validate each step structure and constraints
  const validatedSteps: AIGeneratedStep[] = [];

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];

    if (typeof step !== "object" || step === null) {
      throw new AIOutputGuardError(
        `Step ${i + 1} is not an object`,
        truncate(JSON.stringify(step)),
      );
    }

    const s = step as Record<string, unknown>;

    // Required fields
    if (typeof s.sequence !== "number") {
      throw new AIOutputGuardError(
        `Step ${i + 1} missing or invalid 'sequence' field`,
        truncate(JSON.stringify(s)),
      );
    }
    if (typeof s.plugin !== "string" || s.plugin.length === 0) {
      throw new AIOutputGuardError(
        `Step ${s.sequence} missing or invalid 'plugin' field`,
        truncate(JSON.stringify(s)),
      );
    }
    if (typeof s.action !== "string" || s.action.length === 0) {
      throw new AIOutputGuardError(
        `Step ${s.sequence} missing or invalid 'action' field`,
        truncate(JSON.stringify(s)),
      );
    }
    if (typeof s.parameters !== "object" || s.parameters === null || Array.isArray(s.parameters)) {
      throw new AIOutputGuardError(
        `Step ${s.sequence} missing or invalid 'parameters' field`,
        truncate(JSON.stringify(s)),
      );
    }

    // Plugin allowlist check
    if (policy.allowedPlugins.length > 0 && !policy.allowedPlugins.includes(s.plugin)) {
      throw new AIOutputGuardError(
        `Step ${s.sequence} references plugin '${s.plugin}' which is not in allowed list: [${policy.allowedPlugins.join(", ")}]`,
        truncate(JSON.stringify(s)),
      );
    }

    // Action allowlist check
    if (policy.allowedActions[s.plugin]) {
      const allowed = policy.allowedActions[s.plugin];
      if (!allowed.includes(s.action)) {
        throw new AIOutputGuardError(
          `Step ${s.sequence} uses action '${s.action}' on plugin '${s.plugin}' which is not in allowed list: [${allowed.join(", ")}]`,
          truncate(JSON.stringify(s)),
        );
      }
    }

    // Parameter safety: no prototype pollution paths
    validateParameterSafety(s.sequence as number, s.parameters as Record<string, unknown>);

    validatedSteps.push({
      sequence: s.sequence as number,
      plugin: s.plugin as string,
      action: s.action as string,
      parameters: s.parameters as Record<string, unknown>,
    });
  }

  // 5. Sequence integrity
  const sequences = validatedSteps.map((s) => s.sequence).sort((a, b) => a - b);
  for (let i = 0; i < sequences.length; i++) {
    if (sequences[i] !== i + 1) {
      throw new AIOutputGuardError(
        `Step sequence integrity violated: expected ${i + 1}, got ${sequences[i]}`,
        truncate(JSON.stringify(sequences)),
      );
    }
  }

  return { ...obj, steps: validatedSteps };
}

const DANGEROUS_PARAM_PATTERNS = [
  /\.\.\//,                    // path traversal
  /__proto__/,                 // prototype pollution
  /constructor\.prototype/,    // prototype pollution
  /\$\{.*\}/,                 // template literal injection
  /\beval\b/,                  // eval injection
  /\bFunction\b\s*\(/,        // Function constructor
  /\brequire\b\s*\(/,         // require injection
  /\bimport\b\s*\(/,          // dynamic import injection
  /;\s*(rm|del|drop|truncate)/i, // command injection
];

function validateParameterSafety(
  stepSequence: number,
  params: Record<string, unknown>,
): void {
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") {
      for (const pattern of DANGEROUS_PARAM_PATTERNS) {
        if (pattern.test(value)) {
          throw new AIOutputGuardError(
            `Step ${stepSequence} parameter '${key}' contains dangerous pattern: ${pattern.source}`,
            truncate(value),
          );
        }
      }
    } else if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      validateParameterSafety(stepSequence, value as Record<string, unknown>);
    }
  }
}

function truncate(str: string, max = 200): string {
  return str.length > max ? `${str.slice(0, max)}...` : str;
}
