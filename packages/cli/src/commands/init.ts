import { existsSync, writeFileSync, readFileSync, appendFileSync, mkdirSync, cpSync, readdirSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as p from "@clack/prompts";
import chalk from "chalk";
import {
  configExists,
  getConfigPath,
  serializeConfig,
  type RotBalanceConfig,
  type PluginConfigBlock,
} from "../config.js";
import {
  promptPluginSelection,
  promptAIEngineSelection,
  promptConfirmation,
  PLUGIN_CREDENTIALS,
  AI_ENV_VARS,
} from "../ui/prompts.js";

// ── Default models per engine ─────────────────────────────────────

const DEFAULT_MODELS: Record<string, string> = {
  anthropic: "claude-sonnet-4-20250514",
  openai: "gpt-4o",
  ollama: "llama3.2",
  google: "gemini-2.5-flash-preview-05-20",
  bedrock: "anthropic.claude-sonnet-4-20250514-v1:0",
  azure: "gpt-4o",
  mistral: "mistral-large-latest",
  cohere: "command-r-plus",
  deepseek: "deepseek-chat",
  groq: "llama-3.3-70b-versatile",
  xai: "grok-3",
  openrouter: "anthropic/claude-sonnet-4",
  "cli-bridge": "gemini",
};

// ── Handler ───────────────────────────────────────────────────────

const IDE_SKILL_PATHS: Record<string, string> = {
  "claude-code": ".claude/skills",
  cursor: ".cursor/skills",
  gemini: ".gemini/skills",
  copilot: ".github/skills",
  windsurf: ".windsurf/skills",
  opencode: ".opencode/skills",
  codex: ".agents/skills",
};

const IDE_COMMAND_PATHS: Record<string, string | null> = {
  "claude-code": ".claude/commands",
  cursor: null,
  gemini: null,
  copilot: null,
  windsurf: null,
  opencode: null,
  codex: null,
};

const MODULES = ["core", "security", "compliance"] as const;
type Module = (typeof MODULES)[number];

export interface InitArgs {
  yes?: boolean;
  plugins?: string;
  engine?: string;
  model?: string;
  ide?: string;
  modules?: string;
}

export async function handleInit(argv: InitArgs): Promise<void> {
  const cwd = process.cwd();

  if (argv.yes) {
    return handleNonInteractive(argv, cwd);
  }

  p.intro(chalk.bold("rot-balance init"));

  if (configExists(cwd)) {
    const overwrite = await promptConfirmation(
      "rot-balance.config.yaml already exists. Overwrite?",
    );
    if (!overwrite) {
      p.cancel("Init cancelled — existing config preserved.");
      return;
    }
  }

  const selectedPlugins = await promptPluginSelection();
  const selectedEngine = await promptAIEngineSelection();

  const pluginConfigs: Record<string, PluginConfigBlock> = {};
  const envVars: Array<{ name: string; label: string; secret: boolean }> = [];
  const actualEnvValues: Record<string, string> = {};

  for (const pluginName of selectedPlugins) {
    const fields = PLUGIN_CREDENTIALS[pluginName] ?? [];
    const credentials: Record<string, string> = {};

    for (const field of fields) {
      credentials[field.field] = `$${field.envVar}`;
      envVars.push({
        name: field.envVar,
        label: field.label,
        secret: field.secret,
      });

      const userValue = await p.text({
        message: `Enter value for ${field.label} (${field.envVar}) [Leave empty to skip]:`,
      });
      if (!p.isCancel(userValue) && userValue) {
        actualEnvValues[field.envVar] = userValue as string;
      }
    }

    pluginConfigs[pluginName] = {
      credentials: Object.keys(credentials).length > 0 ? credentials : undefined,
    };
  }

  const aiEnvVar = AI_ENV_VARS[selectedEngine];
  if (aiEnvVar) {
    envVars.push({
      name: aiEnvVar,
      label: `${selectedEngine} API Key`,
      secret: true,
    });
    
    const aiKey = await p.text({
      message: `Enter value for ${selectedEngine} API Key (${aiEnvVar}) [Leave empty to skip]:`,
    });
    if (!p.isCancel(aiKey) && aiKey) {
      actualEnvValues[aiEnvVar] = aiKey as string;
    }
  }

  const config: RotBalanceConfig = {
    version: "1",
    ai: {
      engine: selectedEngine,
      model: DEFAULT_MODELS[selectedEngine] ?? "default",
    },
    plugins: pluginConfigs,
    policy: {
      maxSteps: 20,
      requireApproval: true,
      allowedPlugins: selectedPlugins,
    },
  };

  const configPath = getConfigPath(cwd);
  writeFileSync(configPath, serializeConfig(config), "utf-8");
  p.log.success(`Created ${chalk.bold("rot-balance.config.yaml")}`);

  generateEnvExample(cwd, envVars);
  
  if (Object.keys(actualEnvValues).length > 0) {
    generateActualEnv(cwd, actualEnvValues);
    p.log.success(`Created ${chalk.bold(".env")} with your credentials`);
  }
  
  updateGitignore(cwd);

  // ── Setup .rot-balance/ directory structure ────────────────────────
  const selectedModules = await promptModuleSelection();
  setupRotBalanceDir(cwd, selectedModules);
  p.log.success(`Created ${chalk.bold(".rot-balance/")} with modules: ${selectedModules.join(", ")}`);

  // ── Copy skills to IDE ─────────────────────────────────────────────
  const selectedIde = await promptIdeSelection();
  if (selectedIde) {
    const count = copySkillsToIde(cwd, selectedIde);
    p.log.success(`Copied ${count} skills to ${chalk.bold(IDE_SKILL_PATHS[selectedIde])}`);
  }

  p.outro(chalk.green("rot-balance initialized! Set your environment variables and run `rot-balance discover`."));
}

// ── Non-interactive mode ──────────────────────────────────────────

async function handleNonInteractive(argv: InitArgs, cwd: string): Promise<void> {
  if (!argv.plugins || !argv.engine) {
    throw new Error(
      "Non-interactive mode requires --plugins and --engine flags.\n" +
      "Example: rot-balance init --yes --plugins aws,github --engine anthropic",
    );
  }

  const selectedPlugins = argv.plugins.split(",").map((s) => s.trim());
  const selectedEngine = argv.engine;

  const pluginConfigs: Record<string, PluginConfigBlock> = {};
  const envVars: Array<{ name: string; label: string; secret: boolean }> = [];

  for (const pluginName of selectedPlugins) {
    const fields = PLUGIN_CREDENTIALS[pluginName] ?? [];
    const credentials: Record<string, string> = {};

    for (const field of fields) {
      credentials[field.field] = `$${field.envVar}`;
      envVars.push({ name: field.envVar, label: field.label, secret: field.secret });
    }

    pluginConfigs[pluginName] = {
      credentials: Object.keys(credentials).length > 0 ? credentials : undefined,
    };
  }

  const aiEnvVar = AI_ENV_VARS[selectedEngine];
  if (aiEnvVar) {
    envVars.push({ name: aiEnvVar, label: `${selectedEngine} API Key`, secret: true });
  }

  const config: RotBalanceConfig = {
    version: "1",
    ai: {
      engine: selectedEngine,
      model: argv.model ?? DEFAULT_MODELS[selectedEngine] ?? "default",
    },
    plugins: pluginConfigs,
    policy: {
      maxSteps: 20,
      requireApproval: true,
      allowedPlugins: selectedPlugins,
    },
  };

  writeFileSync(getConfigPath(cwd), serializeConfig(config), "utf-8");
  console.log("Created rot-balance.config.yaml");

  generateEnvExample(cwd, envVars);
  updateGitignore(cwd);

  const selectedModules = (argv.modules?.split(",").map((s) => s.trim()) ?? [...MODULES]) as Module[];
  setupRotBalanceDir(cwd, selectedModules);
  console.log(`.rot-balance/ created with modules: ${selectedModules.join(", ")}`);

  if (argv.ide) {
    const ides = argv.ide === "all" ? Object.keys(IDE_SKILL_PATHS) : [argv.ide];
    for (const ide of ides) {
      const count = copySkillsToIde(cwd, ide);
      console.log(`Copied ${count} skills to ${IDE_SKILL_PATHS[ide]}`);
    }
  }

  console.log("rot-balance initialized. Set environment variables and run `rot-balance discover`.");
}

// ── Helpers ───────────────────────────────────────────────────────

function generateEnvExample(
  cwd: string,
  envVars: Array<{ name: string; label: string; secret: boolean }>,
): void {
  if (envVars.length === 0) return;

  const lines = [
    "# rot-balance environment variables",
    "# Copy this file to .env and fill in your values",
    "",
  ];

  const seen = new Set<string>();
  for (const { name, label, secret } of envVars) {
    if (seen.has(name)) continue;
    seen.add(name);
    lines.push(`# ${label}${secret ? " (secret)" : ""}`);
    lines.push(`${name}=`);
    lines.push("");
  }

  const envPath = join(cwd, ".env.example");
  writeFileSync(envPath, lines.join("\n"), "utf-8");
}

function generateActualEnv(cwd: string, values: Record<string, string>): void {
  const lines = [
    "# rot-balance environment variables",
    "",
  ];
  
  for (const [key, value] of Object.entries(values)) {
    lines.push(`${key}=${value}`);
  }
  
  const envPath = join(cwd, ".env");
  writeFileSync(envPath, lines.join("\n"), "utf-8");
}

// ── Module selection ─────────────────────────────────────────────

async function promptModuleSelection(): Promise<Module[]> {
  const result = await p.multiselect({
    message: "Which rot-balance modules do you want to install?",
    options: [
      { value: "core", label: "core", hint: "Master orchestrator (always included)" },
      { value: "security", label: "security", hint: "Key rotation, secret sync, encryption audit, cloud security audit, infra diagram" },
      { value: "compliance", label: "compliance", hint: "GDPR compliance audit (13 domains, 116 checks, scoring)" },
    ],
    required: true,
    initialValues: [...MODULES],
  });

  if (p.isCancel(result)) {
    p.cancel("Setup cancelled.");
    process.exit(0);
  }

  const modules = result as Module[];
  if (!modules.includes("core")) {
    modules.unshift("core");
  }
  return modules;
}

// ── IDE selection ────────────────────────────────────────────────

async function promptIdeSelection(): Promise<string | null> {
  const result = await p.select({
    message: "Copy skills to an IDE/AI tool? (makes skills auto-discoverable)",
    options: [
      { value: "claude-code", label: "Claude Code", hint: ".claude/skills/ + .claude/commands/" },
      { value: "cursor", label: "Cursor", hint: ".cursor/skills/" },
      { value: "gemini", label: "Gemini CLI", hint: ".gemini/skills/" },
      { value: "copilot", label: "GitHub Copilot", hint: ".github/skills/" },
      { value: "windsurf", label: "Windsurf", hint: ".windsurf/skills/" },
      { value: "opencode", label: "OpenCode", hint: ".opencode/skills/" },
      { value: "codex", label: "Codex CLI", hint: ".agents/skills/" },
      { value: "all", label: "All platforms", hint: "Copy to all" },
      { value: "skip", label: "Skip", hint: "Don't copy skills (use from skills/ directory)" },
    ],
  });

  if (p.isCancel(result)) return null;
  if (result === "skip") return null;

  if (result === "all") {
    let totalCount = 0;
    const cwd = process.cwd();
    for (const ide of Object.keys(IDE_SKILL_PATHS)) {
      totalCount += copySkillsToIde(cwd, ide);
    }
    return null;
  }

  return result as string;
}

// ── Setup .rot-balance/ directory ────────────────────────────────

function setupRotBalanceDir(cwd: string, modules: Module[]): void {
  const rotDir = join(cwd, ".rot-balance");
  const cfgDir = join(rotDir, "_cfg");

  mkdirSync(join(cfgDir, "agents"), { recursive: true });

  const now = new Date().toISOString();
  writeFileSync(
    join(cfgDir, "manifest.yaml"),
    [
      "installation:",
      '  version: "0.2.0"',
      `  installDate: "${now}"`,
      `  lastUpdated: "${now}"`,
      "modules:",
      ...modules.map((m) => `  - ${m}`),
      "",
    ].join("\n"),
    "utf-8",
  );

  // Create module directories and copy bundled content if available
  for (const mod of modules) {
    const modDir = join(rotDir, mod);
    mkdirSync(join(modDir, "agents"), { recursive: true });
    if (mod !== "core") {
      mkdirSync(join(modDir, "workflows"), { recursive: true });
    }
  }

  if (modules.includes("compliance")) {
    mkdirSync(join(rotDir, "compliance", "checks"), { recursive: true });
    mkdirSync(join(rotDir, "compliance", "scoring"), { recursive: true });
    mkdirSync(join(rotDir, "compliance", "templates"), { recursive: true });
  }

  // Write core config if it doesn't exist
  const coreConfigPath = join(rotDir, "core", "config.yaml");
  if (!existsSync(coreConfigPath)) {
    writeFileSync(
      coreConfigPath,
      [
        "user_name: user",
        'org_name: "My Organization"',
        "communication_language: english",
        "document_output_language: english",
        'output_folder: "{project-root}/reports"',
        "cloud_providers: []",
        "",
      ].join("\n"),
      "utf-8",
    );
  }

  // Write agent and workflow manifests
  const agentLines = ["name,displayName,role,module,path"];
  const workflowLines = ["name,description,module,path"];

  if (modules.includes("core")) {
    agentLines.push('"rot-master","Rot Master","Master orchestrator","core",".rot-balance/core/agents/rot-master.md"');
  }
  if (modules.includes("security")) {
    agentLines.push('"key-guardian","Key Guardian","Key rotation specialist","security",".rot-balance/security/agents/key-guardian.md"');
    agentLines.push('"crypto-auditor","Crypto Auditor","Encryption and secret lifecycle auditor","security",".rot-balance/security/agents/crypto-auditor.md"');
    agentLines.push('"cloud-sentinel","Cloud Sentinel","Multi-cloud security auditor — CloudTrail, Activity Log, Audit Log threat detection","security",".rot-balance/security/agents/cloud-sentinel.md"');
    agentLines.push('"infra-mapper","Infra Mapper","Cloud infrastructure scanner and architecture diagram generator","security",".rot-balance/security/agents/infra-mapper.md"');
    workflowLines.push('"rotate-keys","Discover stale credentials and rotate","security",".rot-balance/security/workflows/rotate-keys/workflow.yaml"');
    workflowLines.push('"secret-sync","Sync secrets across providers","security",".rot-balance/security/workflows/secret-sync/workflow.yaml"');
    workflowLines.push('"security-audit","Full security posture audit","security",".rot-balance/security/workflows/security-audit/workflow.yaml"');
    workflowLines.push('"cloud-security-audit","Multi-account cloud security audit with threat detection","security",".rot-balance/security/workflows/cloud-security-audit/workflow.yaml"');
    workflowLines.push('"infra-scan","Scan infrastructure and generate architecture diagrams","security",".rot-balance/security/workflows/infra-scan/workflow.yaml"');
  }
  if (modules.includes("compliance")) {
    agentLines.push('"gdpr-inspector","GDPR Inspector","GDPR compliance auditor — 13 domains, 116 checks","compliance",".rot-balance/compliance/agents/gdpr-inspector.md"');
    agentLines.push('"dpo-advisor","DPO Advisor","Data Protection Officer advisor","compliance",".rot-balance/compliance/agents/dpo-advisor.md"');
    workflowLines.push('"gdpr-full-audit","Complete GDPR audit with scoring and report","compliance",".rot-balance/compliance/workflows/gdpr-full-audit/workflow.yaml"');
    workflowLines.push('"gdpr-quick-check","Quick GDPR compliance score","compliance",".rot-balance/compliance/workflows/gdpr-quick-check/workflow.yaml"');
    workflowLines.push('"compliance-report","Generate compliance report from audit data","compliance",".rot-balance/compliance/workflows/compliance-report/workflow.yaml"');
  }

  writeFileSync(join(cfgDir, "agent-manifest.csv"), agentLines.join("\n") + "\n", "utf-8");
  writeFileSync(join(cfgDir, "workflow-manifest.csv"), workflowLines.join("\n") + "\n", "utf-8");
}

// ── Copy skills to IDE ───────────────────────────────────────────

function copySkillsToIde(cwd: string, ide: string): number {
  const idePath = IDE_SKILL_PATHS[ide];
  if (!idePath) return 0;

  const __filename = fileURLToPath(import.meta.url);
  const distDir = resolve(dirname(__filename), "..");
  const skillsSource = join(distDir, "bundled-skills");
  if (!existsSync(skillsSource)) return 0;

  const targetDir = join(cwd, idePath);
  let count = 0;

  const skillDirs = readdirSync(skillsSource, { withFileTypes: true })
    .filter((d) => d.isDirectory());

  for (const dir of skillDirs) {
    const srcSkill = join(skillsSource, dir.name, "SKILL.md");
    if (!existsSync(srcSkill)) continue;

    const targetSkillDir = join(targetDir, dir.name);
    mkdirSync(targetSkillDir, { recursive: true });
    cpSync(srcSkill, join(targetSkillDir, "SKILL.md"));
    count++;
  }

  const cmdPath = IDE_COMMAND_PATHS[ide];
  if (cmdPath) {
    const commandsSource = join(distDir, "bundled-commands");
    if (existsSync(commandsSource)) {
      const targetCmdDir = join(cwd, cmdPath, "rot-balance");
      mkdirSync(targetCmdDir, { recursive: true });
      const cmdFiles = readdirSync(commandsSource, { withFileTypes: true })
        .filter((f) => f.isFile() && f.name.endsWith(".md"));
      for (const f of cmdFiles) {
        cpSync(join(commandsSource, f.name), join(targetCmdDir, f.name));
      }
    }
  }

  if (ide === "codex") {
    const agentsMdPath = join(cwd, ".agents", "AGENTS.md");
    if (!existsSync(agentsMdPath)) {
      mkdirSync(join(cwd, ".agents"), { recursive: true });
      writeFileSync(
        agentsMdPath,
        [
          "# rot-balance",
          "",
          "AI-driven workflow orchestration with transactional safety.",
          "",
          "## Available Skills",
          "",
          ...skillDirs.filter((d) => existsSync(join(skillsSource, d.name, "SKILL.md")))
            .map((d) => "- **" + d.name + "** — invoke via `$" + d.name + "`"),
          "",
          "## Guidelines",
          "",
          "- Every mutating operation must register a rollback function.",
          "- Credentials are always referenced as $ENV_VAR — never hardcode secrets.",
          "- Use SecretBox to wrap any sensitive values at runtime.",
          "",
        ].join("\n"),
        "utf-8",
      );
    }
  }

  return count;
}

function updateGitignore(cwd: string): void {
  const gitignorePath = join(cwd, ".gitignore");
  const entriesToAdd = [".rot-balance/", ".rot-balance.lock", ".env"];

  let content = "";
  if (existsSync(gitignorePath)) {
    content = readFileSync(gitignorePath, "utf-8");
  }

  const toAppend: string[] = [];
  for (const entry of entriesToAdd) {
    if (!content.includes(entry)) {
      toAppend.push(entry);
    }
  }

  if (toAppend.length > 0) {
    const addition = "\n# rot-balance\n" + toAppend.join("\n") + "\n";
    appendFileSync(gitignorePath, addition, "utf-8");
  }
}
