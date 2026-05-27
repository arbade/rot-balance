import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { parse as parseYAML, stringify as stringifyYAML } from "yaml";
import type { ExecutionPolicy, PluginConfig, AIConfig } from "@rot-balance/core";

// ── Config types ──────────────────────────────────────────────────

export interface AIConfigBlock {
  engine: string;
  model: string;
  temperature?: number;
  fallback?: AIConfigBlock;
}

export interface PluginConfigBlock {
  credentials?: Record<string, string>;
  options?: Record<string, unknown>;
}

export interface AgentConfigOverride {
  name?: string;
  role?: string;
  icon?: string;
  expertise?: string[];
  systemPrompt?: string;
  guidelines?: string[];
  allowedPlugins?: string[];
  allowedActions?: Record<string, string[]>;
  temperature?: number;
  maxTokens?: number;
}

export interface RotBalanceConfig {
  version: string;
  ai: AIConfigBlock;
  plugins: Record<string, PluginConfigBlock>;
  policy?: Partial<ExecutionPolicy>;
  workflows?: string[];
  agents?: Record<string, AgentConfigOverride>;
}

// ── Constants ─────────────────────────────────────────────────────

const CONFIG_FILENAME = "rot-balance.config.yaml";

// ── Public API ────────────────────────────────────────────────────

export function getConfigPath(cwd?: string): string {
  return join(cwd ?? process.cwd(), CONFIG_FILENAME);
}

export function configExists(cwd?: string): boolean {
  return existsSync(getConfigPath(cwd));
}

export function loadConfig(cwd?: string): RotBalanceConfig {
  const configPath = getConfigPath(cwd);

  if (!existsSync(configPath)) {
    throw new Error(
      `Config file not found: ${configPath}\nRun \`rot-balance init\` to create one.`,
    );
  }

  const raw = readFileSync(configPath, "utf-8");
  const parsed = parseYAML(raw) as Record<string, unknown>;

  return validateConfig(parsed);
}

export function serializeConfig(config: RotBalanceConfig): string {
  return stringifyYAML(config, { lineWidth: 120 });
}

export function resolveCredentials(block: PluginConfigBlock): PluginConfig {
  const resolved: Record<string, string> = {};
  const missing: string[] = [];

  if (block.credentials) {
    for (const [key, value] of Object.entries(block.credentials)) {
      if (typeof value === "string" && value.startsWith("$")) {
        const envVar = value.slice(1);
        const envValue = process.env[envVar];
        if (!envValue) {
          missing.push(envVar);
        } else {
          resolved[key] = envValue;
        }
      } else {
        resolved[key] = String(value);
      }
    }
  }

  if (missing.length > 0) {
    throw new Error(
      `Missing environment variables: ${missing.join(", ")}\nSet them in your .env file or shell environment.`,
    );
  }

  return {
    credentials: resolved,
    options: block.options,
  };
}

export function resolveAIConfig(block: AIConfigBlock): AIConfig {
  const config: AIConfig = {
    engine: block.engine,
    model: block.model,
    temperature: block.temperature,
  };

  if (block.fallback) {
    config.fallback = resolveAIConfig(block.fallback);
  }

  return config;
}

// ── Validation ────────────────────────────────────────────────────

function validateConfig(raw: Record<string, unknown>): RotBalanceConfig {
  if (!raw.version || typeof raw.version !== "string") {
    throw new Error("Config missing required field: version");
  }

  if (!raw.ai || typeof raw.ai !== "object") {
    throw new Error("Config missing required field: ai");
  }

  const ai = raw.ai as Record<string, unknown>;
  if (!ai.engine || typeof ai.engine !== "string") {
    throw new Error("Config ai.engine is required and must be a string");
  }
  if (!ai.model || typeof ai.model !== "string") {
    throw new Error("Config ai.model is required and must be a string");
  }

  if (!raw.plugins || typeof raw.plugins !== "object") {
    throw new Error("Config missing required field: plugins");
  }

  const plugins = raw.plugins as Record<string, unknown>;
  for (const [name, pluginConfig] of Object.entries(plugins)) {
    if (typeof pluginConfig !== "object" || pluginConfig === null) {
      throw new Error(`Config plugins.${name} must be an object`);
    }
    const pc = pluginConfig as Record<string, unknown>;
    if (pc.credentials) {
      const creds = pc.credentials as Record<string, unknown>;
      for (const [key, value] of Object.entries(creds)) {
        if (typeof value !== "string" || !value.startsWith("$")) {
          throw new Error(
            `Config plugins.${name}.credentials.${key} must be a string starting with '$' (use $ENV_VAR format). Hardcoded credentials are not allowed.`,
          );
        }
      }
    }
  }

  return raw as unknown as RotBalanceConfig;
}
