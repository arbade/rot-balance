import type {
  Plugin,
  PluginConfig,
  ActionDefinition,
  ActionResult,
  UndoFunction,
  DiscoveryResult,
  SanitizedResource,
} from "@rot-balance/core";

const BB_API = "https://api.bitbucket.org/2.0";

interface PaginatedResponse<T> {
  values: T[];
  next?: string;
  size?: number;
}

interface BitbucketRepo {
  uuid: string;
  slug: string;
  full_name: string;
  is_private: boolean;
  mainbranch?: { name: string };
  links?: { html?: { href: string } };
  project?: { key: string; name: string };
}

interface BitbucketWorkspace {
  uuid: string;
  slug: string;
  name: string;
}

interface PipelineVariable {
  uuid: string;
  key: string;
  value?: string;
  secured: boolean;
}

interface BranchRestriction {
  id: number;
  kind: string;
  pattern: string;
  users?: Array<{ display_name: string }>;
  groups?: Array<{ name: string }>;
}

interface DeploymentEnvironment {
  uuid: string;
  name: string;
  slug: string;
  environment_type: { name: string };
}

class BitbucketPluginError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly action?: string,
  ) {
    super(message);
    this.name = "BitbucketPluginError";
  }
}

export class BitbucketPlugin implements Plugin {
  readonly name = "bitbucket";
  readonly version = "0.1.0";
  readonly description =
    "Bitbucket Cloud plugin — manage pipeline variables, discover workspaces/repos, scan branch restrictions";

  readonly actions: Record<string, ActionDefinition> = {
    "create-pipeline-variable": {
      name: "create-pipeline-variable",
      description: "Create a pipeline variable (secret or plain) on a repository",
      inputSchema: {
        type: "object",
        required: ["workspace", "repoSlug", "key", "value", "secured"],
        properties: {
          workspace: { type: "string", description: "Workspace slug" },
          repoSlug: { type: "string", description: "Repository slug" },
          key: { type: "string", description: "Variable name" },
          value: { type: "string", description: "Variable value" },
          secured: { type: "boolean", description: "True to mask the value" },
        },
      },
      outputSchema: {
        type: "object",
        properties: {
          uuid: { type: "string" },
          key: { type: "string" },
          secured: { type: "boolean" },
        },
      },
      idempotent: false,
      reversible: true,
      dryRunSupported: false,
    },
    "update-pipeline-variable": {
      name: "update-pipeline-variable",
      description: "Update an existing pipeline variable value",
      inputSchema: {
        type: "object",
        required: ["workspace", "repoSlug", "variableUuid", "key", "value", "secured"],
        properties: {
          workspace: { type: "string" },
          repoSlug: { type: "string" },
          variableUuid: { type: "string", description: "UUID of the variable to update" },
          key: { type: "string" },
          value: { type: "string" },
          secured: { type: "boolean" },
        },
      },
      outputSchema: {
        type: "object",
        properties: {
          uuid: { type: "string" },
          key: { type: "string" },
          updated: { type: "boolean" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "delete-pipeline-variable": {
      name: "delete-pipeline-variable",
      description: "Delete a pipeline variable from a repository",
      inputSchema: {
        type: "object",
        required: ["workspace", "repoSlug", "variableUuid"],
        properties: {
          workspace: { type: "string" },
          repoSlug: { type: "string" },
          variableUuid: { type: "string" },
        },
      },
      outputSchema: {
        type: "object",
        properties: { deleted: { type: "boolean" } },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "create-workspace-variable": {
      name: "create-workspace-variable",
      description: "Create a workspace-level pipeline variable",
      inputSchema: {
        type: "object",
        required: ["workspace", "key", "value", "secured"],
        properties: {
          workspace: { type: "string" },
          key: { type: "string" },
          value: { type: "string" },
          secured: { type: "boolean" },
        },
      },
      outputSchema: {
        type: "object",
        properties: {
          uuid: { type: "string" },
          key: { type: "string" },
          secured: { type: "boolean" },
        },
      },
      idempotent: false,
      reversible: true,
      dryRunSupported: false,
    },
    "delete-workspace-variable": {
      name: "delete-workspace-variable",
      description: "Delete a workspace-level pipeline variable",
      inputSchema: {
        type: "object",
        required: ["workspace", "variableUuid"],
        properties: {
          workspace: { type: "string" },
          variableUuid: { type: "string" },
        },
      },
      outputSchema: {
        type: "object",
        properties: { deleted: { type: "boolean" } },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "create-deployment-variable": {
      name: "create-deployment-variable",
      description: "Create a deployment environment variable",
      inputSchema: {
        type: "object",
        required: ["workspace", "repoSlug", "environmentUuid", "key", "value", "secured"],
        properties: {
          workspace: { type: "string" },
          repoSlug: { type: "string" },
          environmentUuid: { type: "string" },
          key: { type: "string" },
          value: { type: "string" },
          secured: { type: "boolean" },
        },
      },
      outputSchema: {
        type: "object",
        properties: {
          uuid: { type: "string" },
          key: { type: "string" },
          secured: { type: "boolean" },
        },
      },
      idempotent: false,
      reversible: true,
      dryRunSupported: false,
    },
    "list-branch-restrictions": {
      name: "list-branch-restrictions",
      description: "List branch restrictions for a repository",
      inputSchema: {
        type: "object",
        required: ["workspace", "repoSlug"],
        properties: {
          workspace: { type: "string" },
          repoSlug: { type: "string" },
        },
      },
      outputSchema: {
        type: "object",
        properties: {
          restrictions: { type: "array" },
          totalCount: { type: "number" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "get-repository-settings": {
      name: "get-repository-settings",
      description: "Get repository settings including pipeline configuration and branch model",
      inputSchema: {
        type: "object",
        required: ["workspace", "repoSlug"],
        properties: {
          workspace: { type: "string" },
          repoSlug: { type: "string" },
        },
      },
      outputSchema: {
        type: "object",
        properties: {
          pipelinesEnabled: { type: "boolean" },
          branchingModel: { type: "object" },
          mainBranch: { type: "string" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "security-scan": {
      name: "security-scan",
      description: "Run a security posture scan across a workspace — check pipeline variables, branch restrictions, and repo settings",
      inputSchema: {
        type: "object",
        required: ["workspace"],
        properties: {
          workspace: { type: "string", description: "Workspace slug to scan" },
        },
      },
      outputSchema: {
        type: "object",
        properties: {
          overallScore: { type: "number" },
          findings: { type: "array" },
          repos: { type: "object" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
  };

  private authHeader: string = "";
  private initialized = false;

  async initialize(config: PluginConfig): Promise<void> {
    if (config.credentials?.token) {
      this.authHeader = `Bearer ${config.credentials.token}`;
    } else if (config.credentials?.username && config.credentials?.appPassword) {
      const encoded = Buffer.from(
        `${config.credentials.username}:${config.credentials.appPassword}`,
      ).toString("base64");
      this.authHeader = `Basic ${encoded}`;
    } else {
      throw new BitbucketPluginError(
        "BitbucketPlugin requires either an OAuth2 token (credentials.token) or username + app password (credentials.username + credentials.appPassword)",
      );
    }
    this.initialized = true;
  }

  async execute(
    action: string,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    this.ensureInitialized();

    switch (action) {
      case "create-pipeline-variable":
        return this.createPipelineVariable(params);
      case "update-pipeline-variable":
        return this.updatePipelineVariable(params);
      case "delete-pipeline-variable":
        return this.deletePipelineVariable(params);
      case "create-workspace-variable":
        return this.createWorkspaceVariable(params);
      case "delete-workspace-variable":
        return this.deleteWorkspaceVariable(params);
      case "create-deployment-variable":
        return this.createDeploymentVariable(params);
      case "list-branch-restrictions":
        return this.listBranchRestrictions(params);
      case "get-repository-settings":
        return this.getRepositorySettings(params);
      case "security-scan":
        return this.securityScan(params);
      default:
        throw new BitbucketPluginError(`Unknown action: ${action}`);
    }
  }

  async rollback(
    action: string,
    _params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    this.ensureInitialized();

    switch (action) {
      case "create-pipeline-variable":
        return this.rollbackCreatePipelineVariable(result);
      case "create-workspace-variable":
        return this.rollbackCreateWorkspaceVariable(result);
      case "create-deployment-variable":
        return this.rollbackCreateDeploymentVariable(result);
      case "update-pipeline-variable":
      case "delete-pipeline-variable":
      case "delete-workspace-variable":
        throw new BitbucketPluginError(
          `${action} is not reversible`,
          undefined,
          action,
        );
      case "list-branch-restrictions":
      case "get-repository-settings":
      case "security-scan":
        throw new BitbucketPluginError(
          `${action} is not reversible — read-only operation`,
          undefined,
          action,
        );
      default:
        throw new BitbucketPluginError(`Unknown action for rollback: ${action}`);
    }
  }

  async discover(config: PluginConfig): Promise<DiscoveryResult> {
    if (!this.initialized) {
      await this.initialize(config);
    }

    const resources: SanitizedResource[] = [];

    try {
      const workspaces = await this.paginate<BitbucketWorkspace>(
        `${BB_API}/workspaces`,
      );

      for (const ws of workspaces) {
        resources.push({
          id: ws.uuid,
          type: "workspace",
          name: ws.slug,
          metadata: {
            displayName: ws.name,
          },
        });

        try {
          const repos = await this.paginate<BitbucketRepo>(
            `${BB_API}/repositories/${ws.slug}`,
          );

          for (const repo of repos) {
            resources.push({
              id: repo.uuid,
              type: "repository",
              name: repo.full_name,
              metadata: {
                private: String(repo.is_private),
                mainBranch: repo.mainbranch?.name ?? "main",
                url: repo.links?.html?.href ?? "",
                workspace: ws.slug,
                project: repo.project?.key ?? "",
              },
            });

            await this.discoverRepoResources(ws.slug, repo.slug, repo.full_name, resources);
          }
        } catch { /* continue on error */ }
      }
    } catch { /* return what we have */ }

    return {
      provider: "bitbucket",
      resources,
      scannedAt: new Date(),
    };
  }

  async destroy(): Promise<void> {
    this.authHeader = "";
    this.initialized = false;
  }

  // ── Action implementations ─────────────────────────────────────

  private async createPipelineVariable(params: Record<string, unknown>): Promise<ActionResult> {
    const workspace = this.requireString(params, "workspace");
    const repoSlug = this.requireString(params, "repoSlug");
    const key = this.requireString(params, "key");
    const value = this.requireString(params, "value");
    const secured = params.secured as boolean;

    try {
      const body = await this.apiPost<PipelineVariable>(
        `${BB_API}/repositories/${workspace}/${repoSlug}/pipelines_config/variables/`,
        { key, value, secured },
      );

      return {
        success: true,
        data: { uuid: body.uuid, key: body.key, secured: body.secured },
        rollbackData: { workspace, repoSlug, variableUuid: body.uuid },
      };
    } catch (err) {
      return this.errorResult(err, "create-pipeline-variable");
    }
  }

  private async updatePipelineVariable(params: Record<string, unknown>): Promise<ActionResult> {
    const workspace = this.requireString(params, "workspace");
    const repoSlug = this.requireString(params, "repoSlug");
    const variableUuid = this.requireString(params, "variableUuid");
    const key = this.requireString(params, "key");
    const value = this.requireString(params, "value");
    const secured = params.secured as boolean;

    try {
      await this.apiPut(
        `${BB_API}/repositories/${workspace}/${repoSlug}/pipelines_config/variables/${encodeURIComponent(variableUuid)}`,
        { key, value, secured },
      );

      return {
        success: true,
        data: { uuid: variableUuid, key, updated: true },
      };
    } catch (err) {
      return this.errorResult(err, "update-pipeline-variable");
    }
  }

  private async deletePipelineVariable(params: Record<string, unknown>): Promise<ActionResult> {
    const workspace = this.requireString(params, "workspace");
    const repoSlug = this.requireString(params, "repoSlug");
    const variableUuid = this.requireString(params, "variableUuid");

    try {
      await this.apiDelete(
        `${BB_API}/repositories/${workspace}/${repoSlug}/pipelines_config/variables/${encodeURIComponent(variableUuid)}`,
      );

      return {
        success: true,
        data: { deleted: true },
      };
    } catch (err) {
      return this.errorResult(err, "delete-pipeline-variable");
    }
  }

  private async createWorkspaceVariable(params: Record<string, unknown>): Promise<ActionResult> {
    const workspace = this.requireString(params, "workspace");
    const key = this.requireString(params, "key");
    const value = this.requireString(params, "value");
    const secured = params.secured as boolean;

    try {
      const body = await this.apiPost<PipelineVariable>(
        `${BB_API}/workspaces/${workspace}/pipelines-config/variables`,
        { key, value, secured },
      );

      return {
        success: true,
        data: { uuid: body.uuid, key: body.key, secured: body.secured },
        rollbackData: { workspace, variableUuid: body.uuid },
      };
    } catch (err) {
      return this.errorResult(err, "create-workspace-variable");
    }
  }

  private async deleteWorkspaceVariable(params: Record<string, unknown>): Promise<ActionResult> {
    const workspace = this.requireString(params, "workspace");
    const variableUuid = this.requireString(params, "variableUuid");

    try {
      await this.apiDelete(
        `${BB_API}/workspaces/${workspace}/pipelines-config/variables/${encodeURIComponent(variableUuid)}`,
      );

      return {
        success: true,
        data: { deleted: true },
      };
    } catch (err) {
      return this.errorResult(err, "delete-workspace-variable");
    }
  }

  private async createDeploymentVariable(params: Record<string, unknown>): Promise<ActionResult> {
    const workspace = this.requireString(params, "workspace");
    const repoSlug = this.requireString(params, "repoSlug");
    const environmentUuid = this.requireString(params, "environmentUuid");
    const key = this.requireString(params, "key");
    const value = this.requireString(params, "value");
    const secured = params.secured as boolean;

    try {
      const body = await this.apiPost<PipelineVariable>(
        `${BB_API}/repositories/${workspace}/${repoSlug}/deployments_config/environments/${encodeURIComponent(environmentUuid)}/variables`,
        { key, value, secured },
      );

      return {
        success: true,
        data: { uuid: body.uuid, key: body.key, secured: body.secured },
        rollbackData: { workspace, repoSlug, environmentUuid, variableUuid: body.uuid },
      };
    } catch (err) {
      return this.errorResult(err, "create-deployment-variable");
    }
  }

  private async listBranchRestrictions(params: Record<string, unknown>): Promise<ActionResult> {
    const workspace = this.requireString(params, "workspace");
    const repoSlug = this.requireString(params, "repoSlug");

    try {
      const restrictions = await this.paginate<BranchRestriction>(
        `${BB_API}/repositories/${workspace}/${repoSlug}/branch-restrictions`,
      );

      return {
        success: true,
        data: {
          restrictions: restrictions.map((r) => ({
            id: r.id,
            kind: r.kind,
            pattern: r.pattern,
            users: r.users?.map((u) => u.display_name) ?? [],
            groups: r.groups?.map((g) => g.name) ?? [],
          })),
          totalCount: restrictions.length,
        },
      };
    } catch (err) {
      return this.errorResult(err, "list-branch-restrictions");
    }
  }

  private async getRepositorySettings(params: Record<string, unknown>): Promise<ActionResult> {
    const workspace = this.requireString(params, "workspace");
    const repoSlug = this.requireString(params, "repoSlug");

    try {
      const repo = await this.apiGet<BitbucketRepo>(
        `${BB_API}/repositories/${workspace}/${repoSlug}`,
      );

      let pipelinesEnabled = false;
      try {
        const pipelines = await this.apiGet<{ enabled: boolean }>(
          `${BB_API}/repositories/${workspace}/${repoSlug}/pipelines_config`,
        );
        pipelinesEnabled = pipelines.enabled;
      } catch { /* pipelines not configured */ }

      let branchingModel: unknown = null;
      try {
        branchingModel = await this.apiGet(
          `${BB_API}/repositories/${workspace}/${repoSlug}/branching-model`,
        );
      } catch { /* branching model not configured */ }

      return {
        success: true,
        data: {
          fullName: repo.full_name,
          isPrivate: repo.is_private,
          mainBranch: repo.mainbranch?.name ?? "main",
          pipelinesEnabled,
          branchingModel,
          project: repo.project ? { key: repo.project.key, name: repo.project.name } : null,
        },
      };
    } catch (err) {
      return this.errorResult(err, "get-repository-settings");
    }
  }

  private async securityScan(params: Record<string, unknown>): Promise<ActionResult> {
    const workspace = this.requireString(params, "workspace");
    const findings: Array<{ severity: string; check: string; repo: string; message: string }> = [];
    const repoResults: Record<string, unknown> = {};

    try {
      const repos = await this.paginate<BitbucketRepo>(
        `${BB_API}/repositories/${workspace}`,
      );

      for (const repo of repos) {
        const slug = repo.slug;
        const fullName = repo.full_name;
        const repoFindings: typeof findings = [];

        // Check branch restrictions
        try {
          const restrictions = await this.paginate<BranchRestriction>(
            `${BB_API}/repositories/${workspace}/${slug}/branch-restrictions`,
          );
          const mainBranch = repo.mainbranch?.name ?? "main";
          const mainProtected = restrictions.some(
            (r) => r.pattern === mainBranch || r.pattern === `${mainBranch}/*`,
          );
          if (!mainProtected) {
            repoFindings.push({
              severity: "high",
              check: "BB-SEC-001",
              repo: fullName,
              message: `Main branch "${mainBranch}" has no branch restrictions`,
            });
          }
          const hasPushRestriction = restrictions.some((r) => r.kind === "push");
          if (!hasPushRestriction) {
            repoFindings.push({
              severity: "high",
              check: "BB-SEC-002",
              repo: fullName,
              message: "No push restrictions configured on any branch",
            });
          }
        } catch { /* skip */ }

        // Check pipeline variables for unsecured secrets
        try {
          const variables = await this.paginate<PipelineVariable>(
            `${BB_API}/repositories/${workspace}/${slug}/pipelines_config/variables/`,
          );
          const suspiciousKeys = /(?:secret|password|token|key|api_key|private)/i;
          for (const v of variables) {
            if (suspiciousKeys.test(v.key) && !v.secured) {
              repoFindings.push({
                severity: "critical",
                check: "BB-SEC-003",
                repo: fullName,
                message: `Pipeline variable "${v.key}" looks like a secret but is not secured`,
              });
            }
          }
        } catch { /* skip */ }

        // Check if repo is public
        if (!repo.is_private) {
          repoFindings.push({
            severity: "medium",
            check: "BB-SEC-004",
            repo: fullName,
            message: "Repository is public — verify no personal data exposure",
          });
        }

        repoResults[fullName] = {
          isPrivate: repo.is_private,
          findingsCount: repoFindings.length,
        };
        findings.push(...repoFindings);
      }
    } catch (err) {
      return this.errorResult(err, "security-scan");
    }

    const criticalCount = findings.filter((f) => f.severity === "critical").length;
    const highCount = findings.filter((f) => f.severity === "high").length;
    const mediumCount = findings.filter((f) => f.severity === "medium").length;
    const maxPenalty = findings.length * 10;
    const actualPenalty = criticalCount * 10 + highCount * 5 + mediumCount * 2;
    const overallScore = maxPenalty > 0
      ? Math.max(0, Math.round(((maxPenalty - actualPenalty) / maxPenalty) * 100))
      : 100;

    return {
      success: true,
      data: {
        workspace,
        overallScore,
        grade:
          overallScore >= 90 ? "A" :
          overallScore >= 75 ? "B" :
          overallScore >= 60 ? "C" :
          overallScore >= 40 ? "D" : "F",
        summary: { critical: criticalCount, high: highCount, medium: mediumCount, total: findings.length },
        repos: repoResults,
        findings,
      },
    };
  }

  // ── Rollback implementations ───────────────────────────────────

  private async rollbackCreatePipelineVariable(result: ActionResult): Promise<UndoFunction> {
    const { workspace, repoSlug, variableUuid } = result.rollbackData as {
      workspace: string; repoSlug: string; variableUuid: string;
    };
    if (!workspace || !repoSlug || !variableUuid) {
      throw new BitbucketPluginError("Missing rollbackData for create-pipeline-variable");
    }
    const authHeader = this.authHeader;
    return async () => {
      await fetch(
        `${BB_API}/repositories/${workspace}/${repoSlug}/pipelines_config/variables/${encodeURIComponent(variableUuid)}`,
        { method: "DELETE", headers: { Authorization: authHeader } },
      );
    };
  }

  private async rollbackCreateWorkspaceVariable(result: ActionResult): Promise<UndoFunction> {
    const { workspace, variableUuid } = result.rollbackData as {
      workspace: string; variableUuid: string;
    };
    if (!workspace || !variableUuid) {
      throw new BitbucketPluginError("Missing rollbackData for create-workspace-variable");
    }
    const authHeader = this.authHeader;
    return async () => {
      await fetch(
        `${BB_API}/workspaces/${workspace}/pipelines-config/variables/${encodeURIComponent(variableUuid)}`,
        { method: "DELETE", headers: { Authorization: authHeader } },
      );
    };
  }

  private async rollbackCreateDeploymentVariable(result: ActionResult): Promise<UndoFunction> {
    const { workspace, repoSlug, environmentUuid, variableUuid } = result.rollbackData as {
      workspace: string; repoSlug: string; environmentUuid: string; variableUuid: string;
    };
    if (!workspace || !repoSlug || !environmentUuid || !variableUuid) {
      throw new BitbucketPluginError("Missing rollbackData for create-deployment-variable");
    }
    const authHeader = this.authHeader;
    return async () => {
      await fetch(
        `${BB_API}/repositories/${workspace}/${repoSlug}/deployments_config/environments/${encodeURIComponent(environmentUuid)}/variables/${encodeURIComponent(variableUuid)}`,
        { method: "DELETE", headers: { Authorization: authHeader } },
      );
    };
  }

  // ── Discovery helpers ──────────────────────────────────────────

  private async discoverRepoResources(
    workspace: string,
    repoSlug: string,
    fullName: string,
    resources: SanitizedResource[],
  ): Promise<void> {
    // Pipeline variables
    try {
      const variables = await this.paginate<PipelineVariable>(
        `${BB_API}/repositories/${workspace}/${repoSlug}/pipelines_config/variables/`,
      );
      for (const v of variables) {
        resources.push({
          id: v.uuid,
          type: "pipeline-variable",
          name: `${fullName}/${v.key}`,
          metadata: {
            repository: fullName,
            key: v.key,
            secured: String(v.secured),
            scope: "repository",
          },
        });
      }
    } catch { /* continue */ }

    // Deployment environments
    try {
      const envs = await this.paginate<DeploymentEnvironment>(
        `${BB_API}/repositories/${workspace}/${repoSlug}/environments/`,
      );
      for (const env of envs) {
        resources.push({
          id: env.uuid,
          type: "deployment-environment",
          name: `${fullName}/env/${env.name}`,
          metadata: {
            repository: fullName,
            environmentType: env.environment_type?.name ?? "",
            slug: env.slug,
          },
        });

        // Environment variables
        try {
          const envVars = await this.paginate<PipelineVariable>(
            `${BB_API}/repositories/${workspace}/${repoSlug}/deployments_config/environments/${encodeURIComponent(env.uuid)}/variables`,
          );
          for (const v of envVars) {
            resources.push({
              id: v.uuid,
              type: "pipeline-variable",
              name: `${fullName}/env/${env.name}/${v.key}`,
              metadata: {
                repository: fullName,
                environment: env.name,
                key: v.key,
                secured: String(v.secured),
                scope: "environment",
              },
            });
          }
        } catch { /* continue */ }
      }
    } catch { /* continue */ }

    // Branch restrictions
    try {
      const restrictions = await this.paginate<BranchRestriction>(
        `${BB_API}/repositories/${workspace}/${repoSlug}/branch-restrictions`,
      );
      for (const r of restrictions) {
        resources.push({
          id: `restriction:${r.id}`,
          type: "branch-restriction",
          name: `${fullName}/restriction/${r.kind}/${r.pattern}`,
          metadata: {
            repository: fullName,
            kind: r.kind,
            pattern: r.pattern,
          },
        });
      }
    } catch { /* continue */ }
  }

  // ── HTTP helpers ───────────────────────────────────────────────

  private async apiGet<T>(url: string): Promise<T> {
    const resp = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: this.authHeader,
        Accept: "application/json",
      },
    });
    if (!resp.ok) {
      throw new BitbucketPluginError(
        `GET ${url}: ${resp.status} ${resp.statusText}`,
        resp.status,
      );
    }
    return resp.json() as Promise<T>;
  }

  private async apiPost<T>(url: string, body: unknown): Promise<T> {
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: this.authHeader,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      const text = await resp.text().catch(() => "");
      throw new BitbucketPluginError(
        `POST ${url}: ${resp.status} ${resp.statusText} — ${text}`,
        resp.status,
      );
    }
    return resp.json() as Promise<T>;
  }

  private async apiPut(url: string, body: unknown): Promise<void> {
    const resp = await fetch(url, {
      method: "PUT",
      headers: {
        Authorization: this.authHeader,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      const text = await resp.text().catch(() => "");
      throw new BitbucketPluginError(
        `PUT ${url}: ${resp.status} ${resp.statusText} — ${text}`,
        resp.status,
      );
    }
  }

  private async apiDelete(url: string): Promise<void> {
    const resp = await fetch(url, {
      method: "DELETE",
      headers: {
        Authorization: this.authHeader,
      },
    });
    if (!resp.ok && resp.status !== 404) {
      throw new BitbucketPluginError(
        `DELETE ${url}: ${resp.status} ${resp.statusText}`,
        resp.status,
      );
    }
  }

  private async paginate<T>(url: string): Promise<T[]> {
    const all: T[] = [];
    let nextUrl: string | undefined = url;

    while (nextUrl) {
      const page: PaginatedResponse<T> = await this.apiGet<PaginatedResponse<T>>(nextUrl);
      all.push(...page.values);
      nextUrl = page.next;
    }

    return all;
  }

  // ── General helpers ────────────────────────────────────────────

  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new BitbucketPluginError(
        "BitbucketPlugin is not initialized. Call initialize() first.",
      );
    }
  }

  private requireString(params: Record<string, unknown>, key: string): string {
    const value = params[key];
    if (typeof value !== "string" || value.length === 0) {
      throw new BitbucketPluginError(`Missing required parameter: ${key}`);
    }
    return value;
  }

  private errorResult(err: unknown, action: string): ActionResult {
    const error = err as Error & { statusCode?: number };
    const message = error.message ?? String(err);
    const statusCode = error.statusCode;

    if (statusCode === 401) {
      return { success: false, data: { error: "AuthenticationFailed", message } };
    }
    if (statusCode === 403) {
      return { success: false, data: { error: "Forbidden", message } };
    }
    if (statusCode === 404) {
      return { success: false, data: { error: "NotFound", message } };
    }
    if (statusCode === 429) {
      return { success: false, data: { error: "RateLimited", message } };
    }

    return {
      success: false,
      data: { error: "BitbucketError", message: `Error executing ${action}: ${message}` },
    };
  }
}
