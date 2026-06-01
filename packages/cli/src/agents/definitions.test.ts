import { AgentRuntime, type AIEngineAdapter, type Plugin } from "@rot-balance/core";
import { AWSPlugin } from "@rot-balance/plugin-aws";
import { AzurePlugin } from "@rot-balance/plugin-azure";
import { GCPPlugin } from "@rot-balance/plugin-gcp";
import { KubernetesPlugin } from "@rot-balance/plugin-kubernetes";
import { PrivacyCrawlerPlugin } from "@rot-balance/plugin-privacy-crawler";
import { SlackPlugin } from "@rot-balance/plugin-slack";
import { describe, expect, it } from "vitest";
import { loadAgentDefinitions } from "./loader.js";
import { DEFAULT_WORKFLOW_TEMPLATES } from "./templates.js";

// ── Real plugin instances (actions are populated at construction) ───
// Used to cross-check that every allowedActions key names a real action.
const PLUGIN_INSTANCES: Record<string, Plugin> = {
	aws: new AWSPlugin(),
	gcp: new GCPPlugin(),
	azure: new AzurePlugin(),
	kubernetes: new KubernetesPlugin(),
	slack: new SlackPlugin(),
	"privacy-crawler": new PrivacyCrawlerPlugin(),
};

const GENERIC_AGENTS = ["pm", "architect", "security", "devops", "qa"];
const PERSONAS = [
	"rot-master",
	"key-guardian",
	"crypto-auditor",
	"cloud-sentinel",
	"infra-mapper",
	"gdpr-inspector",
	"dpo-advisor",
];

describe("agent definitions — preservation", () => {
	it("keeps all five generic agents", () => {
		const agents = loadAgentDefinitions();
		for (const id of GENERIC_AGENTS) {
			expect(agents[id], `generic agent '${id}' must still exist`).toBeDefined();
			expect(agents[id].id).toBe(id);
		}
	});

	it("adds the seven specialist personas", () => {
		const agents = loadAgentDefinitions();
		for (const id of PERSONAS) {
			expect(agents[id], `persona '${id}' must be loadable`).toBeDefined();
			expect(agents[id].systemPrompt.length).toBeGreaterThan(200);
		}
	});

	it("keeps the original workflow templates", () => {
		for (const id of ["standard", "party", "security-audit"]) {
			expect(DEFAULT_WORKFLOW_TEMPLATES[id], `template '${id}' must still exist`).toBeDefined();
		}
	});

	it("adds the specialist workflow templates", () => {
		for (const id of ["rotate-keys", "security-audit-deep", "gdpr-full-audit", "cloud-security-audit", "infra-scan"]) {
			expect(DEFAULT_WORKFLOW_TEMPLATES[id], `template '${id}' must exist`).toBeDefined();
		}
	});

	it("every template phase references a defined agent", () => {
		const agents = loadAgentDefinitions();
		for (const template of Object.values(DEFAULT_WORKFLOW_TEMPLATES)) {
			for (const phase of template.phases) {
				for (const agentId of phase.agents) {
					expect(
						agents[agentId],
						`phase '${phase.id}' of '${template.id}' references unknown agent '${agentId}'`,
					).toBeDefined();
				}
			}
		}
	});
});

describe("agent definitions — plugin wiring", () => {
	it("every allowedActions key names a real plugin action", () => {
		const agents = loadAgentDefinitions();
		for (const agent of Object.values(agents)) {
			if (!agent.allowedActions) continue;
			for (const [pluginName, actions] of Object.entries(agent.allowedActions)) {
				const plugin = PLUGIN_INSTANCES[pluginName];
				expect(plugin, `agent '${agent.id}' references unknown plugin '${pluginName}'`).toBeDefined();
				const realActions = Object.keys(plugin.actions);
				for (const action of actions) {
					expect(
						realActions,
						`agent '${agent.id}': '${pluginName}.${action}' is not a real action of plugin '${pluginName}'`,
					).toContain(action);
				}
			}
		}
	});

	it("allowedActions plugins are a subset of allowedPlugins", () => {
		const agents = loadAgentDefinitions();
		for (const agent of Object.values(agents)) {
			if (!agent.allowedActions || !agent.allowedPlugins) continue;
			for (const pluginName of Object.keys(agent.allowedActions)) {
				expect(
					agent.allowedPlugins,
					`agent '${agent.id}': allowedActions has '${pluginName}' not in allowedPlugins`,
				).toContain(pluginName);
			}
		}
	});
});

describe("AgentRuntime — tool exposure respects permissions", () => {
	// A stub adapter is enough — these tests only exercise buildToolsForAgent.
	const stubAdapter = {
		name: "stub",
		models: ["stub"],
		generate: async () => ({ content: "", usage: {}, model: "stub", latencyMs: 0, cached: false }),
		stream: async function* () {},
		healthCheck: async () => ({ healthy: true }),
	} as unknown as AIEngineAdapter;

	function runtimeWith(plugins: string[]): AgentRuntime {
		const map = new Map<string, Plugin>();
		for (const p of plugins) map.set(p, PLUGIN_INSTANCES[p]);
		return new AgentRuntime(map, stubAdapter, { engine: "stub", model: "stub" });
	}

	it("key-guardian only sees its whitelisted aws actions", () => {
		const agents = loadAgentDefinitions();
		const runtime = runtimeWith(["aws", "gcp", "azure", "kubernetes", "slack"]);
		const tools = runtime.buildToolsForAgent(agents["key-guardian"]);
		const names = tools.map((t) => t.name);

		// allowed
		expect(names).toContain("aws.create-access-key");
		// not whitelisted for key-guardian
		expect(names).not.toContain("aws.security-posture-scan");
		// plugin entirely outside allowedPlugins
		expect(names.some((n) => n.startsWith("slack."))).toBe(false);
	});

	it("crypto-auditor is read-only — no mutating aws actions exposed", () => {
		const agents = loadAgentDefinitions();
		const runtime = runtimeWith(["aws", "gcp", "azure", "kubernetes"]);
		const names = runtime.buildToolsForAgent(agents["crypto-auditor"]).map((t) => t.name);

		expect(names).toContain("aws.check-kms-rotation");
		expect(names).not.toContain("aws.create-access-key");
		expect(names).not.toContain("aws.delete-access-key");
	});

	it("dpo-advisor (no allowedPlugins) is exposed no tools", () => {
		const agents = loadAgentDefinitions();
		const runtime = runtimeWith(["aws", "privacy-crawler"]);
		const tools = runtime.buildToolsForAgent(agents["dpo-advisor"]);
		expect(tools).toHaveLength(0);
	});

	it("gdpr-inspector only sees privacy-crawler actions", () => {
		const agents = loadAgentDefinitions();
		const runtime = runtimeWith(["aws", "privacy-crawler"]);
		const names = runtime.buildToolsForAgent(agents["gdpr-inspector"]).map((t) => t.name);
		expect(names).toContain("privacy-crawler.crawl-privacy-notice");
		expect(names.every((n) => n.startsWith("privacy-crawler."))).toBe(true);
	});
});
