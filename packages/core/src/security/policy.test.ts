import { describe, expect, it } from "vitest";
import type { Plugin } from "../types/plugin.js";
import type { WorkflowDefinition } from "../types/workflow.js";
import {
	DEFAULT_POLICY,
	PolicyViolationError,
	validateWorkflowAgainstPolicy,
} from "./policy.js";
import type { ExecutionPolicy } from "./policy.js";

function makePlugin(name: string, actions: string[]): Plugin {
	const actionDefs: Record<string, any> = {};
	for (const a of actions) {
		actionDefs[a] = {
			name: a,
			description: "",
			inputSchema: {},
			outputSchema: {},
			idempotent: false,
			reversible: true,
			dryRunSupported: false,
		};
	}
	return {
		name,
		version: "1.0.0",
		description: `Test plugin ${name}`,
		actions: actionDefs,
		initialize: async () => {},
		execute: async () => ({ success: true, data: {} }),
		rollback: async () => async () => {},
	};
}

function makeWorkflow(steps: any[]): WorkflowDefinition {
	return {
		id: "test",
		name: "test",
		description: "test",
		version: "1.0",
		ai: { engine: "anthropic", model: "test" },
		steps,
		onError: "rollback",
	};
}

const awsPlugin = makePlugin("aws", [
	"create-access-key",
	"deactivate-access-key",
	"delete-access-key",
]);
const githubPlugin = makePlugin("github", ["update-secret"]);
const plugins = new Map([
	["aws", awsPlugin],
	["github", githubPlugin],
]);

describe("Execution Policy", () => {
	it("rejects workflow exceeding max steps", () => {
		const policy: ExecutionPolicy = { ...DEFAULT_POLICY, maxSteps: 2 };
		const workflow = makeWorkflow([
			{
				sequence: 1,
				name: "s1",
				plugin: "aws",
				action: "create-access-key",
				parameters: {},
			},
			{
				sequence: 2,
				name: "s2",
				plugin: "github",
				action: "update-secret",
				parameters: {},
			},
			{
				sequence: 3,
				name: "s3",
				plugin: "aws",
				action: "deactivate-access-key",
				parameters: {},
			},
		]);

		expect(() =>
			validateWorkflowAgainstPolicy(workflow, policy, plugins),
		).toThrow(PolicyViolationError);
		expect(() =>
			validateWorkflowAgainstPolicy(workflow, policy, plugins),
		).toThrow("MAX_STEPS_EXCEEDED");
	});

	it("rejects plugin not in allowlist", () => {
		const policy: ExecutionPolicy = {
			...DEFAULT_POLICY,
			allowedPlugins: ["aws"],
		};
		const workflow = makeWorkflow([
			{
				sequence: 1,
				name: "s1",
				plugin: "github",
				action: "update-secret",
				parameters: {},
			},
		]);

		expect(() =>
			validateWorkflowAgainstPolicy(workflow, policy, plugins),
		).toThrow("PLUGIN_NOT_ALLOWED");
	});

	it("rejects action not declared by plugin", () => {
		const policy: ExecutionPolicy = { ...DEFAULT_POLICY };
		const workflow = makeWorkflow([
			{
				sequence: 1,
				name: "s1",
				plugin: "aws",
				action: "drop-database",
				parameters: {},
			},
		]);

		expect(() =>
			validateWorkflowAgainstPolicy(workflow, policy, plugins),
		).toThrow("UNDECLARED_ACTION");
	});

	it("rejects action not in per-plugin allowlist", () => {
		const policy: ExecutionPolicy = {
			...DEFAULT_POLICY,
			allowedActions: { aws: ["create-access-key"] },
		};
		const workflow = makeWorkflow([
			{
				sequence: 1,
				name: "s1",
				plugin: "aws",
				action: "delete-access-key",
				parameters: {},
			},
		]);

		expect(() =>
			validateWorkflowAgainstPolicy(workflow, policy, plugins),
		).toThrow("ACTION_NOT_ALLOWED");
	});

	it("rejects env var not in allowlist", () => {
		const policy: ExecutionPolicy = {
			...DEFAULT_POLICY,
			allowedEnvVars: ["NODE_ENV"],
		};
		const workflow = makeWorkflow([
			{
				sequence: 1,
				name: "s1",
				plugin: "aws",
				action: "create-access-key",
				parameters: {
					secret: { type: "env", variable: "AWS_SECRET_ACCESS_KEY" },
				},
			},
		]);

		expect(() =>
			validateWorkflowAgainstPolicy(workflow, policy, plugins),
		).toThrow("ENV_VAR_NOT_ALLOWED");
	});

	it("rejects AI-generated parameters when policy forbids it", () => {
		const policy: ExecutionPolicy = {
			...DEFAULT_POLICY,
			allowAIParameterGeneration: false,
		};
		const workflow = makeWorkflow([
			{
				sequence: 1,
				name: "s1",
				plugin: "aws",
				action: "create-access-key",
				parameters: { strategy: { type: "ai", prompt: "what should I do?" } },
			},
		]);

		expect(() =>
			validateWorkflowAgainstPolicy(workflow, policy, plugins),
		).toThrow("AI_PARAMETER_NOT_ALLOWED");
	});

	it("rejects __proto__ in parameter reference paths", () => {
		const policy: ExecutionPolicy = { ...DEFAULT_POLICY };
		const workflow = makeWorkflow([
			{
				sequence: 1,
				name: "s1",
				plugin: "aws",
				action: "create-access-key",
				parameters: {
					evil: { type: "reference", step: 0, path: "__proto__.polluted" },
				},
			},
		]);

		expect(() =>
			validateWorkflowAgainstPolicy(workflow, policy, plugins),
		).toThrow("PATH_TRAVERSAL_BLOCKED");
	});

	it("rejects constructor in parameter reference paths", () => {
		const policy: ExecutionPolicy = { ...DEFAULT_POLICY };
		const workflow = makeWorkflow([
			{
				sequence: 1,
				name: "s1",
				plugin: "aws",
				action: "create-access-key",
				parameters: {
					evil: {
						type: "reference",
						step: 0,
						path: "data.constructor.prototype",
					},
				},
			},
		]);

		expect(() =>
			validateWorkflowAgainstPolicy(workflow, policy, plugins),
		).toThrow("PATH_TRAVERSAL_BLOCKED");
	});

	it("rejects non-contiguous step sequences", () => {
		const policy: ExecutionPolicy = { ...DEFAULT_POLICY };
		const workflow = makeWorkflow([
			{
				sequence: 1,
				name: "s1",
				plugin: "aws",
				action: "create-access-key",
				parameters: {},
			},
			{
				sequence: 3,
				name: "s3",
				plugin: "aws",
				action: "deactivate-access-key",
				parameters: {},
			},
		]);

		expect(() =>
			validateWorkflowAgainstPolicy(workflow, policy, plugins),
		).toThrow("SEQUENCE_INTEGRITY");
	});

	it("rejects circular dependencies", () => {
		const policy: ExecutionPolicy = { ...DEFAULT_POLICY };
		const workflow = makeWorkflow([
			{
				sequence: 1,
				name: "s1",
				plugin: "aws",
				action: "create-access-key",
				parameters: {},
				dependsOn: [1],
			},
		]);

		expect(() =>
			validateWorkflowAgainstPolicy(workflow, policy, plugins),
		).toThrow("CIRCULAR_DEPENDENCY");
	});

	it("rejects forward dependencies", () => {
		const policy: ExecutionPolicy = { ...DEFAULT_POLICY };
		const workflow = makeWorkflow([
			{
				sequence: 1,
				name: "s1",
				plugin: "aws",
				action: "create-access-key",
				parameters: {},
				dependsOn: [2],
			},
			{
				sequence: 2,
				name: "s2",
				plugin: "github",
				action: "update-secret",
				parameters: {},
			},
		]);

		expect(() =>
			validateWorkflowAgainstPolicy(workflow, policy, plugins),
		).toThrow("FORWARD_DEPENDENCY");
	});

	it("passes valid workflow with strict policy", () => {
		const policy: ExecutionPolicy = {
			...DEFAULT_POLICY,
			maxSteps: 3,
			allowedPlugins: ["aws", "github"],
			allowedActions: {
				aws: ["create-access-key", "deactivate-access-key"],
				github: ["update-secret"],
			},
			allowedEnvVars: [],
		};
		const workflow = makeWorkflow([
			{
				sequence: 1,
				name: "s1",
				plugin: "aws",
				action: "create-access-key",
				parameters: {},
			},
			{
				sequence: 2,
				name: "s2",
				plugin: "github",
				action: "update-secret",
				parameters: {},
				dependsOn: [1],
			},
			{
				sequence: 3,
				name: "s3",
				plugin: "aws",
				action: "deactivate-access-key",
				parameters: {},
				dependsOn: [2],
			},
		]);

		expect(() =>
			validateWorkflowAgainstPolicy(workflow, policy, plugins),
		).not.toThrow();
	});
});
