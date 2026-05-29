import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Checkpointer } from "@rot-balance/core";

const CONFIG_FILENAME = "rot-balance.config.yaml";
const STATE_DIR = ".rot-balance";
const STATE_FILE = "state.json";

export function registerResources(server: McpServer): void {
	// ── Configuration file ────────────────────────────────────────────
	server.resource(
		"config",
		"rot-balance://config",
		{
			description: "rot-balance configuration file (rot-balance.config.yaml)",
			mimeType: "text/yaml",
		},
		async (uri) => {
			const configPath = join(process.cwd(), CONFIG_FILENAME);

			if (!existsSync(configPath)) {
				return {
					contents: [
						{
							uri: uri.href,
							mimeType: "text/plain",
							text: "No rot-balance.config.yaml found in current directory.\nRun `rot-balance init` to create one.",
						},
					],
				};
			}

			const content = readFileSync(configPath, "utf-8");
			return {
				contents: [
					{
						uri: uri.href,
						mimeType: "text/yaml",
						text: content,
					},
				],
			};
		},
	);

	// ── Execution state ───────────────────────────────────────────────
	server.resource(
		"execution-state",
		"rot-balance://state",
		{
			description: "Current workflow execution state (.rot-balance/state.json)",
			mimeType: "application/json",
		},
		async (uri) => {
			const checkpointer = new Checkpointer();
			const state = checkpointer.load();

			if (!state) {
				return {
					contents: [
						{
							uri: uri.href,
							mimeType: "application/json",
							text: JSON.stringify({
								status: "none",
								message: "No active or previous execution found",
							}),
						},
					],
				};
			}

			return {
				contents: [
					{
						uri: uri.href,
						mimeType: "application/json",
						text: JSON.stringify(state, null, 2),
					},
				],
			};
		},
	);

	// ── Available plugins ─────────────────────────────────────────────
	server.resource(
		"plugins",
		"rot-balance://plugins",
		{
			description: "List of available rot-balance plugins and their actions",
			mimeType: "application/json",
		},
		async (uri) => {
			const plugins = {
				aws: {
					description: "AWS IAM, Secrets Manager, KMS operations",
					actions: [
						"rotateAccessKey",
						"createAccessKey",
						"deleteAccessKey",
						"getSecret",
						"putSecret",
						"rotateSecret",
						"createKMSKey",
						"scheduleKeyDeletion",
						"enableKeyRotation",
						"listUsers",
						"listAccessKeys",
						"listSecrets",
					],
				},
				github: {
					description: "GitHub repository secrets and environment management",
					actions: [
						"createOrUpdateSecret",
						"deleteSecret",
						"listSecrets",
						"createEnvironment",
						"getEnvironment",
						"triggerWorkflow",
						"createDeployKey",
						"deleteDeployKey",
						"rotateDeployKey",
					],
				},
				slack: {
					description: "Slack notifications and channel management",
					actions: [
						"sendMessage",
						"updateMessage",
						"addReaction",
						"createChannel",
						"archiveChannel",
						"inviteToChannel",
						"postFile",
						"sendApprovalRequest",
					],
				},
				kubernetes: {
					description: "Kubernetes secret and config management",
					actions: [
						"createSecret",
						"updateSecret",
						"deleteSecret",
						"getSecret",
						"rolloutRestart",
						"getDeployment",
						"scaleDeployment",
						"applyManifest",
					],
				},
				gcp: {
					description: "Google Cloud IAM and Secret Manager",
					actions: [
						"createServiceAccountKey",
						"deleteServiceAccountKey",
						"listServiceAccountKeys",
						"createSecret",
						"addSecretVersion",
						"accessSecretVersion",
						"deleteSecret",
						"enableAPI",
						"setIAMPolicy",
					],
				},
				azure: {
					description: "Azure Key Vault and Active Directory",
					actions: [
						"setSecret",
						"getSecret",
						"deleteSecret",
						"listSecrets",
						"createKey",
						"rotateKey",
						"createServicePrincipal",
						"resetCredentials",
						"createCertificate",
					],
				},
				jira: {
					description: "Jira issue and project management",
					actions: [
						"createIssue",
						"updateIssue",
						"transitionIssue",
						"addComment",
						"assignIssue",
						"getIssue",
						"searchIssues",
						"createSprint",
						"moveToSprint",
					],
				},
				linear: {
					description: "Linear issue tracking",
					actions: [
						"createIssue",
						"updateIssue",
						"createComment",
						"listIssues",
						"createProject",
						"updateProject",
						"createCycle",
						"assignIssue",
					],
				},
			};

			return {
				contents: [
					{
						uri: uri.href,
						mimeType: "application/json",
						text: JSON.stringify(plugins, null, 2),
					},
				],
			};
		},
	);

	// ── Workflow templates ────────────────────────────────────────────
	server.resource(
		"templates",
		"rot-balance://templates",
		{
			description: "Available workflow templates",
			mimeType: "application/json",
		},
		async (uri) => {
			const templates: Record<
				string,
				{ description: string; available: boolean }
			> = {};

			const templateDir = join(
				process.cwd(),
				"node_modules",
				"@rot-balance",
				"cli",
				"dist",
				"templates",
			);
			const builtinTemplates = ["key-rotation", "secret-sync"];

			for (const name of builtinTemplates) {
				const templatePath = join(templateDir, `${name}.yaml`);
				templates[name] = {
					description:
						name === "key-rotation"
							? "Rotate AWS IAM access keys with zero-downtime"
							: "Sync secrets across multiple cloud providers",
					available: existsSync(templatePath),
				};
			}

			const localDir = join(process.cwd(), "workflows");
			if (existsSync(localDir)) {
				try {
					const { readdirSync } = await import("node:fs");
					const files = readdirSync(localDir).filter(
						(f: string) => f.endsWith(".yaml") || f.endsWith(".yml"),
					);
					for (const file of files) {
						const name = file.replace(/\.ya?ml$/, "");
						templates[name] = {
							description: `Local workflow: ${name}`,
							available: true,
						};
					}
				} catch {
					// Ignore read errors
				}
			}

			return {
				contents: [
					{
						uri: uri.href,
						mimeType: "application/json",
						text: JSON.stringify(templates, null, 2),
					},
				],
			};
		},
	);
}
