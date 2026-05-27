import type { AIEngineAdapter, GenerateParams, Message, ToolDefinition } from "./types/ai-engine.js";
import type { Plugin, ActionResult } from "./types/plugin.js";
import type {
  AgentDefinition,
  AgentHandoff,
  AgentTurn,
  AgentToolCall,
  AgentSessionState,
  AgentTurnOptions,
  AgentRunOptions,
  AIConfig,
} from "./types/workflow.js";
import { assertNoSecrets } from "./security/sanitizer.js";
import { scrubSecrets } from "./security/secret-box.js";

const DEFAULT_MAX_TURNS = 10;
const DEFAULT_MAX_TOOL_CALLS = 20;

export class AgentPermissionError extends Error {
  constructor(
    public readonly agentId: string,
    public readonly plugin: string,
    public readonly action?: string,
  ) {
    const msg = action
      ? `Agent '${agentId}' is not allowed to call '${plugin}.${action}'`
      : `Agent '${agentId}' is not allowed to use plugin '${plugin}'`;
    super(msg);
    this.name = "AgentPermissionError";
  }
}

export class AgentToolCallError extends Error {
  constructor(
    public readonly plugin: string,
    public readonly action: string,
    cause: unknown,
  ) {
    const msg = cause instanceof Error ? cause.message : String(cause);
    super(`Tool call '${plugin}.${action}' failed: ${msg}`);
    this.name = "AgentToolCallError";
  }
}

export class AgentMaxTurnsError extends Error {
  constructor(agentId: string, maxTurns: number) {
    super(`Agent '${agentId}' reached maximum turns (${maxTurns})`);
    this.name = "AgentMaxTurnsError";
  }
}

export class AgentRuntime {
  constructor(
    private plugins: Map<string, Plugin>,
    private aiAdapter: AIEngineAdapter,
    private aiConfig: AIConfig,
  ) {}

  async runTurn(
    agent: AgentDefinition,
    session: AgentSessionState,
    userMessage: string,
    options?: AgentTurnOptions,
  ): Promise<AgentTurn> {
    session.turns.push({
      agentId: "user",
      role: "user",
      content: userMessage,
      timestamp: new Date().toISOString(),
    });

    const tools = this.buildToolsForAgent(agent);
    const messages = this.buildMessages(agent, session);
    const maxToolCalls = options?.maxToolCalls ?? DEFAULT_MAX_TOOL_CALLS;
    let toolCallCount = 0;

    while (true) {
      const params: GenerateParams = {
        model: this.aiConfig.model,
        systemPrompt: agent.systemPrompt,
        messages,
        tools: tools.length > 0 ? tools : undefined,
        temperature: agent.temperature ?? this.aiConfig.temperature,
        maxTokens: agent.maxTokens,
      };

      const result = await this.aiAdapter.generate(params);

      if (result.toolCalls && result.toolCalls.length > 0 && result.stopReason === "tool_use") {
        const allToolCallResults: AgentToolCall[] = [];

        for (const tc of result.toolCalls) {
          if (toolCallCount >= maxToolCalls) break;
          toolCallCount++;

          const [pluginName, actionName] = this.parseToolName(tc.name);
          const toolCall: AgentToolCall = {
            plugin: pluginName,
            action: actionName,
            parameters: tc.input,
          };

          options?.onToolCall?.(toolCall);

          try {
            const actionResult = await this.executeToolCall(agent, pluginName, actionName, tc.input);
            toolCall.result = actionResult;
          } catch (err) {
            toolCall.result = {
              success: false,
              data: { error: err instanceof Error ? err.message : String(err) },
            };
          }

          options?.onToolResult?.(toolCall);
          allToolCallResults.push(toolCall);
        }

        const textContent = typeof result.content === "string" ? result.content : "";
        if (textContent) {
          messages.push({ role: "assistant", content: textContent });
        }

        const toolResultText = allToolCallResults.map((tc) => {
          const status = tc.result?.success ? "SUCCESS" : "FAILED";
          const data = tc.result ? JSON.stringify(scrubSecrets(tc.result.data)) : "no result";
          return `[${tc.plugin}.${tc.action}] ${status}: ${data}`;
        }).join("\n");

        messages.push({
          role: "user",
          content: `Tool results:\n${toolResultText}`,
        });

        const turn: AgentTurn = {
          agentId: agent.id,
          role: "agent",
          content: textContent,
          toolCalls: allToolCallResults,
          timestamp: new Date().toISOString(),
        };
        session.turns.push(turn);

        if (toolCallCount >= maxToolCalls) {
          return turn;
        }

        continue;
      }

      const content = typeof result.content === "string" ? result.content : JSON.stringify(result.content);
      const turn: AgentTurn = {
        agentId: agent.id,
        role: "agent",
        content,
        timestamp: new Date().toISOString(),
      };
      session.turns.push(turn);
      return turn;
    }
  }

  async runAgent(
    agent: AgentDefinition,
    session: AgentSessionState,
    goal: string,
    options?: AgentRunOptions,
  ): Promise<AgentTurn[]> {
    const maxTurns = options?.maxTurns ?? DEFAULT_MAX_TURNS;
    const turns: AgentTurn[] = [];

    session.activeAgent = agent.id;

    const turn = await this.runTurn(agent, session, goal, options);
    turns.push(turn);
    options?.onTurn?.(turn);

    let turnCount = 1;
    while (turn.toolCalls && turn.toolCalls.length > 0 && turnCount < maxTurns) {
      const continueTurn = await this.runTurn(
        agent,
        session,
        "Continue with the results above. If you have completed the task, provide your final summary.",
        options,
      );
      turns.push(continueTurn);
      options?.onTurn?.(continueTurn);
      turnCount++;

      if (!continueTurn.toolCalls || continueTurn.toolCalls.length === 0) {
        break;
      }
    }

    if (turnCount >= maxTurns) {
      throw new AgentMaxTurnsError(agent.id, maxTurns);
    }

    return turns;
  }

  async handoff(
    session: AgentSessionState,
    handoff: AgentHandoff,
    agents: Record<string, AgentDefinition>,
    options?: AgentRunOptions,
  ): Promise<AgentTurn[]> {
    const targetAgent = agents[handoff.to];
    if (!targetAgent) {
      throw new Error(`Handoff target agent '${handoff.to}' not found`);
    }

    options?.onHandoff?.(handoff);

    session.turns.push({
      agentId: handoff.from,
      role: "system",
      content: `[Handoff from ${handoff.from} to ${handoff.to}]: ${handoff.reason}`,
      timestamp: new Date().toISOString(),
    });

    const contextMessage = `You are taking over from the ${handoff.from} agent.\n\nContext: ${handoff.context}\n\nReason for handoff: ${handoff.reason}\n\nPlease continue the work.`;
    return this.runAgent(targetAgent, session, contextMessage, options);
  }

  buildToolsForAgent(agent: AgentDefinition): ToolDefinition[] {
    const tools: ToolDefinition[] = [];

    for (const [pluginName, plugin] of this.plugins) {
      if (agent.allowedPlugins && !agent.allowedPlugins.includes(pluginName)) {
        continue;
      }

      for (const [actionKey, actionDef] of Object.entries(plugin.actions)) {
        if (agent.allowedActions?.[pluginName] &&
            !agent.allowedActions[pluginName].includes(actionKey)) {
          continue;
        }

        tools.push({
          name: `${pluginName}.${actionKey}`,
          description: `[${pluginName}] ${actionDef.description}`,
          inputSchema: actionDef.inputSchema,
        });
      }
    }

    return tools;
  }

  private async executeToolCall(
    agent: AgentDefinition,
    pluginName: string,
    actionName: string,
    parameters: Record<string, unknown>,
  ): Promise<ActionResult> {
    if (agent.allowedPlugins && !agent.allowedPlugins.includes(pluginName)) {
      throw new AgentPermissionError(agent.id, pluginName);
    }

    if (agent.allowedActions?.[pluginName] &&
        !agent.allowedActions[pluginName].includes(actionName)) {
      throw new AgentPermissionError(agent.id, pluginName, actionName);
    }

    const plugin = this.plugins.get(pluginName);
    if (!plugin) {
      throw new AgentToolCallError(pluginName, actionName, new Error(`Plugin '${pluginName}' not found`));
    }

    const declaredActions = Object.keys(plugin.actions);
    if (!declaredActions.includes(actionName)) {
      throw new AgentToolCallError(
        pluginName,
        actionName,
        new Error(`Action '${actionName}' not declared by plugin '${pluginName}'`),
      );
    }

    try {
      assertNoSecrets(parameters as Record<string, unknown>, `agent tool call ${pluginName}.${actionName}`);
    } catch (err) {
      throw new AgentToolCallError(pluginName, actionName, err);
    }

    try {
      return await plugin.execute(actionName, parameters);
    } catch (err) {
      throw new AgentToolCallError(pluginName, actionName, err);
    }
  }

  private parseToolName(name: string): [string, string] {
    const dotIndex = name.indexOf(".");
    if (dotIndex === -1) {
      return ["unknown", name];
    }
    return [name.slice(0, dotIndex), name.slice(dotIndex + 1)];
  }

  private buildMessages(agent: AgentDefinition, session: AgentSessionState): Message[] {
    const messages: Message[] = [];

    for (const turn of session.turns) {
      if (turn.role === "user") {
        messages.push({ role: "user", content: turn.content });
      } else if (turn.role === "agent") {
        messages.push({ role: "assistant", content: turn.content });
      } else if (turn.role === "system") {
        messages.push({ role: "user", content: `[System]: ${turn.content}` });
      }
    }

    return messages;
  }

  createSession(workflowTemplateId?: string): AgentSessionState {
    return {
      sessionId: `session-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      workflowTemplateId,
      activeAgent: "",
      turns: [],
      phaseResults: {},
      startedAt: new Date().toISOString(),
    };
  }
}
