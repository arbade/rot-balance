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
};
