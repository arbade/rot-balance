import { AgentRuntime } from "./agent-runtime.js";
import type {
  AgentDefinition,
  AgentSessionState,
  AgentWorkflowTemplate,
  WorkflowPhase,
  WorkflowRunnerOptions,
} from "./types/workflow.js";

export class PhaseGateRejectedError extends Error {
  constructor(
    public readonly phaseId: string,
    public readonly phaseName: string,
  ) {
    super(`Phase gate rejected for '${phaseName}' (${phaseId}). Workflow halted.`);
    this.name = "PhaseGateRejectedError";
  }
}

export class WorkflowRunner {
  constructor(private runtime: AgentRuntime) {}

  async run(
    template: AgentWorkflowTemplate,
    goal: string,
    options?: WorkflowRunnerOptions,
  ): Promise<AgentSessionState> {
    const session = this.runtime.createSession(template.id);

    for (const phase of template.phases) {
      session.currentPhase = phase.id;
      options?.onPhaseStart?.(phase);

      const summary = await this.runPhase(phase, template.agents, session, goal, options);
      session.phaseResults[phase.id] = summary;

      options?.onPhaseComplete?.(phase, summary);

      if (phase.gate) {
        const approved = await this.checkGate(phase, summary, options);
        if (!approved) {
          throw new PhaseGateRejectedError(phase.id, phase.name);
        }
      }
    }

    session.completedAt = new Date().toISOString();
    return session;
  }

  private async runPhase(
    phase: WorkflowPhase,
    agents: Record<string, AgentDefinition>,
    session: AgentSessionState,
    goal: string,
    options?: WorkflowRunnerOptions,
  ): Promise<string> {
    const previousContext = this.buildPhaseContext(session);

    const phaseGoal = previousContext
      ? `${goal}\n\n--- Previous Phase Results ---\n${previousContext}`
      : goal;

    if (phase.agents.length === 1) {
      const agent = agents[phase.agents[0]];
      if (!agent) {
        throw new Error(`Agent '${phase.agents[0]}' not found in workflow template`);
      }

      const turns = await this.runtime.runAgent(agent, session, phaseGoal, options);
      const lastTurn = turns[turns.length - 1];
      return lastTurn?.content ?? "";
    }

    const agentOutputs: Array<{ agentId: string; output: string }> = [];

    for (const agentId of phase.agents) {
      const agent = agents[agentId];
      if (!agent) {
        throw new Error(`Agent '${agentId}' not found in workflow template`);
      }

      const agentGoal = agentOutputs.length > 0
        ? `${phaseGoal}\n\n--- Other Agents' Input ---\n${agentOutputs.map((a) => `[${a.agentId}]: ${a.output}`).join("\n\n")}`
        : phaseGoal;

      const turns = await this.runtime.runAgent(agent, session, agentGoal, options);
      const lastTurn = turns[turns.length - 1];
      agentOutputs.push({
        agentId: agent.id,
        output: lastTurn?.content ?? "",
      });
    }

    return agentOutputs
      .map((a) => `[${a.agentId}]: ${a.output}`)
      .join("\n\n");
  }

  private async checkGate(
    phase: WorkflowPhase,
    summary: string,
    options?: WorkflowRunnerOptions,
  ): Promise<boolean> {
    const gate = phase.gate!;

    if (gate.type === "auto") {
      return true;
    }

    if (gate.type === "approval") {
      if (!options?.onGateApproval) {
        return true;
      }
      return options.onGateApproval(phase, summary);
    }

    if (gate.type === "condition") {
      if (!gate.condition) return true;
      return summary.toLowerCase().includes(gate.condition.toLowerCase());
    }

    return true;
  }

  private buildPhaseContext(session: AgentSessionState): string {
    const entries = Object.entries(session.phaseResults);
    if (entries.length === 0) return "";

    return entries
      .map(([phaseId, result]) => `## ${phaseId}\n${result}`)
      .join("\n\n");
  }
}
