import { exec } from "node:child_process";
import { writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  AIEngineAdapter,
  GenerateParams,
  GenerateResult,
  StreamChunk,
  HealthCheckResult,
  ToolCallResult,
} from "@rot-balance/core";

const execAsync = (cmd: string, options?: any): Promise<{ stdout: string; stderr: string }> => {
  return new Promise((resolve, reject) => {
    exec(cmd, options, (error, stdout, stderr) => {
      if (error) {
        reject(error);
      } else {
        resolve({
          stdout: typeof stdout === "string" ? stdout : stdout.toString(),
          stderr: typeof stderr === "string" ? stderr : stderr.toString(),
        });
      }
    });
  });
};

const TOOL_CALL_MARKER = "<<<TOOL_CALL>>>";
const TOOL_CALL_END_MARKER = "<<<END_TOOL_CALL>>>";

export class CLIBridgeAdapter implements AIEngineAdapter {
  readonly name = "cli-bridge" as const;
  readonly models = ["gemini", "claude", "cursor"];

  async generate<T>(params: GenerateParams<T>): Promise<GenerateResult<T>> {
    const start = performance.now();

    let fullPrompt = "";
    if (params.systemPrompt) {
      fullPrompt += `[SYSTEM INSTRUCTION]\n${params.systemPrompt}\n\n`;
    }

    if (params.tools && params.tools.length > 0) {
      fullPrompt += this.buildToolPrompt(params.tools);
    }

    for (const msg of params.messages) {
      fullPrompt += `[${msg.role.toUpperCase()}]\n${msg.content}\n\n`;
    }

    if (params.schema) {
      fullPrompt += "CRITICAL: Return ONLY raw JSON. No markdown, no text.\n";
    }

    const tmpFile = join(tmpdir(), `rot-balance-prompt-${Date.now()}.txt`);
    writeFileSync(tmpFile, fullPrompt, "utf-8");

    try {
      const command = this.buildCommand(params.model, tmpFile);

      const { stdout, stderr } = await execAsync(command, {
        maxBuffer: 1024 * 1024 * 20,
        timeout: 120000,
      });

      let rawContent = this.cleanCLIOutput(stdout.trim());

      if (!rawContent && stderr) {
        rawContent = this.cleanCLIOutput(stderr.trim());
      }

      if (!rawContent) {
        throw new Error(`CLI '${params.model}' returned no output. Stderr: ${stderr}`);
      }

      if (params.schema) {
        if (rawContent.startsWith("```json")) {
          rawContent = rawContent.replace(/^```json\n/, "").replace(/\n```$/, "");
        } else if (rawContent.startsWith("```")) {
          rawContent = rawContent.replace(/^```.*\n/, "").replace(/\n```$/, "");
        }
      }

      const { text, toolCalls } = this.parseToolCalls(rawContent);
      const hasToolCalls = toolCalls.length > 0;

      const content = params.schema ? JSON.parse(rawContent) : (hasToolCalls ? text : rawContent);

      return {
        content,
        usage: { inputTokens: 0, outputTokens: 0 },
        model: params.model,
        latencyMs: Math.round(performance.now() - start),
        cached: false,
        toolCalls: hasToolCalls ? toolCalls : undefined,
        stopReason: hasToolCalls ? "tool_use" : "end_turn",
      };
    } finally {
      try { unlinkSync(tmpFile); } catch { /* ignore */ }
    }
  }

  async *stream(params: GenerateParams): AsyncIterable<StreamChunk> {
    const result = await this.generate({ ...params, schema: undefined });
    yield { type: "text", content: result.content as string };
    yield { type: "done", content: "" };
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = performance.now();
    try {
      const { stdout } = await execAsync("which gemini || which claude");
      const latencyMs = Math.round(performance.now() - start);
      if (stdout.trim().length > 0) {
        return { ok: true, latencyMs };
      }
      return { ok: false, error: "Neither 'gemini' nor 'claude' CLI found in PATH", latencyMs };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        latencyMs: Math.round(performance.now() - start),
      };
    }
  }

  private buildCommand(model: string, tmpFile: string): string {
    const actualModel = (!model || model === "default") ? "gemini" : model;

    if (actualModel === "claude") {
      return `cat "${tmpFile}" | claude -p - 2>/dev/null`;
    }
    if (actualModel === "cursor") {
      return `cat "${tmpFile}" | cursor --stdin 2>/dev/null`;
    }
    if (actualModel === "gemini") {
      return `gemini --yolo --prompt "$(cat "${tmpFile}")" 2>/dev/null`;
    }
    return `cat "${tmpFile}" | ${actualModel} 2>/dev/null`;
  }

  private cleanCLIOutput(output: string): string {
    const noisePatterns = [
      /^YOLO mode is enabled\. All tool calls will be automatically approved\.$/gm,
      /^Ripgrep is not available\. Falling back to GrepTool\.$/gm,
      /^Model: .+ from .+$/gm,
    ];
    let cleaned = output;
    for (const pattern of noisePatterns) {
      cleaned = cleaned.replace(pattern, "");
    }
    cleaned = cleaned.replace(/\n{3,}/g, "\n\n").trim();
    return cleaned;
  }

  private buildToolPrompt(tools: GenerateParams["tools"]): string {
    if (!tools || tools.length === 0) return "";

    const toolDescriptions = tools.map((t) => {
      const params = t.inputSchema?.properties
        ? Object.entries(t.inputSchema.properties as Record<string, any>)
            .map(([k, v]) => `    - ${k}: ${v.description || v.type || "any"}`)
            .join("\n")
        : "    (no parameters)";
      return `  ${t.name}: ${t.description}\n    Parameters:\n${params}`;
    }).join("\n\n");

    return `[AVAILABLE TOOLS]
You have access to the following tools. To call a tool, output the marker on its own line followed by a JSON object, then the end marker:

${TOOL_CALL_MARKER}
{"name": "tool.name", "parameters": {"param1": "value1"}}
${TOOL_CALL_END_MARKER}

You can call multiple tools by including multiple marker blocks. Include your reasoning text before and between tool calls.

If you need information from a tool to answer the user's question, CALL THE TOOL instead of asking the user. Do not ask the user to run commands — you have tools for that.

Tools:
${toolDescriptions}

IMPORTANT: When you need data (e.g., list repos, check secrets, scan resources), USE the tools above. Do NOT ask the user to run shell commands or provide credentials. The tools handle authentication automatically.

`;
  }

  private parseToolCalls(rawContent: string): { text: string; toolCalls: ToolCallResult[] } {
    const toolCalls: ToolCallResult[] = [];
    let text = rawContent;

    const markerRegex = new RegExp(
      `${escapeRegExp(TOOL_CALL_MARKER)}\\s*\\n([\\s\\S]*?)\\n\\s*${escapeRegExp(TOOL_CALL_END_MARKER)}`,
      "g",
    );

    let match: RegExpExecArray | null;
    while ((match = markerRegex.exec(rawContent)) !== null) {
      try {
        const jsonStr = match[1].trim();
        const parsed = JSON.parse(jsonStr);
        if (parsed.name) {
          toolCalls.push({
            id: `tc-${Date.now()}-${toolCalls.length}`,
            name: parsed.name,
            input: parsed.parameters || parsed.input || {},
          });
        }
      } catch {
        // Not valid JSON — skip
      }
      text = text.replace(match[0], "").trim();
    }

    // Also try to detect tool calls in JSON code blocks as fallback
    if (toolCalls.length === 0) {
      const jsonBlockRegex = /```json\s*\n(\{[\s\S]*?"name"\s*:\s*"[^"]+\.[^"]+"[\s\S]*?\})\s*\n```/g;
      while ((match = jsonBlockRegex.exec(rawContent)) !== null) {
        try {
          const parsed = JSON.parse(match[1]);
          if (parsed.name && parsed.name.includes(".")) {
            toolCalls.push({
              id: `tc-${Date.now()}-${toolCalls.length}`,
              name: parsed.name,
              input: parsed.parameters || parsed.input || {},
            });
            text = text.replace(match[0], "").trim();
          }
        } catch {
          // skip
        }
      }
    }

    return { text, toolCalls };
  }
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
