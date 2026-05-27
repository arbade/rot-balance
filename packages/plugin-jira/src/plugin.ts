import { Version3Client, AgileClient } from "jira.js";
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
  description: "Create a new Jira issue",
  inputSchema: {
    type: "object",
    properties: {
      projectKey: { type: "string", description: "Project key (e.g. PROJ)" },
      summary: { type: "string", description: "Issue summary" },
      issueType: { type: "string", description: "Issue type (e.g. Task, Bug, Story)" },
      description: { type: "string", description: "Optional issue description" },
    },
    required: ["projectKey", "summary", "issueType"],
  },
  outputSchema: {
    type: "object",
    properties: {
      issueId: { type: "string" },
      issueKey: { type: "string" },
      url: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_UPDATE_ISSUE: ActionDefinition = {
  name: "update-issue",
  description: "Update an existing Jira issue",
  inputSchema: {
    type: "object",
    properties: {
      issueKey: { type: "string", description: "Issue key (e.g. PROJ-123)" },
      summary: { type: "string", description: "New summary" },
      description: { type: "string", description: "New description" },
    },
    required: ["issueKey"],
  },
  outputSchema: {
    type: "object",
    properties: {
      issueKey: { type: "string" },
      updated: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_TRANSITION_ISSUE: ActionDefinition = {
  name: "transition-issue",
  description: "Transition a Jira issue to a new status",
  inputSchema: {
    type: "object",
    properties: {
      issueKey: { type: "string", description: "Issue key (e.g. PROJ-123)" },
      transitionId: { type: "string", description: "Transition ID to apply" },
    },
    required: ["issueKey", "transitionId"],
  },
  outputSchema: {
    type: "object",
    properties: {
      issueKey: { type: "string" },
      transitioned: { type: "boolean" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_ADD_COMMENT: ActionDefinition = {
  name: "add-comment",
  description: "Add a comment to a Jira issue",
  inputSchema: {
    type: "object",
    properties: {
      issueKey: { type: "string", description: "Issue key (e.g. PROJ-123)" },
      body: { type: "string", description: "Comment body text" },
    },
    required: ["issueKey", "body"],
  },
  outputSchema: {
    type: "object",
    properties: {
      commentId: { type: "string" },
      issueKey: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_SEARCH_ISSUES: ActionDefinition = {
  name: "search-issues",
  description: "Search for Jira issues using JQL",
  inputSchema: {
    type: "object",
    properties: {
      jql: { type: "string", description: "JQL query string" },
      maxResults: { type: "number", description: "Maximum results to return (default 50)" },
      fields: {
        type: "array",
        items: { type: "string" },
        description: "Fields to include in results",
      },
    },
    required: ["jql"],
  },
  outputSchema: {
    type: "object",
    properties: {
      total: { type: "number" },
      issues: {
        type: "array",
        items: {
          type: "object",
          properties: {
            key: { type: "string" },
            fields: { type: "object" },
          },
        },
      },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

const ACTION_CREATE_SPRINT: ActionDefinition = {
  name: "create-sprint",
  description: "Create a new sprint on a board",
  inputSchema: {
    type: "object",
    properties: {
      boardId: { type: "number", description: "Board ID to create the sprint on" },
      name: { type: "string", description: "Sprint name" },
      startDate: { type: "string", description: "Sprint start date (ISO 8601)" },
      endDate: { type: "string", description: "Sprint end date (ISO 8601)" },
      goal: { type: "string", description: "Sprint goal" },
    },
    required: ["boardId", "name"],
  },
  outputSchema: {
    type: "object",
    properties: {
      sprintId: { type: "number" },
      name: { type: "string" },
      state: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_MOVE_TO_SPRINT: ActionDefinition = {
  name: "move-to-sprint",
  description: "Move issues to a sprint",
  inputSchema: {
    type: "object",
    properties: {
      sprintId: { type: "number", description: "Target sprint ID" },
      issueKeys: {
        type: "array",
        items: { type: "string" },
        description: "Issue keys to move",
      },
    },
    required: ["sprintId", "issueKeys"],
  },
  outputSchema: {
    type: "object",
    properties: {
      sprintId: { type: "number" },
      movedIssues: { type: "array", items: { type: "string" } },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_MOVE_TO_EPIC: ActionDefinition = {
  name: "move-to-epic",
  description: "Move issues to an epic",
  inputSchema: {
    type: "object",
    properties: {
      epicKey: { type: "string", description: "Epic issue key (e.g. PROJ-100)" },
      issueKeys: {
        type: "array",
        items: { type: "string" },
        description: "Issue keys to move to the epic",
      },
    },
    required: ["epicKey", "issueKeys"],
  },
  outputSchema: {
    type: "object",
    properties: {
      epicKey: { type: "string" },
      movedIssues: { type: "array", items: { type: "string" } },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_ASSIGN_ISSUE: ActionDefinition = {
  name: "assign-issue",
  description: "Assign an issue to a user",
  inputSchema: {
    type: "object",
    properties: {
      issueKey: { type: "string", description: "Issue key (e.g. PROJ-123)" },
      accountId: { type: "string", description: "Atlassian account ID of the assignee" },
    },
    required: ["issueKey", "accountId"],
  },
  outputSchema: {
    type: "object",
    properties: {
      issueKey: { type: "string" },
      assigned: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_ADD_WATCHER: ActionDefinition = {
  name: "add-watcher",
  description: "Add a watcher to a Jira issue",
  inputSchema: {
    type: "object",
    properties: {
      issueKey: { type: "string", description: "Issue key (e.g. PROJ-123)" },
      accountId: { type: "string", description: "Atlassian account ID of the watcher" },
    },
    required: ["issueKey", "accountId"],
  },
  outputSchema: {
    type: "object",
    properties: {
      issueKey: { type: "string" },
      watcherAdded: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

// ── Plugin ─────────────────────────────────────────────────────────

export class JiraPlugin implements Plugin {
  readonly name = "jira";
  readonly version = "0.2.0";
  readonly description =
    "Jira plugin — manage issues, sprints, epics, and assignments with transactional rollback";

  readonly actions: Record<string, ActionDefinition> = {
    "create-issue": ACTION_CREATE_ISSUE,
    "update-issue": ACTION_UPDATE_ISSUE,
    "transition-issue": ACTION_TRANSITION_ISSUE,
    "add-comment": ACTION_ADD_COMMENT,
    "search-issues": ACTION_SEARCH_ISSUES,
    "create-sprint": ACTION_CREATE_SPRINT,
    "move-to-sprint": ACTION_MOVE_TO_SPRINT,
    "move-to-epic": ACTION_MOVE_TO_EPIC,
    "assign-issue": ACTION_ASSIGN_ISSUE,
    "add-watcher": ACTION_ADD_WATCHER,
  };

  private client: Version3Client | null = null;
  private agileClient: AgileClient | null = null;
  private host: string | null = null;

  // ── Lifecycle ──────────────────────────────────────────────────────

  async initialize(config: PluginConfig): Promise<void> {
    const host = config.credentials?.host ?? process.env.JIRA_HOST;
    const email = config.credentials?.email ?? process.env.JIRA_EMAIL;
    const apiToken = config.credentials?.apiToken ?? process.env.JIRA_API_TOKEN;

    if (!host || !email || !apiToken) {
      throw new Error(
        "Jira credentials are required — provide host, email, and apiToken via credentials or JIRA_HOST, JIRA_EMAIL, JIRA_API_TOKEN env vars",
      );
    }

    this.host = host;

    const authConfig = {
      host,
      authentication: {
        basic: {
          email,
          apiToken,
        },
      },
    };

    this.client = new Version3Client(authConfig);
    this.agileClient = new AgileClient(authConfig);
  }

  async destroy(): Promise<void> {
    this.client = null;
    this.agileClient = null;
    this.host = null;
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
      case "transition-issue":
        return this.transitionIssue(params);
      case "add-comment":
        return this.addComment(params);
      case "search-issues":
        return this.searchIssues(params);
      case "create-sprint":
        return this.createSprint(params);
      case "move-to-sprint":
        return this.moveToSprint(params);
      case "move-to-epic":
        return this.moveToEpic(params);
      case "assign-issue":
        return this.assignIssue(params);
      case "add-watcher":
        return this.addWatcher(params);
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
      case "transition-issue":
        return this.rollbackTransitionIssue(result);
      case "add-comment":
        return this.rollbackAddComment(result);
      case "search-issues":
        throw new Error("search-issues is read-only and cannot be rolled back");
      case "create-sprint":
        return this.rollbackCreateSprint(result);
      case "move-to-sprint":
        return this.rollbackMoveToSprint(result);
      case "move-to-epic":
        return this.rollbackMoveToEpic(result);
      case "assign-issue":
        return this.rollbackAssignIssue(result);
      case "add-watcher":
        return this.rollbackAddWatcher(result);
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
      // List projects using search
      const projectsResponse = await this.client!.projects.searchProjects();
      const projects = projectsResponse.values ?? [];

      for (const project of projects) {
        resources.push({
          id: project.id ?? "",
          type: "project",
          name: project.name ?? "",
          metadata: {
            key: project.key ?? "",
            projectTypeKey: project.projectTypeKey ?? "",
          },
        });
      }

      // List boards from the Agile client
      try {
        const boardsResponse = await this.agileClient!.board.getAllBoards();
        const boards = boardsResponse.values ?? [];

        for (const board of boards) {
          resources.push({
            id: String(board.id ?? ""),
            type: "board",
            name: board.name ?? "",
            metadata: {
              type: board.type ?? "",
            },
          });

          // Scan sprints per board
          try {
            const sprintsResponse = await this.agileClient!.board.getAllSprints({
              boardId: board.id!,
            });
            const sprints = sprintsResponse.values ?? [];

            for (const sprint of sprints) {
              resources.push({
                id: String(sprint.id ?? ""),
                type: "sprint",
                name: sprint.name ?? "",
                metadata: {
                  state: sprint.state ?? "",
                  boardId: String(board.id ?? ""),
                },
              });
            }
          } catch {
            // Sprint API may not be available for this board — continue
          }
        }
      } catch {
        // Agile API may not be available — continue without boards
      }

      // Scan epics via JQL
      try {
        const epicsResponse = await this.client!.issueSearch.searchForIssuesUsingJql({
          jql: "issuetype = Epic",
          maxResults: 100,
          fields: ["summary", "status"],
        });
        const epics = epicsResponse.issues ?? [];

        for (const epic of epics) {
          resources.push({
            id: epic.id ?? "",
            type: "epic",
            name: epic.fields?.summary ?? "",
            metadata: {
              key: epic.key ?? "",
              status: epic.fields?.status?.name ?? "",
            },
          });
        }
      } catch {
        // JQL search may fail — continue without epics
      }
    } catch (err) {
      const error = err as Error & { status?: number };
      if (error.status === 401 || error.status === 403) {
        throw new Error(
          `Access denied while discovering Jira resources: ${error.message}`,
        );
      }
      // For other errors, return partial results
    }

    return {
      provider: "jira",
      resources,
      scannedAt: new Date(),
    };
  }

  // ── Private action implementations ─────────────────────────────────

  private async createIssue(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const projectKey = this.requireString(params, "projectKey");
    const summary = this.requireString(params, "summary");
    const issueType = this.requireString(params, "issueType");
    const description =
      typeof params.description === "string" ? params.description : undefined;

    try {
      const issue = await this.client!.issues.createIssue({
        fields: {
          project: { key: projectKey },
          summary,
          issuetype: { name: issueType },
          ...(description ? { description } : {}),
        },
      });

      return {
        success: true,
        data: {
          issueId: issue.id ?? "",
          issueKey: issue.key ?? "",
          url: `${this.host}/browse/${issue.key}`,
        },
        rollbackData: {
          issueKey: issue.key ?? "",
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
    const issueKey = this.requireString(params, "issueKey");
    const summary =
      typeof params.summary === "string" ? params.summary : undefined;
    const description =
      typeof params.description === "string" ? params.description : undefined;

    try {
      // Fetch current issue state for rollback
      const currentIssue = await this.client!.issues.getIssue({
        issueIdOrKey: issueKey,
      });

      const previousSummary = currentIssue.fields?.summary ?? "";
      const previousDescription = currentIssue.fields?.description ?? "";

      const fields: Record<string, unknown> = {};
      if (summary !== undefined) fields.summary = summary;
      if (description !== undefined) fields.description = description;

      await this.client!.issues.editIssue({
        issueIdOrKey: issueKey,
        fields,
      });

      return {
        success: true,
        data: {
          issueKey,
          updated: true,
        },
        rollbackData: {
          issueKey,
          previousSummary,
          previousDescription,
        },
        metadata: { action: "update-issue" },
      };
    } catch (err) {
      return this.errorResult(err, "update-issue");
    }
  }

  private async transitionIssue(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const issueKey = this.requireString(params, "issueKey");
    const transitionId = this.requireString(params, "transitionId");

    try {
      // Fetch current status for rollback
      const currentIssue = await this.client!.issues.getIssue({
        issueIdOrKey: issueKey,
      });

      const previousStatusId = currentIssue.fields?.status?.id ?? "";
      const previousStatusName = currentIssue.fields?.status?.name ?? "";

      await this.client!.issues.doTransition({
        issueIdOrKey: issueKey,
        transition: { id: transitionId },
      });

      return {
        success: true,
        data: {
          issueKey,
          transitioned: true,
        },
        rollbackData: {
          issueKey,
          previousStatusId,
          previousStatusName,
        },
        metadata: { action: "transition-issue" },
      };
    } catch (err) {
      return this.errorResult(err, "transition-issue");
    }
  }

  private async addComment(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const issueKey = this.requireString(params, "issueKey");
    const body = this.requireString(params, "body");

    try {
      const comment = await this.client!.issueComments.addComment({
        issueIdOrKey: issueKey,
        comment: body,
      });

      return {
        success: true,
        data: {
          commentId: comment.id ?? "",
          issueKey,
        },
        rollbackData: {
          issueKey,
          commentId: comment.id ?? "",
        },
        metadata: { action: "add-comment" },
      };
    } catch (err) {
      return this.errorResult(err, "add-comment");
    }
  }

  private async searchIssues(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const jql = this.requireString(params, "jql");
    const maxResults =
      typeof params.maxResults === "number" ? params.maxResults : 50;
    const fields = Array.isArray(params.fields)
      ? (params.fields as string[])
      : undefined;

    try {
      const response = await this.client!.issueSearch.searchForIssuesUsingJql({
        jql,
        maxResults,
        ...(fields ? { fields } : {}),
      });

      const issues = (response.issues ?? []).map((issue) => ({
        key: issue.key ?? "",
        fields: issue.fields ?? {},
      }));

      return {
        success: true,
        data: {
          total: response.total ?? 0,
          issues,
        },
        metadata: { action: "search-issues" },
      };
    } catch (err) {
      return this.errorResult(err, "search-issues");
    }
  }

  private async createSprint(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const boardId = this.requireNumber(params, "boardId");
    const name = this.requireString(params, "name");
    const startDate =
      typeof params.startDate === "string" ? params.startDate : undefined;
    const endDate =
      typeof params.endDate === "string" ? params.endDate : undefined;
    const goal =
      typeof params.goal === "string" ? params.goal : undefined;

    try {
      const sprint = await this.agileClient!.sprint.createSprint({
        name,
        originBoardId: boardId,
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
        ...(goal ? { goal } : {}),
      });

      return {
        success: true,
        data: {
          sprintId: sprint.id ?? 0,
          name: sprint.name ?? "",
          state: sprint.state ?? "",
        },
        rollbackData: {
          sprintId: String(sprint.id ?? ""),
        },
        metadata: { action: "create-sprint" },
      };
    } catch (err) {
      return this.errorResult(err, "create-sprint");
    }
  }

  private async moveToSprint(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const sprintId = this.requireNumber(params, "sprintId");
    const issueKeys = this.requireStringArray(params, "issueKeys");

    try {
      // Store previous sprint IDs for each issue (for rollback)
      const previousSprints: Record<string, string> = {};
      for (const issueKey of issueKeys) {
        try {
          const issue = await this.client!.issues.getIssue({
            issueIdOrKey: issueKey,
          });
          // Sprint info is in the sprint custom field — extract from fields
          const sprintField = issue.fields?.sprint;
          if (sprintField && typeof sprintField === "object" && "id" in sprintField) {
            previousSprints[issueKey] = String(
              (sprintField as { id: number }).id,
            );
          }
        } catch {
          // If we can't fetch the issue's current sprint, continue
        }
      }

      await this.agileClient!.sprint.moveIssuesToSprintAndRank({
        sprintId,
        issues: issueKeys,
      });

      return {
        success: true,
        data: {
          sprintId,
          movedIssues: issueKeys,
        },
        rollbackData: {
          sprintId: String(sprintId),
          issueKeys,
          previousSprints,
        },
        metadata: { action: "move-to-sprint" },
      };
    } catch (err) {
      return this.errorResult(err, "move-to-sprint");
    }
  }

  private async moveToEpic(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const epicKey = this.requireString(params, "epicKey");
    const issueKeys = this.requireStringArray(params, "issueKeys");

    try {
      // Store previous epic links for rollback
      const previousEpics: Record<string, string> = {};
      for (const issueKey of issueKeys) {
        try {
          const issue = await this.client!.issues.getIssue({
            issueIdOrKey: issueKey,
          });
          const epicLink = issue.fields?.epic;
          if (epicLink && typeof epicLink === "object" && "key" in epicLink) {
            previousEpics[issueKey] = String(
              (epicLink as { key: string }).key,
            );
          }
        } catch {
          // If we can't fetch, continue
        }
      }

      // Move each issue to the epic by setting the parent field
      for (const issueKey of issueKeys) {
        await this.client!.issues.editIssue({
          issueIdOrKey: issueKey,
          fields: {
            parent: { key: epicKey },
          },
        });
      }

      return {
        success: true,
        data: {
          epicKey,
          movedIssues: issueKeys,
        },
        rollbackData: {
          epicKey,
          issueKeys,
          previousEpics,
        },
        metadata: { action: "move-to-epic" },
      };
    } catch (err) {
      return this.errorResult(err, "move-to-epic");
    }
  }

  private async assignIssue(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const issueKey = this.requireString(params, "issueKey");
    const accountId = this.requireString(params, "accountId");

    try {
      // Fetch current assignee for rollback
      const currentIssue = await this.client!.issues.getIssue({
        issueIdOrKey: issueKey,
      });
      const previousAccountId =
        currentIssue.fields?.assignee?.accountId ?? null;

      await this.client!.issues.assignIssue({
        issueIdOrKey: issueKey,
        accountId,
      });

      return {
        success: true,
        data: {
          issueKey,
          assigned: true,
        },
        rollbackData: {
          issueKey,
          previousAccountId: previousAccountId ?? "",
        },
        metadata: { action: "assign-issue" },
      };
    } catch (err) {
      return this.errorResult(err, "assign-issue");
    }
  }

  private async addWatcher(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const issueKey = this.requireString(params, "issueKey");
    const accountId = this.requireString(params, "accountId");

    try {
      await this.client!.issueWatchers.addWatcher({
        issueIdOrKey: issueKey,
        accountId,
      });

      return {
        success: true,
        data: {
          issueKey,
          watcherAdded: true,
        },
        rollbackData: {
          issueKey,
          accountId,
        },
        metadata: { action: "add-watcher" },
      };
    } catch (err) {
      return this.errorResult(err, "add-watcher");
    }
  }

  // ── Rollback implementations ───────────────────────────────────────

  private async rollbackCreateIssue(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const issueKey = result.rollbackData?.issueKey as string;
    if (!issueKey) {
      throw new Error(
        "Cannot rollback create-issue: missing rollbackData (issueKey)",
      );
    }

    const client = this.client!;

    return async () => {
      await client.issues.deleteIssue({ issueIdOrKey: issueKey });
    };
  }

  private async rollbackUpdateIssue(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const issueKey = result.rollbackData?.issueKey as string;
    const previousSummary = result.rollbackData?.previousSummary as string;
    const previousDescription = result.rollbackData?.previousDescription as string;

    if (!issueKey) {
      throw new Error(
        "Cannot rollback update-issue: missing rollbackData (issueKey)",
      );
    }

    const client = this.client!;

    return async () => {
      const fields: Record<string, unknown> = {};
      if (previousSummary !== undefined) fields.summary = previousSummary;
      if (previousDescription !== undefined) fields.description = previousDescription;

      await client.issues.editIssue({
        issueIdOrKey: issueKey,
        fields,
      });
    };
  }

  private async rollbackTransitionIssue(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const issueKey = result.rollbackData?.issueKey as string;
    const previousStatusId = result.rollbackData?.previousStatusId as string;

    if (!issueKey || !previousStatusId) {
      throw new Error(
        "Cannot rollback transition-issue: missing rollbackData (issueKey or previousStatusId)",
      );
    }

    const client = this.client!;

    return async () => {
      // Find the transition that leads back to the previous status
      const transitions = await client.issues.getTransitions({
        issueIdOrKey: issueKey,
      });

      const backTransition = transitions.transitions?.find(
        (t) => t.to?.id === previousStatusId,
      );

      if (!backTransition) {
        throw new Error(
          `Cannot find a transition back to status ${previousStatusId} for issue ${issueKey}`,
        );
      }

      await client.issues.doTransition({
        issueIdOrKey: issueKey,
        transition: { id: backTransition.id! },
      });
    };
  }

  private async rollbackAddComment(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const issueKey = result.rollbackData?.issueKey as string;
    const commentId = result.rollbackData?.commentId as string;

    if (!issueKey || !commentId) {
      throw new Error(
        "Cannot rollback add-comment: missing rollbackData (issueKey or commentId)",
      );
    }

    const client = this.client!;

    return async () => {
      await client.issueComments.deleteComment({
        issueIdOrKey: issueKey,
        id: commentId,
      });
    };
  }

  private async rollbackCreateSprint(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const sprintId = result.rollbackData?.sprintId as string;
    if (!sprintId) {
      throw new Error(
        "Cannot rollback create-sprint: missing rollbackData (sprintId)",
      );
    }

    const agileClient = this.agileClient!;

    return async () => {
      await agileClient.sprint.deleteSprint({ sprintId: Number(sprintId) });
    };
  }

  private async rollbackMoveToSprint(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const issueKeys = result.rollbackData?.issueKeys as string[];
    const previousSprints = result.rollbackData?.previousSprints as Record<
      string,
      string
    >;

    if (!issueKeys || !previousSprints) {
      throw new Error(
        "Cannot rollback move-to-sprint: missing rollbackData (issueKeys or previousSprints)",
      );
    }

    const agileClient = this.agileClient!;

    return async () => {
      // Group issues by their previous sprint
      const sprintGroups: Record<string, string[]> = {};
      for (const issueKey of issueKeys) {
        const prevSprintId = previousSprints[issueKey];
        if (prevSprintId) {
          if (!sprintGroups[prevSprintId]) {
            sprintGroups[prevSprintId] = [];
          }
          sprintGroups[prevSprintId].push(issueKey);
        }
      }

      for (const [prevSprintId, issues] of Object.entries(sprintGroups)) {
        await agileClient.sprint.moveIssuesToSprintAndRank({
          sprintId: Number(prevSprintId),
          issues,
        });
      }
    };
  }

  private async rollbackMoveToEpic(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const issueKeys = result.rollbackData?.issueKeys as string[];
    const previousEpics = result.rollbackData?.previousEpics as Record<
      string,
      string
    >;

    if (!issueKeys || !previousEpics) {
      throw new Error(
        "Cannot rollback move-to-epic: missing rollbackData (issueKeys or previousEpics)",
      );
    }

    const client = this.client!;

    return async () => {
      for (const issueKey of issueKeys) {
        const prevEpicKey = previousEpics[issueKey];
        if (prevEpicKey) {
          await client.issues.editIssue({
            issueIdOrKey: issueKey,
            fields: {
              parent: { key: prevEpicKey },
            },
          });
        }
      }
    };
  }

  private async rollbackAssignIssue(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const issueKey = result.rollbackData?.issueKey as string;
    const previousAccountId = result.rollbackData?.previousAccountId as string;

    if (!issueKey) {
      throw new Error(
        "Cannot rollback assign-issue: missing rollbackData (issueKey)",
      );
    }

    const client = this.client!;

    return async () => {
      await client.issues.assignIssue({
        issueIdOrKey: issueKey,
        accountId: previousAccountId || null,
      });
    };
  }

  private async rollbackAddWatcher(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const issueKey = result.rollbackData?.issueKey as string;
    const accountId = result.rollbackData?.accountId as string;

    if (!issueKey || !accountId) {
      throw new Error(
        "Cannot rollback add-watcher: missing rollbackData (issueKey or accountId)",
      );
    }

    const client = this.client!;

    return async () => {
      await client.issueWatchers.removeWatcher({
        issueIdOrKey: issueKey,
        accountId,
      });
    };
  }

  // ── Helpers ────────────────────────────────────────────────────────

  private ensureInitialized(): void {
    if (!this.client) {
      throw new Error(
        "JiraPlugin is not initialized. Call initialize() before using the plugin.",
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

  private requireNumber(params: Record<string, unknown>, key: string): number {
    const value = params[key];
    if (typeof value !== "number" || isNaN(value)) {
      throw new Error(`Missing required parameter: ${key}`);
    }
    return value;
  }

  private requireStringArray(
    params: Record<string, unknown>,
    key: string,
  ): string[] {
    const value = params[key];
    if (!Array.isArray(value) || value.length === 0) {
      throw new Error(`Missing required parameter: ${key}`);
    }
    return value as string[];
  }

  private errorResult(err: unknown, action: string): ActionResult {
    const error = err as Error & { status?: number };
    const message = error.message ?? String(err);
    const status = error.status;

    if (status === 401) {
      return {
        success: false,
        data: {
          error: "Unauthorized",
          message: `Authentication failed while executing ${action}: ${message}`,
        },
      };
    }

    if (status === 403) {
      return {
        success: false,
        data: {
          error: "Forbidden",
          message: `Insufficient permissions for ${action}: ${message}`,
        },
      };
    }

    if (status === 404) {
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
        error: "JiraError",
        message: `Error executing ${action}: ${message}`,
      },
    };
  }
}
