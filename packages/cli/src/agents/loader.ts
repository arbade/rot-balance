import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYAML } from "yaml";
import type { AgentDefinition, AgentWorkflowTemplate } from "@rot-balance/core";
import type { RotBalanceConfig } from "../config.js";
import { DEFAULT_AGENTS } from "./definitions.js";
import { DEFAULT_WORKFLOW_TEMPLATES } from "./templates.js";

const USER_AGENTS_PATH = join(
  process.env.HOME ?? process.env.USERPROFILE ?? ".",
  ".rot-balance",
  "agents.yaml",
);

export function loadAgentDefinitions(config?: RotBalanceConfig): Record<string, AgentDefinition> {
  let agents = structuredClone(DEFAULT_AGENTS);

  if (config?.agents) {
    for (const [id, overrides] of Object.entries(config.agents)) {
      if (agents[id]) {
        agents[id] = mergeAgentDefinition(agents[id], overrides);
      } else {
        if (isFullAgentDefinition(overrides)) {
          agents[id] = overrides as AgentDefinition;
        }
      }
    }
  }

  if (existsSync(USER_AGENTS_PATH)) {
    try {
      const raw = readFileSync(USER_AGENTS_PATH, "utf-8");
      const userAgents = parseYAML(raw) as Record<string, Partial<AgentDefinition>> | null;
      if (userAgents && typeof userAgents === "object") {
        for (const [id, overrides] of Object.entries(userAgents)) {
          if (agents[id]) {
            agents[id] = mergeAgentDefinition(agents[id], overrides);
          } else if (isFullAgentDefinition(overrides)) {
            agents[id] = overrides as AgentDefinition;
          }
        }
      }
    } catch {
      // User agents file is optional; ignore parse errors
    }
  }

  return agents;
}

export function loadWorkflowTemplates(
  config?: RotBalanceConfig,
  agents?: Record<string, AgentDefinition>,
): Record<string, AgentWorkflowTemplate> {
  const templates = structuredClone(DEFAULT_WORKFLOW_TEMPLATES);

  if (agents) {
    for (const template of Object.values(templates)) {
      template.agents = agents;
    }
  }

  if (config?.ai) {
    for (const template of Object.values(templates)) {
      template.ai = {
        engine: config.ai.engine,
        model: config.ai.model,
        temperature: config.ai.temperature,
      };
    }
  }

  return templates;
}

export function mergeAgentDefinition(
  base: AgentDefinition,
  override: Partial<AgentDefinition>,
): AgentDefinition {
  const merged = { ...base };

  if (override.name !== undefined) merged.name = override.name;
  if (override.role !== undefined) merged.role = override.role;
  if (override.icon !== undefined) merged.icon = override.icon;
  if (override.temperature !== undefined) merged.temperature = override.temperature;
  if (override.maxTokens !== undefined) merged.maxTokens = override.maxTokens;

  // systemPrompt: full replace (not appended)
  if (override.systemPrompt !== undefined) merged.systemPrompt = override.systemPrompt;

  // Arrays: append unique values
  if (override.expertise) {
    merged.expertise = [...new Set([...base.expertise, ...override.expertise])];
  }
  if (override.guidelines) {
    merged.guidelines = [...new Set([...base.guidelines, ...override.guidelines])];
  }
  if (override.allowedPlugins) {
    merged.allowedPlugins = override.allowedPlugins;
  }

  // allowedActions: deep merge
  if (override.allowedActions) {
    merged.allowedActions = { ...base.allowedActions };
    for (const [plugin, actions] of Object.entries(override.allowedActions)) {
      merged.allowedActions[plugin] = actions;
    }
  }

  return merged;
}

function isFullAgentDefinition(obj: Partial<AgentDefinition>): boolean {
  return Boolean(obj.id && obj.name && obj.role && obj.systemPrompt);
}
