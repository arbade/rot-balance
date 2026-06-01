import type { AgentWorkflowTemplate } from "@rot-balance/core";
import { DEFAULT_AGENTS } from "./definitions.js";

export const DEFAULT_WORKFLOW_TEMPLATES: Record<string, AgentWorkflowTemplate> = {
	standard: {
		id: "standard",
		name: "Standard Workflow",
		description: "4-phase lifecycle: Analysis → Planning → Review → Execution",
		version: "1",
		phases: [
			{
				id: "analysis",
				name: "Analysis",
				description: "Understand the problem and define requirements",
				agents: ["pm"],
				gate: { type: "auto" },
			},
			{
				id: "planning",
				name: "Planning",
				description: "Design the technical strategy with security review",
				agents: ["architect", "security"],
				gate: { type: "approval", approver: "user" },
			},
			{
				id: "review",
				name: "Review",
				description: "Validate the plan before execution",
				agents: ["qa"],
				gate: { type: "approval", approver: "user" },
			},
			{
				id: "execution",
				name: "Execution",
				description: "Execute the approved plan with operational safety",
				agents: ["devops"],
				gate: { type: "auto" },
			},
		],
		agents: DEFAULT_AGENTS,
		ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
		onError: "rollback",
	},

	party: {
		id: "party",
		name: "Party Mode",
		description: "All agents collaborate simultaneously, then synthesize into action",
		version: "1",
		phases: [
			{
				id: "consultation",
				name: "Multi-Agent Consultation",
				description: "All agents provide their perspective on the goal",
				agents: ["pm", "architect", "security", "devops", "qa"],
				gate: { type: "approval", approver: "user" },
			},
			{
				id: "synthesis",
				name: "Synthesis",
				description: "Architect synthesizes all perspectives into an execution plan",
				agents: ["architect"],
				gate: { type: "approval", approver: "user" },
			},
		],
		agents: DEFAULT_AGENTS,
		ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
		onError: "rollback",
	},

	"security-audit": {
		id: "security-audit",
		name: "Security Audit",
		description: "Security-focused workflow for credential rotation and compliance",
		version: "1",
		phases: [
			{
				id: "discovery",
				name: "Discovery",
				description: "Discover and inventory all credentials and security state",
				agents: ["security"],
				gate: { type: "auto" },
			},
			{
				id: "risk-assessment",
				name: "Risk Assessment",
				description: "Assess risks and design remediation strategy",
				agents: ["security", "architect"],
				gate: { type: "approval", approver: "user" },
			},
			{
				id: "remediation",
				name: "Remediation",
				description: "Execute the remediation plan",
				agents: ["devops"],
				gate: { type: "approval", approver: "user" },
			},
		],
		agents: DEFAULT_AGENTS,
		ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
		onError: "rollback",
	},

	// ── Specialist workflows wiring the security & compliance personas ──
	// These drive the rich agents (key-guardian, crypto-auditor, cloud-sentinel,
	// infra-mapper, gdpr-inspector, dpo-advisor) so `rot-balance --workflow X`
	// runs the real personas. The generic templates above are unchanged.

	"rotate-keys": {
		id: "rotate-keys",
		name: "Key Rotation",
		description: "Discover stale credentials and rotate them with zero downtime",
		version: "1",
		phases: [
			{
				id: "discovery",
				name: "Discovery",
				description: "Scan providers and classify credentials by age, usage, and privilege",
				agents: ["key-guardian"],
				gate: { type: "auto" },
			},
			{
				id: "planning",
				name: "Rotation Plan & Risk",
				description: "Design a zero-downtime rotation plan with an overlap window and rollback path",
				agents: ["key-guardian"],
				gate: { type: "approval", approver: "user" },
			},
			{
				id: "execution",
				name: "Execution",
				description: "Create, propagate, verify, then deactivate old credentials step by step",
				agents: ["key-guardian"],
				gate: { type: "approval", approver: "user" },
			},
			{
				id: "verification",
				name: "Verification",
				description: "Verify health after rotation and confirm no stale credentials remain",
				agents: ["qa"],
				gate: { type: "auto" },
			},
		],
		agents: DEFAULT_AGENTS,
		ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
		onError: "rollback",
	},

	"security-audit-deep": {
		id: "security-audit-deep",
		name: "Deep Security Audit",
		description: "Encryption, key management, secret storage, access control, and audit logging review",
		version: "1",
		phases: [
			{
				id: "discovery",
				name: "Discovery",
				description: "Inventory encryption-relevant resources via read-only checks",
				agents: ["crypto-auditor"],
				gate: { type: "auto" },
			},
			{
				id: "assessment",
				name: "Assessment",
				description: "Score each domain against security baselines (CIS/NIST)",
				agents: ["crypto-auditor", "security"],
				gate: { type: "auto" },
			},
			{
				id: "reporting",
				name: "Reporting",
				description: "Produce a scored report with prioritized remediation",
				agents: ["qa"],
				gate: { type: "auto" },
			},
		],
		agents: DEFAULT_AGENTS,
		ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
		onError: "pause",
	},

	"gdpr-full-audit": {
		id: "gdpr-full-audit",
		name: "GDPR Full Audit",
		description: "13-domain, 116-check GDPR audit with scoring and a DPO remediation review",
		version: "1",
		phases: [
			{
				id: "assessment",
				name: "Assessment & Scoring",
				description: "Walk through 13 domains / 116 checks and compute the weighted score",
				agents: ["gdpr-inspector"],
				gate: { type: "auto" },
			},
			{
				id: "dpo-review",
				name: "DPO Review",
				description: "Add regulatory context, enforcement risk, and a phased remediation roadmap",
				agents: ["dpo-advisor"],
				gate: { type: "approval", approver: "user" },
			},
			{
				id: "reporting",
				name: "Reporting",
				description: "Assemble the final scored compliance report",
				agents: ["gdpr-inspector"],
				gate: { type: "auto" },
			},
		],
		agents: DEFAULT_AGENTS,
		ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
		onError: "pause",
	},

	"cloud-security-audit": {
		id: "cloud-security-audit",
		name: "Cloud Security Audit",
		description: "Multi-account CloudTrail/Activity Log threat detection with cross-account correlation",
		version: "1",
		phases: [
			{
				id: "account-discovery",
				name: "Account Discovery",
				description: "Enumerate and select accounts; verify identity before scanning",
				agents: ["cloud-sentinel"],
				gate: { type: "approval", approver: "user" },
			},
			{
				id: "threat-detection",
				name: "Threat Detection",
				description: "Analyze audit logs across the 8 detection categories (MITRE ATT&CK mapped)",
				agents: ["cloud-sentinel"],
				gate: { type: "auto" },
			},
			{
				id: "correlation",
				name: "Correlation & Notification",
				description: "Cross-account correlation and optional Slack notification of findings",
				agents: ["cloud-sentinel"],
				gate: { type: "approval", approver: "user" },
			},
		],
		agents: DEFAULT_AGENTS,
		ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
		onError: "pause",
	},

	"infra-scan": {
		id: "infra-scan",
		name: "Infrastructure Scan",
		description: "Scan cloud resources, map relationships, and generate draw.io + Mermaid diagrams",
		version: "1",
		phases: [
			{
				id: "scope",
				name: "Scope",
				description: "Select providers and regions; verify credentials",
				agents: ["infra-mapper"],
				gate: { type: "approval", approver: "user" },
			},
			{
				id: "discovery",
				name: "Discovery & Mapping",
				description: "Inventory resources and map their verified relationships",
				agents: ["infra-mapper"],
				gate: { type: "auto" },
			},
			{
				id: "diagram-generation",
				name: "Diagram Generation",
				description: "Emit draw.io XML (official icons) and a Mermaid fallback",
				agents: ["infra-mapper"],
				gate: { type: "auto" },
			},
		],
		agents: DEFAULT_AGENTS,
		ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
		onError: "pause",
	},
};
