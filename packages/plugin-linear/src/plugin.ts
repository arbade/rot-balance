import { LinearClient } from "@linear/sdk";
import type {
  Plugin,
  PluginConfig,
  ActionDefinition,
  ActionResult,
  UndoFunction,
  DiscoveryResult,
  SanitizedResource,
} from "@rot-balance/core";

// ── Action definitions ─────────────────────────────────────────────

const ACTION_CREATE_ISSUE: ActionDefinition = {
  name: "create-issue",
  description: "Create a new Linear issue",
  inputSchema: {
    type: "object",
    properties: {
      teamId: { type: "string", description: "Team ID" },
      title: { type: "string", description: "Issue title" },
      description: { type: "string", description: "Optional issue description" },
      priority: { type: "number", description: "Priority level (0-4)" },
    },
    required: ["teamId", "title"],
  },
  outputSchema: {
    type: "object",
    properties: {
      issueId: { type: "string" },
      identifier: { type: "string" },
      url: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_UPDATE_ISSUE: ActionDefinition = {
  name: "update-issue",
  description: "Update an existing Linear issue",
  inputSchema: {
    type: "object",
    properties: {
      issueId: { type: "string", description: "Issue ID" },
      title: { type: "string", description: "New title" },
      description: { type: "string", description: "New description" },
      priority: { type: "number", description: "New priority level (0-4)" },
    },
    required: ["issueId"],
  },
  outputSchema: {
    type: "object",
    properties: {
      issueId: { type: "string" },
      updated: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_ADD_COMMENT: ActionDefinition = {
  name: "add-comment",
  description: "Add a comment to a Linear issue",
  inputSchema: {
    type: "object",
    properties: {
      issueId: { type: "string", description: "Issue ID" },
      body: { type: "string", description: "Comment body (markdown)" },
    },
    required: ["issueId", "body"],
  },
  outputSchema: {
    type: "object",
    properties: {
      commentId: { type: "string" },
      issueId: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_CREATE_PROJECT: ActionDefinition = {
  name: "create-project",
  description: "Create a new Linear project",
  inputSchema: {
    type: "object",
    properties: {
      teamIds: {
        type: "array",
        items: { type: "string" },
        description: "Team IDs to associate with the project",
      },
      name: { type: "string", description: "Project name" },
      description: { type: "string", description: "Optional project description" },
      state: {
        type: "string",
        enum: ["planned", "started", "paused", "completed", "canceled"],
        description: "Project state",
      },
    },
    required: ["teamIds", "name"],
  },
  outputSchema: {
    type: "object",
    properties: {
      projectId: { type: "string" },
      name: { type: "string" },
      url: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_CREATE_CYCLE: ActionDefinition = {
  name: "create-cycle",
  description: "Create a new Linear cycle",
  inputSchema: {
    type: "object",
    properties: {
      teamId: { type: "string", description: "Team ID" },
      name: { type: "string", description: "Cycle name" },
      startsAt: { type: "string", description: "Start date (ISO format)" },
      endsAt: { type: "string", description: "End date (ISO format)" },
    },
    required: ["teamId", "name", "startsAt", "endsAt"],
  },
  outputSchema: {
    type: "object",
    properties: {
      cycleId: { type: "string" },
      name: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_CREATE_LABEL: ActionDefinition = {
  name: "create-label",
  description: "Create a team label in Linear",
  inputSchema: {
    type: "object",
    properties: {
      teamId: { type: "string", description: "Team ID" },
      name: { type: "string", description: "Label name" },
      color: { type: "string", description: "Optional hex color (e.g. #ff0000)" },
    },
    required: ["teamId", "name"],
  },
  outputSchema: {
    type: "object",
    properties: {
      labelId: { type: "string" },
      name: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_ASSIGN_ISSUE: ActionDefinition = {
  name: "assign-issue",
  description: "Assign a Linear issue to a user",
  inputSchema: {
    type: "object",
    properties: {
      issueId: { type: "string", description: "Issue ID" },
      assigneeId: { type: "string", description: "User ID to assign" },
    },
    required: ["issueId", "assigneeId"],
  },
  outputSchema: {
    type: "object",
    properties: {
      issueId: { type: "string" },
      assigneeId: { type: "string" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_SEARCH_ISSUES: ActionDefinition = {
  name: "search-issues",
  description: "Search Linear issues by query",
  inputSchema: {
    type: "object",
    properties: {
      query: { type: "string", description: "Search query string" },
      teamId: { type: "string", description: "Optional team ID to filter results" },
    },
    required: ["query"],
  },
  outputSchema: {
    type: "object",
    properties: {
      issues: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            identifier: { type: "string" },
            title: { type: "string" },
            url: { type: "string" },
          },
        },
      },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

const ACTION_ARCHIVE_ISSUE: ActionDefinition = {
  name: "archive-issue",
  description: "Archive a Linear issue",
  inputSchema: {
    type: "object",
    properties: {
      issueId: { type: "string", description: "Issue ID to archive" },
    },
    required: ["issueId"],
  },
  outputSchema: {
    type: "object",
    properties: {
      issueId: { type: "string" },
      archived: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

// ── Plugin ─────────────────────────────────────────────────────────

export class LinearPlugin implements Plugin {
  readonly name = "linear";
  readonly version = "0.2.0";
  readonly description =
    "Linear plugin — manage issues, projects, cycles, labels, and comments with transactional rollback";

  readonly actions: Record<string, ActionDefinition> = {
    "create-issue": ACTION_CREATE_ISSUE,
    "update-issue": ACTION_UPDATE_ISSUE,
    "add-comment": ACTION_ADD_COMMENT,
    "create-project": ACTION_CREATE_PROJECT,
    "create-cycle": ACTION_CREATE_CYCLE,
    "create-label": ACTION_CREATE_LABEL,
    "assign-issue": ACTION_ASSIGN_ISSUE,
    "search-issues": ACTION_SEARCH_ISSUES,
    "archive-issue": ACTION_ARCHIVE_ISSUE,
  };

  private client: LinearClient | null = null;

  // ── Lifecycle ──────────────────────────────────────────────────────

  async initialize(config: PluginConfig): Promise<void> {
    const apiKey = config.credentials?.apiKey ?? process.env.LINEAR_API_KEY;

    if (!apiKey) {
      throw new Error(
        "Linear API key is required — provide credentials.apiKey or set LINEAR_API_KEY env var",
      );
    }

    this.client = new LinearClient({ apiKey });
  }

  async destroy(): Promise<void> {
    this.client = null;
  }

  // ── Execute ────────────────────────────────────────────────────────

  async execute(
    action: string,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    this.ensureInitialized();

    switch (action) {
      case "create-issue":
        return this.createIssue(params);
      case "update-issue":
        return this.updateIssue(params);
      case "add-comment":
        return this.addComment(params);
      case "create-project":
        return this.createProject(params);
      case "create-cycle":
        return this.createCycle(params);
      case "create-label":
        return this.createLabel(params);
      case "assign-issue":
        return this.assignIssue(params);
      case "search-issues":
        return this.searchIssues(params);
      case "archive-issue":
        return this.archiveIssueAction(params);
      default:
        throw new Error(`Unknown action: ${action}`);
    }
  }

  // ── Rollback ───────────────────────────────────────────────────────

  async rollback(
    action: string,
    _params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    this.ensureInitialized();

    switch (action) {
      case "create-issue":
        return this.rollbackCreateIssue(result);
      case "update-issue":
        return this.rollbackUpdateIssue(result);
      case "add-comment":
        return this.rollbackAddComment(result);
      case "create-project":
        return this.rollbackCreateProject(result);
      case "create-cycle":
        return this.rollbackCreateCycle(result);
      case "create-label":
        return this.rollbackCreateLabel(result);
      case "assign-issue":
        return this.rollbackAssignIssue(result);
      case "search-issues":
        throw new Error("search-issues is read-only and cannot be rolled back");
      case "archive-issue":
        return this.rollbackArchiveIssue(result);
      default:
        throw new Error(`Unknown action: ${action}`);
    }
  }

  // ── Discover ───────────────────────────────────────────────────────

  async discover(config: PluginConfig): Promise<DiscoveryResult> {
    if (config.credentials || config.options) {
      await this.initialize(config);
    }
    this.ensureInitialized();

    const resources: SanitizedResource[] = [];

    try {
      // List teams
      const teams = await this.client!.teams();

      for (const team of teams.nodes) {
        resources.push({
          id: team.id,
          type: "team",
          name: team.name,
          metadata: {
            key: team.key,
            description: team.description ?? "",
          },
        });
      }

      // List projects
      const projects = await this.client!.projects();

      for (const project of projects.nodes) {
        resources.push({
          id: project.id,
          type: "project",
          name: project.name,
          metadata: {
            state: project.state,
            url: project.url,
          },
        });
      }

      // List cycles
      const cycles = await this.client!.cycles();

      for (const cycle of cycles.nodes) {
        resources.push({
          id: cycle.id,
          type: "cycle",
          name: cycle.name ?? `Cycle ${cycle.number}`,
          metadata: {
            startsAt: cycle.startsAt?.toISOString() ?? "",
            endsAt: cycle.endsAt?.toISOString() ?? "",
          },
        });
      }

      // List labels
      const labels = await this.client!.issueLabels();

      for (const label of labels.nodes) {
        resources.push({
          id: label.id,
          type: "label",
          name: label.name,
          metadata: {
            color: label.color ?? "",
          },
        });
      }
    } catch (err) {
      const error = err as Error;
      if (
        error.message.includes("authentication") ||
        error.message.includes("401") ||
        error.message.includes("403")
      ) {
        throw new Error(
          `Access denied while discovering Linear resources: ${error.message}`,
        );
      }
      // For other errors, return partial results
    }

    return {
      provider: "linear",
      resources,
      scannedAt: new Date(),
    };
  }

  // ── Private action implementations ─────────────────────────────────

  private async createIssue(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const teamId = this.requireString(params, "teamId");
    const title = this.requireString(params, "title");
    const description =
      typeof params.description === "string" ? params.description : undefined;
    const priority =
      typeof params.priority === "number" ? params.priority : undefined;

    try {
      const issuePayload = await this.client!.createIssue({
        teamId,
        title,
        ...(description !== undefined ? { description } : {}),
        ...(priority !== undefined ? { priority } : {}),
      });

      const issue = await issuePayload.issue;

      if (!issue) {
        throw new Error("Linear returned no issue in the response");
      }

      return {
        success: true,
        data: {
          issueId: issue.id,
          identifier: issue.identifier,
          url: issue.url,
        },
        rollbackData: {
          issueId: issue.id,
        },
        metadata: { action: "create-issue" },
      };
    } catch (err) {
      return this.errorResult(err, "create-issue");
    }
  }

  private async updateIssue(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const issueId = this.requireString(params, "issueId");
    const title =
      typeof params.title === "string" ? params.title : undefined;
    const description =
      typeof params.description === "string" ? params.description : undefined;
    const priority =
      typeof params.priority === "number" ? params.priority : undefined;

    try {
      // Fetch current issue state for rollback
      const currentIssue = await this.client!.issue(issueId);

      const previousTitle = currentIssue.title;
      const previousDescription = currentIssue.description ?? "";
      const previousPriority = currentIssue.priority;

      const updates: Record<string, unknown> = {};
      if (title !== undefined) updates.title = title;
      if (description !== undefined) updates.description = description;
      if (priority !== undefined) updates.priority = priority;

      await this.client!.updateIssue(issueId, updates);

      return {
        success: true,
        data: {
          issueId,
          updated: true,
        },
        rollbackData: {
          issueId,
          previousTitle,
          previousDescription,
          previousPriority: String(previousPriority),
        },
        metadata: { action: "update-issue" },
      };
    } catch (err) {
      return this.errorResult(err, "update-issue");
    }
  }

  private async addComment(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const issueId = this.requireString(params, "issueId");
    const body = this.requireString(params, "body");

    try {
      const commentPayload = await this.client!.createComment({
        issueId,
        body,
      });

      const comment = await commentPayload.comment;

      if (!comment) {
        throw new Error("Linear returned no comment in the response");
      }

      return {
        success: true,
        data: {
          commentId: comment.id,
          issueId,
        },
        rollbackData: {
          commentId: comment.id,
        },
        metadata: { action: "add-comment" },
      };
    } catch (err) {
      return this.errorResult(err, "add-comment");
    }
  }

  private async createProject(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const teamIds = params.teamIds as string[];
    if (!Array.isArray(teamIds) || teamIds.length === 0) {
      throw new Error("Missing required parameter: teamIds");
    }
    const name = this.requireString(params, "name");
    const description =
      typeof params.description === "string" ? params.description : undefined;
    const state =
      typeof params.state === "string" ? params.state : undefined;

    try {
      const payload = await this.client!.createProject({
        teamIds,
        name,
        ...(description !== undefined ? { description } : {}),
        ...(state !== undefined ? { state } : {}),
      });

      const project = await payload.project;

      if (!project) {
        throw new Error("Linear returned no project in the response");
      }

      return {
        success: true,
        data: {
          projectId: project.id,
          name: project.name,
          url: project.url,
        },
        rollbackData: {
          projectId: project.id,
        },
        metadata: { action: "create-project" },
      };
    } catch (err) {
      return this.errorResult(err, "create-project");
    }
  }

  private async createCycle(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const teamId = this.requireString(params, "teamId");
    const name = this.requireString(params, "name");
    const startsAtStr = this.requireString(params, "startsAt");
    const endsAtStr = this.requireString(params, "endsAt");

    try {
      const payload = await this.client!.createCycle({
        teamId,
        name,
        startsAt: new Date(startsAtStr),
        endsAt: new Date(endsAtStr),
      });

      const cycle = await payload.cycle;

      if (!cycle) {
        throw new Error("Linear returned no cycle in the response");
      }

      return {
        success: true,
        data: {
          cycleId: cycle.id,
          name: cycle.name,
        },
        rollbackData: {
          cycleId: cycle.id,
        },
        metadata: { action: "create-cycle" },
      };
    } catch (err) {
      return this.errorResult(err, "create-cycle");
    }
  }

  private async createLabel(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const teamId = this.requireString(params, "teamId");
    const name = this.requireString(params, "name");
    const color =
      typeof params.color === "string" ? params.color : undefined;

    try {
      const payload = await this.client!.createIssueLabel({
        teamId,
        name,
        ...(color !== undefined ? { color } : {}),
      });

      const label = await payload.issueLabel;

      if (!label) {
        throw new Error("Linear returned no label in the response");
      }

      return {
        success: true,
        data: {
          labelId: label.id,
          name: label.name,
        },
        rollbackData: {
          labelId: label.id,
        },
        metadata: { action: "create-label" },
      };
    } catch (err) {
      return this.errorResult(err, "create-label");
    }
  }

  private async assignIssue(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const issueId = this.requireString(params, "issueId");
    const assigneeId = this.requireString(params, "assigneeId");

    try {
      // Fetch current assignee for rollback
      const currentIssue = await this.client!.issue(issueId);
      const assignee = await currentIssue.assignee;
      const previousAssigneeId = assignee?.id ?? null;

      await this.client!.updateIssue(issueId, { assigneeId });

      return {
        success: true,
        data: {
          issueId,
          assigneeId,
        },
        rollbackData: {
          issueId,
          previousAssigneeId: previousAssigneeId ?? "",
        },
        metadata: { action: "assign-issue" },
      };
    } catch (err) {
      return this.errorResult(err, "assign-issue");
    }
  }

  private async searchIssues(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const query = this.requireString(params, "query");
    const teamId =
      typeof params.teamId === "string" ? params.teamId : undefined;

    try {
      const searchResult = await this.client!.searchIssues(query, {
        ...(teamId ? { teamId } : {}),
      });

      const issues = searchResult.nodes.map((issue) => ({
        id: issue.id,
        identifier: issue.identifier,
        title: issue.title,
        url: issue.url,
      }));

      return {
        success: true,
        data: {
          issues,
        },
        metadata: { action: "search-issues" },
      };
    } catch (err) {
      return this.errorResult(err, "search-issues");
    }
  }

  private async archiveIssueAction(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const issueId = this.requireString(params, "issueId");

    try {
      await this.client!.archiveIssue(issueId);

      return {
        success: true,
        data: {
          issueId,
          archived: true,
        },
        rollbackData: {
          issueId,
        },
        metadata: { action: "archive-issue" },
      };
    } catch (err) {
      return this.errorResult(err, "archive-issue");
    }
  }

  // ── Rollback implementations ───────────────────────────────────────

  private async rollbackCreateIssue(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const issueId = result.rollbackData?.issueId as string;
    if (!issueId) {
      throw new Error(
        "Cannot rollback create-issue: missing rollbackData (issueId)",
      );
    }

    const client = this.client!;

    return async () => {
      // Archive the issue instead of deleting (Linear preference)
      await client.archiveIssue(issueId);
    };
  }

  private async rollbackUpdateIssue(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const issueId = result.rollbackData?.issueId as string;
    const previousTitle = result.rollbackData?.previousTitle as string;
    const previousDescription = result.rollbackData?.previousDescription as string;
    const previousPriority = result.rollbackData?.previousPriority as string;

    if (!issueId) {
      throw new Error(
        "Cannot rollback update-issue: missing rollbackData (issueId)",
      );
    }

    const client = this.client!;

    return async () => {
      const updates: Record<string, unknown> = {};
      if (previousTitle !== undefined) updates.title = previousTitle;
      if (previousDescription !== undefined) updates.description = previousDescription;
      if (previousPriority !== undefined) updates.priority = Number(previousPriority);

      await client.updateIssue(issueId, updates);
    };
  }

  private async rollbackAddComment(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const commentId = result.rollbackData?.commentId as string;
    if (!commentId) {
      throw new Error(
        "Cannot rollback add-comment: missing rollbackData (commentId)",
      );
    }

    const client = this.client!;

    return async () => {
      await client.deleteComment(commentId);
    };
  }

  private async rollbackCreateProject(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const projectId = result.rollbackData?.projectId as string;
    if (!projectId) {
      throw new Error(
        "Cannot rollback create-project: missing rollbackData (projectId)",
      );
    }

    const client = this.client!;

    return async () => {
      await client.deleteProject(projectId);
    };
  }

  private async rollbackCreateCycle(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const cycleId = result.rollbackData?.cycleId as string;
    if (!cycleId) {
      throw new Error(
        "Cannot rollback create-cycle: missing rollbackData (cycleId)",
      );
    }

    const client = this.client!;

    return async () => {
      await client.archiveCycle(cycleId);
    };
  }

  private async rollbackCreateLabel(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const labelId = result.rollbackData?.labelId as string;
    if (!labelId) {
      throw new Error(
        "Cannot rollback create-label: missing rollbackData (labelId)",
      );
    }

    const client = this.client!;

    return async () => {
      await client.deleteIssueLabel(labelId);
    };
  }

  private async rollbackAssignIssue(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const issueId = result.rollbackData?.issueId as string;
    const previousAssigneeId = result.rollbackData?.previousAssigneeId as string;

    if (!issueId) {
      throw new Error(
        "Cannot rollback assign-issue: missing rollbackData (issueId)",
      );
    }

    const client = this.client!;

    return async () => {
      // If previousAssigneeId is empty string, unassign by setting to null
      const assigneeId = previousAssigneeId || null;
      await client.updateIssue(issueId, { assigneeId });
    };
  }

  private async rollbackArchiveIssue(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const issueId = result.rollbackData?.issueId as string;
    if (!issueId) {
      throw new Error(
        "Cannot rollback archive-issue: missing rollbackData (issueId)",
      );
    }

    const client = this.client!;

    return async () => {
      await client.unarchiveIssue(issueId);
    };
  }

  // ── Helpers ────────────────────────────────────────────────────────

  private ensureInitialized(): void {
    if (!this.client) {
      throw new Error(
        "LinearPlugin is not initialized. Call initialize() before using the plugin.",
      );
    }
  }

  private requireString(params: Record<string, unknown>, key: string): string {
    const value = params[key];
    if (typeof value !== "string" || value.length === 0) {
      throw new Error(`Missing required parameter: ${key}`);
    }
    return value;
  }

  private errorResult(err: unknown, action: string): ActionResult {
    const error = err as Error;
    const message = error.message ?? String(err);

    if (
      message.includes("authentication") ||
      message.includes("401") ||
      message.includes("Unauthorized")
    ) {
      return {
        success: false,
        data: {
          error: "Unauthorized",
          message: `Authentication failed while executing ${action}: ${message}`,
        },
      };
    }

    if (message.includes("403") || message.includes("Forbidden")) {
      return {
        success: false,
        data: {
          error: "Forbidden",
          message: `Insufficient permissions for ${action}: ${message}`,
        },
      };
    }

    if (message.includes("not found") || message.includes("404")) {
      return {
        success: false,
        data: {
          error: "NotFound",
          message: `Resource not found while executing ${action}: ${message}`,
        },
      };
    }

    return {
      success: false,
      data: {
        error: "LinearError",
        message: `Error executing ${action}: ${message}`,
      },
    };
  }
}
