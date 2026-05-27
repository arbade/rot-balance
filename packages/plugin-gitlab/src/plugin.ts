import type {
  Plugin,
  PluginConfig,
  ActionDefinition,
  ActionResult,
  UndoFunction,
  DiscoveryResult,
  SanitizedResource,
} from "@rot-balance/core";

const DEFAULT_BASE_URL = "https://gitlab.com";

interface GitLabProject {
  id: number;
  path_with_namespace: string;
  name: string;
  visibility: string;
  default_branch: string;
  web_url: string;
  namespace: { id: number; full_path: string; kind: string };
}

interface GitLabGroup {
  id: number;
  full_path: string;
  name: string;
  visibility: string;
  web_url: string;
}

interface GitLabVariable {
  key: string;
  value?: string;
  variable_type: string;
  protected: boolean;
  masked: boolean;
  environment_scope: string;
}

interface ProtectedBranch {
  id: number;
  name: string;
  push_access_levels: Array<{ access_level: number; access_level_description: string }>;
  merge_access_levels: Array<{ access_level: number; access_level_description: string }>;
  allow_force_push: boolean;
}

class GitLabPluginError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly action?: string,
  ) {
    super(message);
    this.name = "GitLabPluginError";
  }
}

export class GitLabPlugin implements Plugin {
  readonly name = "gitlab";
  readonly version = "0.1.0";
  readonly description =
    "GitLab plugin — manage CI/CD variables, discover groups/projects, scan protected branches and security settings";

  readonly actions: Record<string, ActionDefinition> = {
    "create-project-variable": {
      name: "create-project-variable",
      description: "Create a CI/CD variable on a GitLab project",
      inputSchema: {
        type: "object",
        required: ["projectId", "key", "value"],
        properties: {
          projectId: { type: "number", description: "GitLab project ID" },
          key: { type: "string" },
          value: { type: "string" },
          protected: { type: "boolean", description: "Only expose in protected branches" },
          masked: { type: "boolean", description: "Mask value in job logs" },
          environmentScope: { type: "string", description: "Environment scope (default: *)" },
        },
      },
      outputSchema: {
        type: "object",
        properties: { key: { type: "string" }, protected: { type: "boolean" }, masked: { type: "boolean" } },
      },
      idempotent: false,
      reversible: true,
      dryRunSupported: false,
    },
    "update-project-variable": {
      name: "update-project-variable",
      description: "Update an existing CI/CD variable on a project",
      inputSchema: {
        type: "object",
        required: ["projectId", "key", "value"],
        properties: {
          projectId: { type: "number" },
          key: { type: "string" },
          value: { type: "string" },
          protected: { type: "boolean" },
          masked: { type: "boolean" },
          environmentScope: { type: "string" },
        },
      },
      outputSchema: {
        type: "object",
        properties: { key: { type: "string" }, updated: { type: "boolean" } },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "delete-project-variable": {
      name: "delete-project-variable",
      description: "Delete a CI/CD variable from a project",
      inputSchema: {
        type: "object",
        required: ["projectId", "key"],
        properties: {
          projectId: { type: "number" },
          key: { type: "string" },
          environmentScope: { type: "string" },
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
    "create-group-variable": {
      name: "create-group-variable",
      description: "Create a CI/CD variable on a GitLab group",
      inputSchema: {
        type: "object",
        required: ["groupId", "key", "value"],
        properties: {
          groupId: { type: "number", description: "GitLab group ID" },
          key: { type: "string" },
          value: { type: "string" },
          protected: { type: "boolean" },
          masked: { type: "boolean" },
          environmentScope: { type: "string" },
        },
      },
      outputSchema: {
        type: "object",
        properties: { key: { type: "string" }, protected: { type: "boolean" }, masked: { type: "boolean" } },
      },
      idempotent: false,
      reversible: true,
      dryRunSupported: false,
    },
    "delete-group-variable": {
      name: "delete-group-variable",
      description: "Delete a CI/CD variable from a group",
      inputSchema: {
        type: "object",
        required: ["groupId", "key"],
        properties: {
          groupId: { type: "number" },
          key: { type: "string" },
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
    "list-protected-branches": {
      name: "list-protected-branches",
      description: "List protected branches and their access levels for a project",
      inputSchema: {
        type: "object",
        required: ["projectId"],
        properties: { projectId: { type: "number" } },
      },
      outputSchema: {
        type: "object",
        properties: {
          branches: { type: "array" },
          totalCount: { type: "number" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "get-project-settings": {
      name: "get-project-settings",
      description: "Get project settings including merge request approvals and CI/CD configuration",
      inputSchema: {
        type: "object",
        required: ["projectId"],
        properties: { projectId: { type: "number" } },
      },
      outputSchema: {
        type: "object",
        properties: {
          visibility: { type: "string" },
          ciConfigPath: { type: "string" },
          mergeRequestsEnabled: { type: "boolean" },
          approvalsBeforeMerge: { type: "number" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "security-scan": {
      name: "security-scan",
      description: "Run a security posture scan across a group — check CI/CD variables, protected branches, and project settings",
      inputSchema: {
        type: "object",
        required: ["groupId"],
        properties: {
          groupId: { type: "number", description: "GitLab group ID to scan" },
        },
      },
      outputSchema: {
        type: "object",
        properties: {
          overallScore: { type: "number" },
          findings: { type: "array" },
          projects: { type: "object" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
  };

  private baseUrl: string = DEFAULT_BASE_URL;
  private token: string = "";
  private initialized = false;

  async initialize(config: PluginConfig): Promise<void> {
    if (!config.credentials?.token) {
      throw new GitLabPluginError(
        "GitLabPlugin requires a personal access token or project token (credentials.token)",
      );
    }
    this.token = config.credentials.token as string;
    if (config.options?.baseUrl) {
      this.baseUrl = (config.options.baseUrl as string).replace(/\/+$/, "");
    }
    this.initialized = true;
  }

  async execute(
    action: string,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    this.ensureInitialized();

    switch (action) {
      case "create-project-variable":
        return this.createProjectVariable(params);
      case "update-project-variable":
        return this.updateProjectVariable(params);
      case "delete-project-variable":
        return this.deleteProjectVariable(params);
      case "create-group-variable":
        return this.createGroupVariable(params);
      case "delete-group-variable":
        return this.deleteGroupVariable(params);
      case "list-protected-branches":
        return this.listProtectedBranches(params);
      case "get-project-settings":
        return this.getProjectSettings(params);
      case "security-scan":
        return this.securityScan(params);
      default:
        throw new GitLabPluginError(`Unknown action: ${action}`);
    }
  }

  async rollback(
    action: string,
    _params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    this.ensureInitialized();

    switch (action) {
      case "create-project-variable":
        return this.rollbackCreateProjectVariable(result);
      case "create-group-variable":
        return this.rollbackCreateGroupVariable(result);
      case "update-project-variable":
      case "delete-project-variable":
      case "delete-group-variable":
        throw new GitLabPluginError(`${action} is not reversible`, undefined, action);
      case "list-protected-branches":
      case "get-project-settings":
      case "security-scan":
        throw new GitLabPluginError(`${action} is not reversible — read-only operation`, undefined, action);
      default:
        throw new GitLabPluginError(`Unknown action for rollback: ${action}`);
    }
  }

  async discover(config: PluginConfig): Promise<DiscoveryResult> {
    if (!this.initialized) {
      await this.initialize(config);
    }

    const resources: SanitizedResource[] = [];

    try {
      // Discover groups the authenticated user belongs to
      const groups = await this.paginateGet<GitLabGroup>("/groups?min_access_level=10");

      for (const group of groups) {
        resources.push({
          id: String(group.id),
          type: "group",
          name: group.full_path,
          metadata: {
            displayName: group.name,
            visibility: group.visibility,
            url: group.web_url,
          },
        });

        // Group CI/CD variables
        try {
          const vars = await this.apiGetArray<GitLabVariable>(`/groups/${group.id}/variables`);
          for (const v of vars) {
            resources.push({
              id: `group:${group.id}/var:${v.key}`,
              type: "ci-variable",
              name: `${group.full_path}/${v.key}`,
              metadata: {
                group: group.full_path,
                key: v.key,
                protected: String(v.protected),
                masked: String(v.masked),
                scope: "group",
              },
            });
          }
        } catch { /* continue */ }

        // Projects within the group
        try {
          const projects = await this.paginateGet<GitLabProject>(
            `/groups/${group.id}/projects?include_subgroups=true`,
          );

          for (const project of projects) {
            resources.push({
              id: String(project.id),
              type: "project",
              name: project.path_with_namespace,
              metadata: {
                visibility: project.visibility,
                defaultBranch: project.default_branch,
                url: project.web_url,
                group: group.full_path,
              },
            });

            await this.discoverProjectResources(project, resources);
          }
        } catch { /* continue */ }
      }

      // Discover personal projects not in any group
      try {
        const personalProjects = await this.paginateGet<GitLabProject>(
          "/projects?owned=true&membership=true",
        );

        for (const project of personalProjects) {
          if (resources.some((r) => r.id === String(project.id))) continue;

          resources.push({
            id: String(project.id),
            type: "project",
            name: project.path_with_namespace,
            metadata: {
              visibility: project.visibility,
              defaultBranch: project.default_branch,
              url: project.web_url,
              scope: "personal",
            },
          });

          await this.discoverProjectResources(project, resources);
        }
      } catch { /* continue */ }
    } catch { /* return what we have */ }

    return {
      provider: "gitlab",
      resources,
      scannedAt: new Date(),
    };
  }

  async destroy(): Promise<void> {
    this.token = "";
    this.initialized = false;
  }

  // ── Action implementations ─────────────────────────────────────

  private async createProjectVariable(params: Record<string, unknown>): Promise<ActionResult> {
    const projectId = this.requireNumber(params, "projectId");
    const key = this.requireString(params, "key");
    const value = this.requireString(params, "value");
    const isProtected = params.protected as boolean ?? false;
    const masked = params.masked as boolean ?? false;
    const environmentScope = (params.environmentScope as string) ?? "*";

    try {
      const body = await this.apiPost<GitLabVariable>(
        `/projects/${projectId}/variables`,
        { key, value, protected: isProtected, masked, environment_scope: environmentScope, variable_type: "env_var" },
      );

      return {
        success: true,
        data: { key: body.key, protected: body.protected, masked: body.masked },
        rollbackData: { projectId, key, environmentScope },
      };
    } catch (err) {
      return this.errorResult(err, "create-project-variable");
    }
  }

  private async updateProjectVariable(params: Record<string, unknown>): Promise<ActionResult> {
    const projectId = this.requireNumber(params, "projectId");
    const key = this.requireString(params, "key");
    const value = this.requireString(params, "value");
    const isProtected = params.protected as boolean ?? false;
    const masked = params.masked as boolean ?? false;
    const environmentScope = (params.environmentScope as string) ?? "*";

    try {
      const filter = environmentScope !== "*" ? `?filter[environment_scope]=${encodeURIComponent(environmentScope)}` : "";
      await this.apiPut(
        `/projects/${projectId}/variables/${encodeURIComponent(key)}${filter}`,
        { value, protected: isProtected, masked, environment_scope: environmentScope },
      );

      return {
        success: true,
        data: { key, updated: true },
      };
    } catch (err) {
      return this.errorResult(err, "update-project-variable");
    }
  }

  private async deleteProjectVariable(params: Record<string, unknown>): Promise<ActionResult> {
    const projectId = this.requireNumber(params, "projectId");
    const key = this.requireString(params, "key");
    const environmentScope = (params.environmentScope as string) ?? "*";

    try {
      const filter = environmentScope !== "*" ? `?filter[environment_scope]=${encodeURIComponent(environmentScope)}` : "";
      await this.apiDelete(`/projects/${projectId}/variables/${encodeURIComponent(key)}${filter}`);

      return {
        success: true,
        data: { deleted: true },
      };
    } catch (err) {
      return this.errorResult(err, "delete-project-variable");
    }
  }

  private async createGroupVariable(params: Record<string, unknown>): Promise<ActionResult> {
    const groupId = this.requireNumber(params, "groupId");
    const key = this.requireString(params, "key");
    const value = this.requireString(params, "value");
    const isProtected = params.protected as boolean ?? false;
    const masked = params.masked as boolean ?? false;
    const environmentScope = (params.environmentScope as string) ?? "*";

    try {
      const body = await this.apiPost<GitLabVariable>(
        `/groups/${groupId}/variables`,
        { key, value, protected: isProtected, masked, environment_scope: environmentScope, variable_type: "env_var" },
      );

      return {
        success: true,
        data: { key: body.key, protected: body.protected, masked: body.masked },
        rollbackData: { groupId, key },
      };
    } catch (err) {
      return this.errorResult(err, "create-group-variable");
    }
  }

  private async deleteGroupVariable(params: Record<string, unknown>): Promise<ActionResult> {
    const groupId = this.requireNumber(params, "groupId");
    const key = this.requireString(params, "key");

    try {
      await this.apiDelete(`/groups/${groupId}/variables/${encodeURIComponent(key)}`);
      return { success: true, data: { deleted: true } };
    } catch (err) {
      return this.errorResult(err, "delete-group-variable");
    }
  }

  private async listProtectedBranches(params: Record<string, unknown>): Promise<ActionResult> {
    const projectId = this.requireNumber(params, "projectId");

    try {
      const branches = await this.paginateGet<ProtectedBranch>(
        `/projects/${projectId}/protected_branches`,
      );

      return {
        success: true,
        data: {
          branches: branches.map((b) => ({
            id: b.id,
            name: b.name,
            allowForcePush: b.allow_force_push,
            pushAccessLevels: b.push_access_levels.map((l) => ({
              level: l.access_level,
              description: l.access_level_description,
            })),
            mergeAccessLevels: b.merge_access_levels.map((l) => ({
              level: l.access_level,
              description: l.access_level_description,
            })),
          })),
          totalCount: branches.length,
        },
      };
    } catch (err) {
      return this.errorResult(err, "list-protected-branches");
    }
  }

  private async getProjectSettings(params: Record<string, unknown>): Promise<ActionResult> {
    const projectId = this.requireNumber(params, "projectId");

    try {
      const project = await this.apiGet<GitLabProject & {
        ci_config_path?: string;
        merge_requests_enabled?: boolean;
        approvals_before_merge?: number;
        only_allow_merge_if_pipeline_succeeds?: boolean;
        only_allow_merge_if_all_discussions_are_resolved?: boolean;
        container_registry_enabled?: boolean;
        shared_runners_enabled?: boolean;
      }>(`/projects/${projectId}`);

      return {
        success: true,
        data: {
          fullPath: project.path_with_namespace,
          visibility: project.visibility,
          defaultBranch: project.default_branch,
          ciConfigPath: project.ci_config_path ?? ".gitlab-ci.yml",
          mergeRequestsEnabled: project.merge_requests_enabled ?? false,
          approvalsBeforeMerge: project.approvals_before_merge ?? 0,
          requirePipelineSuccess: project.only_allow_merge_if_pipeline_succeeds ?? false,
          requireAllDiscussionsResolved: project.only_allow_merge_if_all_discussions_are_resolved ?? false,
          containerRegistryEnabled: project.container_registry_enabled ?? false,
          sharedRunnersEnabled: project.shared_runners_enabled ?? false,
        },
      };
    } catch (err) {
      return this.errorResult(err, "get-project-settings");
    }
  }

  private async securityScan(params: Record<string, unknown>): Promise<ActionResult> {
    const groupId = this.requireNumber(params, "groupId");
    const findings: Array<{ severity: string; check: string; project: string; message: string }> = [];
    const projectResults: Record<string, unknown> = {};

    try {
      const projects = await this.paginateGet<GitLabProject>(
        `/groups/${groupId}/projects?include_subgroups=true`,
      );

      for (const project of projects) {
        const fullPath = project.path_with_namespace;
        const projectFindings: typeof findings = [];

        // Check protected branches
        try {
          const branches = await this.paginateGet<ProtectedBranch>(
            `/projects/${project.id}/protected_branches`,
          );
          const defaultProtected = branches.some((b) => b.name === project.default_branch);
          if (!defaultProtected) {
            projectFindings.push({
              severity: "high",
              check: "GL-SEC-001",
              project: fullPath,
              message: `Default branch "${project.default_branch}" is not protected`,
            });
          }
          const forcePushAllowed = branches.some((b) => b.allow_force_push);
          if (forcePushAllowed) {
            projectFindings.push({
              severity: "high",
              check: "GL-SEC-002",
              project: fullPath,
              message: "Force push is allowed on one or more protected branches",
            });
          }
        } catch { /* skip */ }

        // Check CI/CD variables for unmasked secrets
        try {
          const vars = await this.apiGetArray<GitLabVariable>(`/projects/${project.id}/variables`);
          const suspiciousKeys = /(?:secret|password|token|key|api_key|private)/i;
          for (const v of vars) {
            if (suspiciousKeys.test(v.key) && !v.masked) {
              projectFindings.push({
                severity: "critical",
                check: "GL-SEC-003",
                project: fullPath,
                message: `CI/CD variable "${v.key}" looks like a secret but is not masked`,
              });
            }
            if (suspiciousKeys.test(v.key) && !v.protected) {
              projectFindings.push({
                severity: "high",
                check: "GL-SEC-004",
                project: fullPath,
                message: `CI/CD variable "${v.key}" looks like a secret but is not protected-only`,
              });
            }
          }
        } catch { /* skip */ }

        // Check project visibility
        if (project.visibility === "public") {
          projectFindings.push({
            severity: "medium",
            check: "GL-SEC-005",
            project: fullPath,
            message: "Project is public — verify no personal data exposure",
          });
        }

        projectResults[fullPath] = {
          visibility: project.visibility,
          findingsCount: projectFindings.length,
        };
        findings.push(...projectFindings);
      }

      // Check group-level variables
      try {
        const groupVars = await this.apiGetArray<GitLabVariable>(`/groups/${groupId}/variables`);
        const suspiciousKeys = /(?:secret|password|token|key|api_key|private)/i;
        for (const v of groupVars) {
          if (suspiciousKeys.test(v.key) && !v.masked) {
            findings.push({
              severity: "critical",
              check: "GL-SEC-006",
              project: `group:${groupId}`,
              message: `Group CI/CD variable "${v.key}" looks like a secret but is not masked`,
            });
          }
        }
      } catch { /* skip */ }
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
        groupId,
        overallScore,
        grade:
          overallScore >= 90 ? "A" :
          overallScore >= 75 ? "B" :
          overallScore >= 60 ? "C" :
          overallScore >= 40 ? "D" : "F",
        summary: { critical: criticalCount, high: highCount, medium: mediumCount, total: findings.length },
        projects: projectResults,
        findings,
      },
    };
  }

  // ── Rollback implementations ───────────────────────────────────

  private async rollbackCreateProjectVariable(result: ActionResult): Promise<UndoFunction> {
    const { projectId, key, environmentScope } = result.rollbackData as {
      projectId: number; key: string; environmentScope: string;
    };
    if (!projectId || !key) {
      throw new GitLabPluginError("Missing rollbackData for create-project-variable");
    }
    const baseUrl = this.baseUrl;
    const token = this.token;
    return async () => {
      const filter = environmentScope && environmentScope !== "*"
        ? `?filter[environment_scope]=${encodeURIComponent(environmentScope)}`
        : "";
      await fetch(
        `${baseUrl}/api/v4/projects/${projectId}/variables/${encodeURIComponent(key)}${filter}`,
        { method: "DELETE", headers: { "PRIVATE-TOKEN": token } },
      );
    };
  }

  private async rollbackCreateGroupVariable(result: ActionResult): Promise<UndoFunction> {
    const { groupId, key } = result.rollbackData as { groupId: number; key: string };
    if (!groupId || !key) {
      throw new GitLabPluginError("Missing rollbackData for create-group-variable");
    }
    const baseUrl = this.baseUrl;
    const token = this.token;
    return async () => {
      await fetch(
        `${baseUrl}/api/v4/groups/${groupId}/variables/${encodeURIComponent(key)}`,
        { method: "DELETE", headers: { "PRIVATE-TOKEN": token } },
      );
    };
  }

  // ── Discovery helpers ──────────────────────────────────────────

  private async discoverProjectResources(
    project: GitLabProject,
    resources: SanitizedResource[],
  ): Promise<void> {
    // CI/CD variables
    try {
      const vars = await this.apiGetArray<GitLabVariable>(`/projects/${project.id}/variables`);
      for (const v of vars) {
        resources.push({
          id: `project:${project.id}/var:${v.key}`,
          type: "ci-variable",
          name: `${project.path_with_namespace}/${v.key}`,
          metadata: {
            project: project.path_with_namespace,
            key: v.key,
            protected: String(v.protected),
            masked: String(v.masked),
            environmentScope: v.environment_scope,
            scope: "project",
          },
        });
      }
    } catch { /* continue */ }

    // Protected branches
    try {
      const branches = await this.paginateGet<ProtectedBranch>(
        `/projects/${project.id}/protected_branches`,
      );
      for (const b of branches) {
        resources.push({
          id: `project:${project.id}/branch:${b.id}`,
          type: "protected-branch",
          name: `${project.path_with_namespace}/branch/${b.name}`,
          metadata: {
            project: project.path_with_namespace,
            branchName: b.name,
            allowForcePush: String(b.allow_force_push),
          },
        });
      }
    } catch { /* continue */ }
  }

  // ── HTTP helpers ───────────────────────────────────────────────

  private apiUrl(path: string): string {
    return `${this.baseUrl}/api/v4${path}`;
  }

  private async apiGet<T>(path: string): Promise<T> {
    const resp = await fetch(this.apiUrl(path), {
      method: "GET",
      headers: { "PRIVATE-TOKEN": this.token, Accept: "application/json" },
    });
    if (!resp.ok) {
      throw new GitLabPluginError(
        `GET ${path}: ${resp.status} ${resp.statusText}`,
        resp.status,
      );
    }
    return resp.json() as Promise<T>;
  }

  private async apiGetArray<T>(path: string): Promise<T[]> {
    return this.apiGet<T[]>(path);
  }

  private async apiPost<T>(path: string, body: unknown): Promise<T> {
    const resp = await fetch(this.apiUrl(path), {
      method: "POST",
      headers: {
        "PRIVATE-TOKEN": this.token,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      const text = await resp.text().catch(() => "");
      throw new GitLabPluginError(
        `POST ${path}: ${resp.status} ${resp.statusText} — ${text}`,
        resp.status,
      );
    }
    return resp.json() as Promise<T>;
  }

  private async apiPut(path: string, body: unknown): Promise<void> {
    const resp = await fetch(this.apiUrl(path), {
      method: "PUT",
      headers: {
        "PRIVATE-TOKEN": this.token,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      const text = await resp.text().catch(() => "");
      throw new GitLabPluginError(
        `PUT ${path}: ${resp.status} ${resp.statusText} — ${text}`,
        resp.status,
      );
    }
  }

  private async apiDelete(path: string): Promise<void> {
    const resp = await fetch(this.apiUrl(path), {
      method: "DELETE",
      headers: { "PRIVATE-TOKEN": this.token },
    });
    if (!resp.ok && resp.status !== 404) {
      throw new GitLabPluginError(
        `DELETE ${path}: ${resp.status} ${resp.statusText}`,
        resp.status,
      );
    }
  }

  private async paginateGet<T>(path: string): Promise<T[]> {
    const all: T[] = [];
    let page = 1;
    const perPage = 100;

    while (true) {
      const separator = path.includes("?") ? "&" : "?";
      const url = this.apiUrl(`${path}${separator}page=${page}&per_page=${perPage}`);
      const resp = await fetch(url, {
        method: "GET",
        headers: { "PRIVATE-TOKEN": this.token, Accept: "application/json" },
      });
      if (!resp.ok) {
        throw new GitLabPluginError(
          `GET ${path} (page ${page}): ${resp.status} ${resp.statusText}`,
          resp.status,
        );
      }
      const items: T[] = await resp.json() as T[];
      all.push(...items);

      const totalPages = parseInt(resp.headers.get("x-total-pages") ?? "1", 10);
      if (page >= totalPages || items.length === 0) break;
      page++;
    }

    return all;
  }

  // ── General helpers ────────────────────────────────────────────

  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new GitLabPluginError("GitLabPlugin is not initialized. Call initialize() first.");
    }
  }

  private requireString(params: Record<string, unknown>, key: string): string {
    const value = params[key];
    if (typeof value !== "string" || value.length === 0) {
      throw new GitLabPluginError(`Missing required parameter: ${key}`);
    }
    return value;
  }

  private requireNumber(params: Record<string, unknown>, key: string): number {
    const value = params[key];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new GitLabPluginError(`Missing required parameter: ${key}`);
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
      data: { error: "GitLabError", message: `Error executing ${action}: ${message}` },
    };
  }
}
