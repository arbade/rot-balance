import { Orchestrator } from "@rot-balance/core";
import type { Plugin, AIEngineAdapter } from "@rot-balance/core";
import type { RotBalanceConfig, PluginConfigBlock, AIConfigBlock } from "./config.js";
import { resolveCredentials, resolveAIConfig } from "./config.js";

// ── Static registries ─────────────────────────────────────────────

interface RegistryEntry {
  package: string;
  className: string;
}

export const PLUGIN_REGISTRY: Record<string, RegistryEntry> = {
  aws:              { package: "@rot-balance/plugin-aws",              className: "AWSPlugin" },
  github:           { package: "@rot-balance/plugin-github",           className: "GitHubPlugin" },
  slack:            { package: "@rot-balance/plugin-slack",            className: "SlackPlugin" },
  kubernetes:       { package: "@rot-balance/plugin-kubernetes",       className: "KubernetesPlugin" },
  gcp:              { package: "@rot-balance/plugin-gcp",              className: "GCPPlugin" },
  azure:            { package: "@rot-balance/plugin-azure",            className: "AzurePlugin" },
  jira:             { package: "@rot-balance/plugin-jira",             className: "JiraPlugin" },
  linear:           { package: "@rot-balance/plugin-linear",           className: "LinearPlugin" },
  bitbucket:        { package: "@rot-balance/plugin-bitbucket",        className: "BitbucketPlugin" },
  gitlab:           { package: "@rot-balance/plugin-gitlab",           className: "GitLabPlugin" },
  "privacy-crawler": { package: "@rot-balance/plugin-privacy-crawler", className: "PrivacyCrawlerPlugin" },
};

export const AI_REGISTRY: Record<string, RegistryEntry> = {
  anthropic:  { package: "@rot-balance/ai-anthropic",  className: "AnthropicAdapter" },
  openai:     { package: "@rot-balance/ai-openai",     className: "OpenAIAdapter" },
  ollama:     { package: "@rot-balance/ai-ollama",     className: "OllamaAdapter" },
  google:     { package: "@rot-balance/ai-google",     className: "GoogleAdapter" },
  bedrock:    { package: "@rot-balance/ai-bedrock",    className: "BedrockAdapter" },
  azure:      { package: "@rot-balance/ai-azure",      className: "AzureOpenAIAdapter" },
  mistral:    { package: "@rot-balance/ai-mistral",    className: "MistralAdapter" },
  cohere:     { package: "@rot-balance/ai-cohere",     className: "CohereAdapter" },
  deepseek:   { package: "@rot-balance/ai-deepseek",   className: "DeepSeekAdapter" },
  groq:       { package: "@rot-balance/ai-groq",       className: "GroqAdapter" },
  xai:        { package: "@rot-balance/ai-xai",        className: "XAIAdapter" },
  openrouter: { package: "@rot-balance/ai-openrouter", className: "OpenRouterAdapter" },
  "cli-bridge": { package: "@rot-balance/ai-cli-bridge", className: "CLIBridgeAdapter" },
};

// ── Public API ────────────────────────────────────────────────────

export function getAvailablePlugins(): string[] {
  return Object.keys(PLUGIN_REGISTRY);
}

export function getAvailableAIEngines(): string[] {
  return Object.keys(AI_REGISTRY);
}

export async function loadPlugin(
  name: string,
  pluginConfig: PluginConfigBlock,
): Promise<Plugin> {
  const entry = PLUGIN_REGISTRY[name];
  if (!entry) {
    throw new Error(
      `Unknown plugin: "${name}". Available: ${getAvailablePlugins().join(", ")}`,
    );
  }

  try {
    const mod = await import(entry.package);
    const PluginClass = mod[entry.className] ?? mod.default;

    if (!PluginClass) {
      throw new Error(`Class "${entry.className}" not found in ${entry.package}`);
    }

    const plugin: Plugin = new PluginClass();
    const config = resolveCredentials(pluginConfig);
    await plugin.initialize(config);

    return plugin;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ERR_MODULE_NOT_FOUND") {
      throw new Error(
        `Plugin package not installed: ${entry.package}\nRun: pnpm add ${entry.package}`,
      );
    }
    throw err;
  }
}

export async function loadAIAdapter(engineName: string): Promise<AIEngineAdapter> {
  const entry = AI_REGISTRY[engineName];
  if (!entry) {
    throw new Error(
      `Unknown AI engine: "${engineName}". Available: ${getAvailableAIEngines().join(", ")}`,
    );
  }

  try {
    const mod = await import(entry.package);
    const AdapterClass = mod[entry.className] ?? mod.default;

    if (!AdapterClass) {
      throw new Error(`Class "${entry.className}" not found in ${entry.package}`);
    }

    return new AdapterClass();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ERR_MODULE_NOT_FOUND") {
      throw new Error(
        `AI adapter package not installed: ${entry.package}\nRun: pnpm add ${entry.package}`,
      );
    }
    throw err;
  }
}

export async function buildOrchestrator(
  config: RotBalanceConfig,
): Promise<{ orchestrator: Orchestrator; plugins: Map<string, Plugin> }> {
  const orchestrator = new Orchestrator(config.policy);
  const plugins = new Map<string, Plugin>();

  for (const [name, pluginConfig] of Object.entries(config.plugins)) {
    const plugin = await loadPlugin(name, pluginConfig);
    orchestrator.usePlugin(plugin);
    plugins.set(name, plugin);
  }

  const aiAdapter = await loadAIAdapter(config.ai.engine);
  orchestrator.useAI(aiAdapter);

  let fallback: AIConfigBlock | undefined = config.ai.fallback;
  while (fallback) {
    const fallbackAdapter = await loadAIAdapter(fallback.engine);
    orchestrator.useAI(fallbackAdapter);
    fallback = fallback.fallback;
  }

  return { orchestrator, plugins };
}
