import { describe, expect, it } from "vitest";
import { AIOutputGuardError, validateAIOutput } from "./ai-output-guard.js";
import { DEFAULT_POLICY } from "./policy.js";
import type { ExecutionPolicy } from "./policy.js";

const strictPolicy: ExecutionPolicy = {
	...DEFAULT_POLICY,
	maxSteps: 4,
	allowedPlugins: ["aws", "github"],
	allowedActions: {
		aws: ["create-access-key", "deactivate-access-key", "delete-access-key"],
		github: ["update-secret"],
	},
};

describe("AI Output Guard", () => {
	it("accepts valid structured plan", () => {
		const raw = {
			reasoning: "I will create a key and update a secret",
			steps: [
				{
					sequence: 1,
					plugin: "aws",
					action: "create-access-key",
					parameters: { user: "deploy" },
				},
				{
					sequence: 2,
					plugin: "github",
					action: "update-secret",
					parameters: { repo: "app" },
				},
			],
		};

		const plan = validateAIOutput(raw, strictPolicy);
		expect(plan.steps).toHaveLength(2);
		expect(plan.reasoning).toBeDefined();
	});

	it("rejects non-object AI output", () => {
		expect(() =>
			validateAIOutput("just a string response", strictPolicy),
		).toThrow(AIOutputGuardError);
	});

	it("rejects null AI output", () => {
		expect(() => validateAIOutput(null, strictPolicy)).toThrow(
			AIOutputGuardError,
		);
	});

	it("rejects non-object AI output", () => {
		expect(() =>
			validateAIOutput(
				{ reasoning: "thought", plan: "do stuff" },
				strictPolicy,
			),
		).toThrow("missing 'steps' array");
	});

	it("rejects AI plan exceeding max steps", () => {
		const raw = {
			reasoning: "too many steps",
			steps: [
				{
					sequence: 1,
					plugin: "aws",
					action: "create-access-key",
					parameters: {},
				},
				{
					sequence: 2,
					plugin: "github",
					action: "update-secret",
					parameters: {},
				},
				{
					sequence: 3,
					plugin: "aws",
					action: "deactivate-access-key",
					parameters: {},
				},
				{
					sequence: 4,
					plugin: "aws",
					action: "delete-access-key",
					parameters: {},
				},
				{
					sequence: 5,
					plugin: "aws",
					action: "create-access-key",
					parameters: {},
				}, // extra!
			],
		};

		expect(() => validateAIOutput(raw, strictPolicy)).toThrow(
			"policy allows maximum 4",
		);
	});

	it("rejects AI plan with empty steps", () => {
		expect(() =>
			validateAIOutput({ reasoning: "none", steps: [] }, strictPolicy),
		).toThrow("0 steps");
	});

	it("rejects step with missing sequence", () => {
		const raw = {
			reasoning: "missing seq",
			steps: [{ plugin: "aws", action: "create-access-key", parameters: {} }],
		};
		expect(() => validateAIOutput(raw, strictPolicy)).toThrow(
			"missing or invalid 'sequence'",
		);
	});

	it("rejects step referencing disallowed plugin", () => {
		const raw = {
			reasoning: "disallowed plugin",
			steps: [
				{
					sequence: 1,
					plugin: "slack",
					action: "send-message",
					parameters: {},
				},
			],
		};
		expect(() => validateAIOutput(raw, strictPolicy)).toThrow(
			"not in allowed list",
		);
	});

	it("rejects step with disallowed action", () => {
		const raw = {
			reasoning: "disallowed action",
			steps: [
				{ sequence: 1, plugin: "aws", action: "drop-all-keys", parameters: {} },
			],
		};
		expect(() => validateAIOutput(raw, strictPolicy)).toThrow(
			"not in allowed list",
		);
	});

	it("rejects step with __proto__ in parameters", () => {
		const raw = {
			reasoning: "dangerous",
			steps: [
				{
					sequence: 1,
					plugin: "aws",
					action: "create-access-key",
					parameters: { path: "__proto__" },
				},
			],
		};
		expect(() => validateAIOutput(raw, strictPolicy)).toThrow(
			"dangerous pattern",
		);
	});

	it("rejects step with path traversal in parameters", () => {
		const raw = {
			reasoning: "dangerous",
			steps: [
				{
					sequence: 1,
					plugin: "aws",
					action: "create-access-key",
					parameters: { file: "../../etc/passwd" },
				},
			],
		};
		expect(() => validateAIOutput(raw, strictPolicy)).toThrow(
			"dangerous pattern",
		);
	});

	it("rejects step with eval in parameters", () => {
		const raw = {
			reasoning: "dangerous",
			steps: [
				{
					sequence: 1,
					plugin: "aws",
					action: "create-access-key",
					parameters: { cmd: "eval(malicious())" },
				},
			],
		};
		expect(() => validateAIOutput(raw, strictPolicy)).toThrow(
			"dangerous pattern",
		);
	});

	it("rejects step with template literal injection", () => {
		const raw = {
			reasoning: "dangerous",
			steps: [
				{
					sequence: 1,
					plugin: "aws",
					action: "create-access-key",
					parameters: { x: "${process.env.SECRET}" },
				},
			],
		};
		expect(() => validateAIOutput(raw, strictPolicy)).toThrow(
			"dangerous pattern",
		);
	});

	it("rejects step with require() injection", () => {
		const raw = {
			reasoning: "dangerous",
			steps: [
				{
					sequence: 1,
					plugin: "aws",
					action: "create-access-key",
					parameters: { x: "require('child_process')" },
				},
			],
		};
		expect(() => validateAIOutput(raw, strictPolicy)).toThrow(
			"dangerous pattern",
		);
	});

	it("rejects step with command injection in nested params", () => {
		const raw = {
			reasoning: "dangerous",
			steps: [
				{
					sequence: 1,
					plugin: "aws",
					action: "create-access-key",
					parameters: { nested: { deep: "; rm -rf /" } },
				},
			],
		};
		expect(() => validateAIOutput(raw, strictPolicy)).toThrow(
			"dangerous pattern",
		);
	});

	it("rejects broken step sequence", () => {
		const raw = {
			reasoning: "broken seq",
			steps: [
				{
					sequence: 1,
					plugin: "aws",
					action: "create-access-key",
					parameters: {},
				},
				{
					sequence: 3,
					plugin: "github",
					action: "update-secret",
					parameters: {},
				},
			],
		};
		expect(() => validateAIOutput(raw, strictPolicy)).toThrow(
			"sequence integrity",
		);
	});
});
