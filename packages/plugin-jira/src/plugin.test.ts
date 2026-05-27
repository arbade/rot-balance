import { describe, it, expect, vi, beforeEach } from "vitest";
import { JiraPlugin } from "./plugin.js";

// ── Mock jira.js ────────────────────────────────────────────────────

const mockCreateIssue = vi.fn();
const mockEditIssue = vi.fn();
const mockDeleteIssue = vi.fn();
const mockGetIssue = vi.fn();
const mockDoTransition = vi.fn();
const mockGetTransitions = vi.fn();
const mockAddComment = vi.fn();
const mockDeleteComment = vi.fn();
const mockSearchProjects = vi.fn();
const mockGetAllBoards = vi.fn();
const mockSearchForIssuesUsingJql = vi.fn();
const mockCreateSprint = vi.fn();
const mockDeleteSprint = vi.fn();
const mockMoveIssuesToSprintAndRank = vi.fn();
const mockAssignIssue = vi.fn();
const mockAddWatcher = vi.fn();
const mockRemoveWatcher = vi.fn();
const mockGetAllSprints = vi.fn();

vi.mock("jira.js", () => ({
  Version3Client: vi.fn().mockImplementation(() => ({
    issues: {
      createIssue: mockCreateIssue,
      editIssue: mockEditIssue,
      deleteIssue: mockDeleteIssue,
      getIssue: mockGetIssue,
      doTransition: mockDoTransition,
      getTransitions: mockGetTransitions,
      assignIssue: mockAssignIssue,
    },
    issueComments: {
      addComment: mockAddComment,
      deleteComment: mockDeleteComment,
    },
    issueSearch: {
      searchForIssuesUsingJql: mockSearchForIssuesUsingJql,
    },
    issueWatchers: {
      addWatcher: mockAddWatcher,
      removeWatcher: mockRemoveWatcher,
    },
    projects: {
      searchProjects: mockSearchProjects,
    },
  })),
  AgileClient: vi.fn().mockImplementation(() => ({
    board: {
      getAllBoards: mockGetAllBoards,
      getAllSprints: mockGetAllSprints,
    },
    sprint: {
      createSprint: mockCreateSprint,
      deleteSprint: mockDeleteSprint,
      moveIssuesToSprintAndRank: mockMoveIssuesToSprintAndRank,
    },
  })),
}));

// ── Helpers ──────────────────────────────────────────────────────────

const defaultCredentials = {
  credentials: {
    host: "https://example.atlassian.net",
    email: "user@example.com",
    apiToken: "token",
  },
};

async function initPlugin(): Promise<JiraPlugin> {
  const plugin = new JiraPlugin();
  await plugin.initialize(defaultCredentials);
  return plugin;
}

// ── Tests ─────────────────────────────────────────────────────────

describe("JiraPlugin", () => {
  let plugin: JiraPlugin;

  beforeEach(() => {
    vi.clearAllMocks();
    plugin = new JiraPlugin();
  });

  // ── Metadata ────────────────────────────────────────────────────

  it("has correct name, version, and description", () => {
    expect(plugin.name).toBe("jira");
    expect(plugin.version).toBe("0.2.0");
    expect(plugin.description).toContain("Jira plugin");
  });

  it("has all 10 actions", () => {
    expect(Object.keys(plugin.actions).sort()).toEqual([
      "add-comment",
      "add-watcher",
      "assign-issue",
      "create-issue",
      "create-sprint",
      "move-to-epic",
      "move-to-sprint",
      "search-issues",
      "transition-issue",
      "update-issue",
    ]);
  });

  it("marks search-issues as not reversible", () => {
    expect(plugin.actions["search-issues"].reversible).toBe(false);
  });

  it("marks all non-search actions as reversible", () => {
    for (const [name, action] of Object.entries(plugin.actions)) {
      if (name !== "search-issues") {
        expect(action.reversible).toBe(true);
      }
    }
  });

  it("each action has complete inputSchema and outputSchema", () => {
    for (const action of Object.values(plugin.actions)) {
      expect(action.inputSchema).toBeDefined();
      expect(action.outputSchema).toBeDefined();
      expect(action.inputSchema.type).toBe("object");
      expect(action.outputSchema.type).toBe("object");
    }
  });

  // ── initialize() ───────────────────────────────────────────────

  it("initialize() creates Jira client with credentials", async () => {
    await plugin.initialize(defaultCredentials);

    mockCreateIssue.mockResolvedValueOnce({
      id: "10001",
      key: "PROJ-1",
    });

    const result = await plugin.execute("create-issue", {
      projectKey: "PROJ",
      summary: "Test issue",
      issueType: "Task",
    });
    expect(result.success).toBe(true);
  });

  it("initialize() uses env vars as fallback", async () => {
    const origHost = process.env.JIRA_HOST;
    const origEmail = process.env.JIRA_EMAIL;
    const origToken = process.env.JIRA_API_TOKEN;

    process.env.JIRA_HOST = "https://env.atlassian.net";
    process.env.JIRA_EMAIL = "env@example.com";
    process.env.JIRA_API_TOKEN = "env-token";

    try {
      await plugin.initialize({});

      mockCreateIssue.mockResolvedValueOnce({
        id: "10001",
        key: "PROJ-1",
      });

      const result = await plugin.execute("create-issue", {
        projectKey: "PROJ",
        summary: "Test",
        issueType: "Task",
      });
      expect(result.success).toBe(true);
    } finally {
      if (origHost === undefined) delete process.env.JIRA_HOST;
      else process.env.JIRA_HOST = origHost;
      if (origEmail === undefined) delete process.env.JIRA_EMAIL;
      else process.env.JIRA_EMAIL = origEmail;
      if (origToken === undefined) delete process.env.JIRA_API_TOKEN;
      else process.env.JIRA_API_TOKEN = origToken;
    }
  });

  it("throws when credentials are missing", async () => {
    const origHost = process.env.JIRA_HOST;
    const origEmail = process.env.JIRA_EMAIL;
    const origToken = process.env.JIRA_API_TOKEN;

    delete process.env.JIRA_HOST;
    delete process.env.JIRA_EMAIL;
    delete process.env.JIRA_API_TOKEN;

    try {
      await expect(plugin.initialize({})).rejects.toThrow(
        "Jira credentials are required",
      );
    } finally {
      if (origHost !== undefined) process.env.JIRA_HOST = origHost;
      if (origEmail !== undefined) process.env.JIRA_EMAIL = origEmail;
      if (origToken !== undefined) process.env.JIRA_API_TOKEN = origToken;
    }
  });

  it("throws if not initialized", async () => {
    await expect(
      plugin.execute("create-issue", {
        projectKey: "PROJ",
        summary: "Test",
        issueType: "Task",
      }),
    ).rejects.toThrow("not initialized");
  });

  // ── create-issue ──────────────────────────────────────────────

  it("create-issue returns issueKey and url", async () => {
    plugin = await initPlugin();

    mockCreateIssue.mockResolvedValueOnce({
      id: "10001",
      key: "PROJ-42",
    });

    const result = await plugin.execute("create-issue", {
      projectKey: "PROJ",
      summary: "Fix the bug",
      issueType: "Bug",
      description: "A detailed description",
    });

    expect(result.success).toBe(true);
    expect(result.data.issueKey).toBe("PROJ-42");
    expect(result.data.url).toContain("PROJ-42");
    expect(result.rollbackData?.issueKey).toBe("PROJ-42");
  });

  // ── update-issue ──────────────────────────────────────────────

  it("update-issue stores previous state for rollback", async () => {
    plugin = await initPlugin();

    mockGetIssue.mockResolvedValueOnce({
      fields: {
        summary: "Old Summary",
        description: "Old Description",
      },
    });
    mockEditIssue.mockResolvedValueOnce({});

    const result = await plugin.execute("update-issue", {
      issueKey: "PROJ-42",
      summary: "New Summary",
    });

    expect(result.success).toBe(true);
    expect(result.data.updated).toBe(true);
    expect(result.rollbackData?.previousSummary).toBe("Old Summary");
    expect(result.rollbackData?.previousDescription).toBe("Old Description");
  });

  // ── transition-issue ──────────────────────────────────────────

  it("transition-issue stores previous status for rollback", async () => {
    plugin = await initPlugin();

    mockGetIssue.mockResolvedValueOnce({
      fields: {
        status: { id: "1", name: "To Do" },
      },
    });
    mockDoTransition.mockResolvedValueOnce({});

    const result = await plugin.execute("transition-issue", {
      issueKey: "PROJ-42",
      transitionId: "31",
    });

    expect(result.success).toBe(true);
    expect(result.data.transitioned).toBe(true);
    expect(result.rollbackData?.previousStatusId).toBe("1");
    expect(result.rollbackData?.previousStatusName).toBe("To Do");
  });

  // ── add-comment ───────────────────────────────────────────────

  it("add-comment returns commentId", async () => {
    plugin = await initPlugin();

    mockAddComment.mockResolvedValueOnce({
      id: "comment-789",
    });

    const result = await plugin.execute("add-comment", {
      issueKey: "PROJ-42",
      body: "This is a comment",
    });

    expect(result.success).toBe(true);
    expect(result.data.commentId).toBe("comment-789");
    expect(result.rollbackData?.commentId).toBe("comment-789");
    expect(result.rollbackData?.issueKey).toBe("PROJ-42");
  });

  // ── search-issues ────────────────────────────────────────────

  it("search-issues returns matching issues", async () => {
    plugin = await initPlugin();

    mockSearchForIssuesUsingJql.mockResolvedValueOnce({
      total: 2,
      issues: [
        { key: "PROJ-1", fields: { summary: "First issue" } },
        { key: "PROJ-2", fields: { summary: "Second issue" } },
      ],
    });

    const result = await plugin.execute("search-issues", {
      jql: "project = PROJ",
    });

    expect(result.success).toBe(true);
    expect(result.data.total).toBe(2);
    expect(result.data.issues).toHaveLength(2);
    expect(result.rollbackData).toBeUndefined();
  });

  it("search-issues respects maxResults and fields", async () => {
    plugin = await initPlugin();

    mockSearchForIssuesUsingJql.mockResolvedValueOnce({
      total: 1,
      issues: [{ key: "PROJ-1", fields: { summary: "Issue" } }],
    });

    await plugin.execute("search-issues", {
      jql: "project = PROJ",
      maxResults: 10,
      fields: ["summary", "status"],
    });

    expect(mockSearchForIssuesUsingJql).toHaveBeenCalledWith({
      jql: "project = PROJ",
      maxResults: 10,
      fields: ["summary", "status"],
    });
  });

  it("search-issues uses default maxResults of 50", async () => {
    plugin = await initPlugin();

    mockSearchForIssuesUsingJql.mockResolvedValueOnce({
      total: 0,
      issues: [],
    });

    await plugin.execute("search-issues", {
      jql: "project = PROJ",
    });

    expect(mockSearchForIssuesUsingJql).toHaveBeenCalledWith({
      jql: "project = PROJ",
      maxResults: 50,
    });
  });

  it("search-issues rollback throws (read-only)", async () => {
    plugin = await initPlugin();

    await expect(
      plugin.rollback("search-issues", {}, { success: true, data: {} }),
    ).rejects.toThrow("read-only");
  });

  // ── create-sprint ────────────────────────────────────────────

  it("create-sprint returns sprint data", async () => {
    plugin = await initPlugin();

    mockCreateSprint.mockResolvedValueOnce({
      id: 100,
      name: "Sprint 1",
      state: "future",
    });

    const result = await plugin.execute("create-sprint", {
      boardId: 1,
      name: "Sprint 1",
      startDate: "2025-01-01",
      endDate: "2025-01-14",
      goal: "Complete feature X",
    });

    expect(result.success).toBe(true);
    expect(result.data.sprintId).toBe(100);
    expect(result.data.name).toBe("Sprint 1");
    expect(result.data.state).toBe("future");
    expect(result.rollbackData?.sprintId).toBe("100");
  });

  it("create-sprint passes optional fields correctly", async () => {
    plugin = await initPlugin();

    mockCreateSprint.mockResolvedValueOnce({
      id: 101,
      name: "Sprint 2",
      state: "future",
    });

    await plugin.execute("create-sprint", {
      boardId: 1,
      name: "Sprint 2",
    });

    expect(mockCreateSprint).toHaveBeenCalledWith({
      name: "Sprint 2",
      originBoardId: 1,
    });
  });

  it("create-sprint requires boardId as number", async () => {
    plugin = await initPlugin();

    await expect(
      plugin.execute("create-sprint", {
        boardId: "not-a-number",
        name: "Sprint",
      }),
    ).rejects.toThrow("Missing required parameter: boardId");
  });

  // ── move-to-sprint ───────────────────────────────────────────

  it("move-to-sprint moves issues and stores previous sprints", async () => {
    plugin = await initPlugin();

    // Mock getIssue to return current sprint info
    mockGetIssue
      .mockResolvedValueOnce({
        fields: { sprint: { id: 50 } },
      })
      .mockResolvedValueOnce({
        fields: { sprint: { id: 50 } },
      });

    mockMoveIssuesToSprintAndRank.mockResolvedValueOnce({});

    const result = await plugin.execute("move-to-sprint", {
      sprintId: 100,
      issueKeys: ["PROJ-1", "PROJ-2"],
    });

    expect(result.success).toBe(true);
    expect(result.data.sprintId).toBe(100);
    expect(result.data.movedIssues).toEqual(["PROJ-1", "PROJ-2"]);
    expect(result.rollbackData?.previousSprints).toEqual({
      "PROJ-1": "50",
      "PROJ-2": "50",
    });
  });

  it("move-to-sprint handles issues without previous sprint", async () => {
    plugin = await initPlugin();

    mockGetIssue.mockResolvedValueOnce({
      fields: {},
    });

    mockMoveIssuesToSprintAndRank.mockResolvedValueOnce({});

    const result = await plugin.execute("move-to-sprint", {
      sprintId: 100,
      issueKeys: ["PROJ-1"],
    });

    expect(result.success).toBe(true);
    expect(result.rollbackData?.previousSprints).toEqual({});
  });

  it("move-to-sprint requires issueKeys array", async () => {
    plugin = await initPlugin();

    await expect(
      plugin.execute("move-to-sprint", {
        sprintId: 100,
        issueKeys: [],
      }),
    ).rejects.toThrow("Missing required parameter: issueKeys");
  });

  // ── move-to-epic ─────────────────────────────────────────────

  it("move-to-epic moves issues and stores previous epics", async () => {
    plugin = await initPlugin();

    mockGetIssue
      .mockResolvedValueOnce({
        fields: { epic: { key: "PROJ-50" } },
      })
      .mockResolvedValueOnce({
        fields: { epic: { key: "PROJ-50" } },
      });

    mockEditIssue.mockResolvedValue({});

    const result = await plugin.execute("move-to-epic", {
      epicKey: "PROJ-100",
      issueKeys: ["PROJ-1", "PROJ-2"],
    });

    expect(result.success).toBe(true);
    expect(result.data.epicKey).toBe("PROJ-100");
    expect(result.data.movedIssues).toEqual(["PROJ-1", "PROJ-2"]);
    expect(result.rollbackData?.previousEpics).toEqual({
      "PROJ-1": "PROJ-50",
      "PROJ-2": "PROJ-50",
    });

    // Verify editIssue was called for each issue
    expect(mockEditIssue).toHaveBeenCalledWith({
      issueIdOrKey: "PROJ-1",
      fields: { parent: { key: "PROJ-100" } },
    });
    expect(mockEditIssue).toHaveBeenCalledWith({
      issueIdOrKey: "PROJ-2",
      fields: { parent: { key: "PROJ-100" } },
    });
  });

  it("move-to-epic handles issues without previous epic", async () => {
    plugin = await initPlugin();

    mockGetIssue.mockResolvedValueOnce({
      fields: {},
    });

    mockEditIssue.mockResolvedValueOnce({});

    const result = await plugin.execute("move-to-epic", {
      epicKey: "PROJ-100",
      issueKeys: ["PROJ-1"],
    });

    expect(result.success).toBe(true);
    expect(result.rollbackData?.previousEpics).toEqual({});
  });

  // ── assign-issue ─────────────────────────────────────────────

  it("assign-issue assigns user and stores previous assignee", async () => {
    plugin = await initPlugin();

    mockGetIssue.mockResolvedValueOnce({
      fields: { assignee: { accountId: "old-user-123" } },
    });
    mockAssignIssue.mockResolvedValueOnce({});

    const result = await plugin.execute("assign-issue", {
      issueKey: "PROJ-42",
      accountId: "new-user-456",
    });

    expect(result.success).toBe(true);
    expect(result.data.issueKey).toBe("PROJ-42");
    expect(result.data.assigned).toBe(true);
    expect(result.rollbackData?.previousAccountId).toBe("old-user-123");

    expect(mockAssignIssue).toHaveBeenCalledWith({
      issueIdOrKey: "PROJ-42",
      accountId: "new-user-456",
    });
  });

  it("assign-issue handles unassigned issue (no previous assignee)", async () => {
    plugin = await initPlugin();

    mockGetIssue.mockResolvedValueOnce({
      fields: { assignee: null },
    });
    mockAssignIssue.mockResolvedValueOnce({});

    const result = await plugin.execute("assign-issue", {
      issueKey: "PROJ-42",
      accountId: "new-user-456",
    });

    expect(result.success).toBe(true);
    expect(result.rollbackData?.previousAccountId).toBe("");
  });

  // ── add-watcher ──────────────────────────────────────────────

  it("add-watcher adds watcher and returns success", async () => {
    plugin = await initPlugin();

    mockAddWatcher.mockResolvedValueOnce({});

    const result = await plugin.execute("add-watcher", {
      issueKey: "PROJ-42",
      accountId: "user-123",
    });

    expect(result.success).toBe(true);
    expect(result.data.issueKey).toBe("PROJ-42");
    expect(result.data.watcherAdded).toBe(true);
    expect(result.rollbackData?.issueKey).toBe("PROJ-42");
    expect(result.rollbackData?.accountId).toBe("user-123");

    expect(mockAddWatcher).toHaveBeenCalledWith({
      issueIdOrKey: "PROJ-42",
      accountId: "user-123",
    });
  });

  // ── Rollback: create-issue ────────────────────────────────────

  it("rollback for create-issue deletes the issue", async () => {
    plugin = await initPlugin();

    const executeResult = {
      success: true,
      data: { issueKey: "PROJ-42" },
      rollbackData: { issueKey: "PROJ-42" },
    };

    const undoFn = await plugin.rollback(
      "create-issue",
      { projectKey: "PROJ", summary: "Test", issueType: "Task" },
      executeResult,
    );

    mockDeleteIssue.mockResolvedValueOnce({});
    await undoFn();

    expect(mockDeleteIssue).toHaveBeenCalledWith({
      issueIdOrKey: "PROJ-42",
    });
  });

  // ── Rollback: update-issue ────────────────────────────────────

  it("rollback for update-issue restores previous fields", async () => {
    plugin = await initPlugin();

    const executeResult = {
      success: true,
      data: { issueKey: "PROJ-42", updated: true },
      rollbackData: {
        issueKey: "PROJ-42",
        previousSummary: "Old Summary",
        previousDescription: "Old Description",
      },
    };

    const undoFn = await plugin.rollback(
      "update-issue",
      { issueKey: "PROJ-42", summary: "New Summary" },
      executeResult,
    );

    mockEditIssue.mockResolvedValueOnce({});
    await undoFn();

    expect(mockEditIssue).toHaveBeenCalledWith({
      issueIdOrKey: "PROJ-42",
      fields: {
        summary: "Old Summary",
        description: "Old Description",
      },
    });
  });

  // ── Rollback: transition-issue ────────────────────────────────

  it("rollback for transition-issue transitions back", async () => {
    plugin = await initPlugin();

    const executeResult = {
      success: true,
      data: { issueKey: "PROJ-42", transitioned: true },
      rollbackData: {
        issueKey: "PROJ-42",
        previousStatusId: "1",
        previousStatusName: "To Do",
      },
    };

    const undoFn = await plugin.rollback(
      "transition-issue",
      { issueKey: "PROJ-42", transitionId: "31" },
      executeResult,
    );

    mockGetTransitions.mockResolvedValueOnce({
      transitions: [
        { id: "11", to: { id: "1", name: "To Do" } },
        { id: "21", to: { id: "2", name: "In Progress" } },
      ],
    });
    mockDoTransition.mockResolvedValueOnce({});
    await undoFn();

    expect(mockDoTransition).toHaveBeenCalledWith({
      issueIdOrKey: "PROJ-42",
      transition: { id: "11" },
    });
  });

  // ── Rollback: add-comment ─────────────────────────────────────

  it("rollback for add-comment deletes the comment", async () => {
    plugin = await initPlugin();

    const executeResult = {
      success: true,
      data: { commentId: "comment-789" },
      rollbackData: {
        issueKey: "PROJ-42",
        commentId: "comment-789",
      },
    };

    const undoFn = await plugin.rollback(
      "add-comment",
      { issueKey: "PROJ-42", body: "A comment" },
      executeResult,
    );

    mockDeleteComment.mockResolvedValueOnce({});
    await undoFn();

    expect(mockDeleteComment).toHaveBeenCalledWith({
      issueIdOrKey: "PROJ-42",
      id: "comment-789",
    });
  });

  // ── Rollback: create-sprint ──────────────────────────────────

  it("rollback for create-sprint deletes the sprint", async () => {
    plugin = await initPlugin();

    const executeResult = {
      success: true,
      data: { sprintId: 100, name: "Sprint 1", state: "future" },
      rollbackData: { sprintId: "100" },
    };

    const undoFn = await plugin.rollback(
      "create-sprint",
      { boardId: 1, name: "Sprint 1" },
      executeResult,
    );

    mockDeleteSprint.mockResolvedValueOnce({});
    await undoFn();

    expect(mockDeleteSprint).toHaveBeenCalledWith({ sprintId: 100 });
  });

  // ── Rollback: move-to-sprint ─────────────────────────────────

  it("rollback for move-to-sprint moves issues back to previous sprints", async () => {
    plugin = await initPlugin();

    const executeResult = {
      success: true,
      data: { sprintId: 100, movedIssues: ["PROJ-1", "PROJ-2"] },
      rollbackData: {
        sprintId: "100",
        issueKeys: ["PROJ-1", "PROJ-2"],
        previousSprints: {
          "PROJ-1": "50",
          "PROJ-2": "50",
        },
      },
    };

    const undoFn = await plugin.rollback(
      "move-to-sprint",
      { sprintId: 100, issueKeys: ["PROJ-1", "PROJ-2"] },
      executeResult,
    );

    mockMoveIssuesToSprintAndRank.mockResolvedValueOnce({});
    await undoFn();

    expect(mockMoveIssuesToSprintAndRank).toHaveBeenCalledWith({
      sprintId: 50,
      issues: ["PROJ-1", "PROJ-2"],
    });
  });

  it("rollback for move-to-sprint groups issues by previous sprint", async () => {
    plugin = await initPlugin();

    const executeResult = {
      success: true,
      data: { sprintId: 100, movedIssues: ["PROJ-1", "PROJ-2", "PROJ-3"] },
      rollbackData: {
        sprintId: "100",
        issueKeys: ["PROJ-1", "PROJ-2", "PROJ-3"],
        previousSprints: {
          "PROJ-1": "50",
          "PROJ-2": "60",
          "PROJ-3": "50",
        },
      },
    };

    const undoFn = await plugin.rollback(
      "move-to-sprint",
      { sprintId: 100, issueKeys: ["PROJ-1", "PROJ-2", "PROJ-3"] },
      executeResult,
    );

    mockMoveIssuesToSprintAndRank.mockResolvedValue({});
    await undoFn();

    // Should have been called twice — once for sprint 50, once for sprint 60
    expect(mockMoveIssuesToSprintAndRank).toHaveBeenCalledTimes(2);
    expect(mockMoveIssuesToSprintAndRank).toHaveBeenCalledWith({
      sprintId: 50,
      issues: ["PROJ-1", "PROJ-3"],
    });
    expect(mockMoveIssuesToSprintAndRank).toHaveBeenCalledWith({
      sprintId: 60,
      issues: ["PROJ-2"],
    });
  });

  // ── Rollback: move-to-epic ───────────────────────────────────

  it("rollback for move-to-epic restores previous epic links", async () => {
    plugin = await initPlugin();

    const executeResult = {
      success: true,
      data: { epicKey: "PROJ-100", movedIssues: ["PROJ-1", "PROJ-2"] },
      rollbackData: {
        epicKey: "PROJ-100",
        issueKeys: ["PROJ-1", "PROJ-2"],
        previousEpics: {
          "PROJ-1": "PROJ-50",
          "PROJ-2": "PROJ-50",
        },
      },
    };

    const undoFn = await plugin.rollback(
      "move-to-epic",
      { epicKey: "PROJ-100", issueKeys: ["PROJ-1", "PROJ-2"] },
      executeResult,
    );

    mockEditIssue.mockResolvedValue({});
    await undoFn();

    expect(mockEditIssue).toHaveBeenCalledWith({
      issueIdOrKey: "PROJ-1",
      fields: { parent: { key: "PROJ-50" } },
    });
    expect(mockEditIssue).toHaveBeenCalledWith({
      issueIdOrKey: "PROJ-2",
      fields: { parent: { key: "PROJ-50" } },
    });
  });

  // ── Rollback: assign-issue ───────────────────────────────────

  it("rollback for assign-issue restores previous assignee", async () => {
    plugin = await initPlugin();

    const executeResult = {
      success: true,
      data: { issueKey: "PROJ-42", assigned: true },
      rollbackData: {
        issueKey: "PROJ-42",
        previousAccountId: "old-user-123",
      },
    };

    const undoFn = await plugin.rollback(
      "assign-issue",
      { issueKey: "PROJ-42", accountId: "new-user-456" },
      executeResult,
    );

    mockAssignIssue.mockResolvedValueOnce({});
    await undoFn();

    expect(mockAssignIssue).toHaveBeenCalledWith({
      issueIdOrKey: "PROJ-42",
      accountId: "old-user-123",
    });
  });

  it("rollback for assign-issue unassigns when no previous assignee", async () => {
    plugin = await initPlugin();

    const executeResult = {
      success: true,
      data: { issueKey: "PROJ-42", assigned: true },
      rollbackData: {
        issueKey: "PROJ-42",
        previousAccountId: "",
      },
    };

    const undoFn = await plugin.rollback(
      "assign-issue",
      { issueKey: "PROJ-42", accountId: "new-user-456" },
      executeResult,
    );

    mockAssignIssue.mockResolvedValueOnce({});
    await undoFn();

    expect(mockAssignIssue).toHaveBeenCalledWith({
      issueIdOrKey: "PROJ-42",
      accountId: null,
    });
  });

  // ── Rollback: add-watcher ────────────────────────────────────

  it("rollback for add-watcher removes the watcher", async () => {
    plugin = await initPlugin();

    const executeResult = {
      success: true,
      data: { issueKey: "PROJ-42", watcherAdded: true },
      rollbackData: {
        issueKey: "PROJ-42",
        accountId: "user-123",
      },
    };

    const undoFn = await plugin.rollback(
      "add-watcher",
      { issueKey: "PROJ-42", accountId: "user-123" },
      executeResult,
    );

    mockRemoveWatcher.mockResolvedValueOnce({});
    await undoFn();

    expect(mockRemoveWatcher).toHaveBeenCalledWith({
      issueIdOrKey: "PROJ-42",
      accountId: "user-123",
    });
  });

  // ── Unknown action ────────────────────────────────────────────

  it("execute throws on unknown action", async () => {
    plugin = await initPlugin();

    await expect(
      plugin.execute("nonexistent-action", {}),
    ).rejects.toThrow("Unknown action: nonexistent-action");
  });

  it("rollback throws on unknown action", async () => {
    plugin = await initPlugin();

    await expect(
      plugin.rollback("nonexistent-action", {}, { success: true, data: {} }),
    ).rejects.toThrow("Unknown action: nonexistent-action");
  });

  // ── Error handling ────────────────────────────────────────────

  it("handles 401 error gracefully", async () => {
    plugin = await initPlugin();

    const authError = new Error("Authentication failed");
    (authError as Error & { status: number }).status = 401;

    mockCreateIssue.mockRejectedValueOnce(authError);

    const result = await plugin.execute("create-issue", {
      projectKey: "PROJ",
      summary: "Test",
      issueType: "Task",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Unauthorized");
  });

  it("handles 403 error gracefully", async () => {
    plugin = await initPlugin();

    const forbiddenError = new Error("Forbidden");
    (forbiddenError as Error & { status: number }).status = 403;

    mockGetIssue.mockResolvedValueOnce({
      fields: { summary: "Old", description: "Desc" },
    });
    mockEditIssue.mockRejectedValueOnce(forbiddenError);

    const result = await plugin.execute("update-issue", {
      issueKey: "PROJ-1",
      summary: "New",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Forbidden");
  });

  it("handles 404 error gracefully", async () => {
    plugin = await initPlugin();

    const notFoundError = new Error("Issue not found");
    (notFoundError as Error & { status: number }).status = 404;

    mockGetIssue.mockRejectedValueOnce(notFoundError);

    const result = await plugin.execute("update-issue", {
      issueKey: "PROJ-999",
      summary: "Does not exist",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("NotFound");
  });

  it("handles 401 error for search-issues", async () => {
    plugin = await initPlugin();

    const authError = new Error("Auth failed");
    (authError as Error & { status: number }).status = 401;
    mockSearchForIssuesUsingJql.mockRejectedValueOnce(authError);

    const result = await plugin.execute("search-issues", {
      jql: "project = PROJ",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Unauthorized");
  });

  it("handles 404 error for create-sprint", async () => {
    plugin = await initPlugin();

    const notFoundError = new Error("Board not found");
    (notFoundError as Error & { status: number }).status = 404;
    mockCreateSprint.mockRejectedValueOnce(notFoundError);

    const result = await plugin.execute("create-sprint", {
      boardId: 999,
      name: "Sprint",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("NotFound");
  });

  it("handles generic error for assign-issue", async () => {
    plugin = await initPlugin();

    mockGetIssue.mockRejectedValueOnce(new Error("Something broke"));

    const result = await plugin.execute("assign-issue", {
      issueKey: "PROJ-42",
      accountId: "user-123",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("JiraError");
  });

  it("handles error for add-watcher", async () => {
    plugin = await initPlugin();

    const error = new Error("Watcher failed");
    (error as Error & { status: number }).status = 403;
    mockAddWatcher.mockRejectedValueOnce(error);

    const result = await plugin.execute("add-watcher", {
      issueKey: "PROJ-42",
      accountId: "user-123",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Forbidden");
  });

  // ── Rollback error handling ──────────────────────────────────

  it("rollback for create-sprint throws when sprintId missing", async () => {
    plugin = await initPlugin();

    await expect(
      plugin.rollback("create-sprint", {}, { success: true, data: {} }),
    ).rejects.toThrow("missing rollbackData");
  });

  it("rollback for move-to-sprint throws when data missing", async () => {
    plugin = await initPlugin();

    await expect(
      plugin.rollback("move-to-sprint", {}, { success: true, data: {} }),
    ).rejects.toThrow("missing rollbackData");
  });

  it("rollback for move-to-epic throws when data missing", async () => {
    plugin = await initPlugin();

    await expect(
      plugin.rollback("move-to-epic", {}, { success: true, data: {} }),
    ).rejects.toThrow("missing rollbackData");
  });

  it("rollback for assign-issue throws when issueKey missing", async () => {
    plugin = await initPlugin();

    await expect(
      plugin.rollback("assign-issue", {}, { success: true, data: {} }),
    ).rejects.toThrow("missing rollbackData");
  });

  it("rollback for add-watcher throws when data missing", async () => {
    plugin = await initPlugin();

    await expect(
      plugin.rollback("add-watcher", {}, { success: true, data: {} }),
    ).rejects.toThrow("missing rollbackData");
  });

  // ── discover() ────────────────────────────────────────────────

  it("discover lists projects, boards, sprints, and epics", async () => {
    plugin = await initPlugin();

    mockSearchProjects.mockResolvedValueOnce({
      values: [
        { id: "10000", name: "My Project", key: "PROJ", projectTypeKey: "software" },
        { id: "10001", name: "Other Project", key: "OTH", projectTypeKey: "business" },
      ],
    });

    mockGetAllBoards.mockResolvedValueOnce({
      values: [
        { id: 1, name: "Sprint Board", type: "scrum" },
        { id: 2, name: "Kanban Board", type: "kanban" },
      ],
    });

    mockGetAllSprints
      .mockResolvedValueOnce({
        values: [
          { id: 10, name: "Sprint 1", state: "active" },
          { id: 11, name: "Sprint 2", state: "future" },
        ],
      })
      .mockResolvedValueOnce({
        values: [],
      });

    mockSearchForIssuesUsingJql.mockResolvedValueOnce({
      issues: [
        { id: "20000", key: "PROJ-100", fields: { summary: "Epic A", status: { name: "In Progress" } } },
      ],
    });

    const discovery = await plugin.discover({});

    expect(discovery.provider).toBe("jira");
    expect(discovery.scannedAt).toBeInstanceOf(Date);

    const projects = discovery.resources.filter((r) => r.type === "project");
    expect(projects).toHaveLength(2);
    expect(projects[0].metadata.key).toBe("PROJ");

    const boards = discovery.resources.filter((r) => r.type === "board");
    expect(boards).toHaveLength(2);
    expect(boards[0].metadata.type).toBe("scrum");

    const sprints = discovery.resources.filter((r) => r.type === "sprint");
    expect(sprints).toHaveLength(2);
    expect(sprints[0].name).toBe("Sprint 1");
    expect(sprints[0].metadata.state).toBe("active");
    expect(sprints[0].metadata.boardId).toBe("1");

    const epics = discovery.resources.filter((r) => r.type === "epic");
    expect(epics).toHaveLength(1);
    expect(epics[0].name).toBe("Epic A");
    expect(epics[0].metadata.key).toBe("PROJ-100");
    expect(epics[0].metadata.status).toBe("In Progress");
  });

  it("discover handles sprint API failure gracefully", async () => {
    plugin = await initPlugin();

    mockSearchProjects.mockResolvedValueOnce({ values: [] });
    mockGetAllBoards.mockResolvedValueOnce({
      values: [{ id: 1, name: "Board", type: "scrum" }],
    });
    mockGetAllSprints.mockRejectedValueOnce(new Error("Sprint API not available"));
    mockSearchForIssuesUsingJql.mockResolvedValueOnce({ issues: [] });

    const discovery = await plugin.discover({});
    // Should still have the board, just no sprints
    expect(discovery.resources.filter((r) => r.type === "board")).toHaveLength(1);
    expect(discovery.resources.filter((r) => r.type === "sprint")).toHaveLength(0);
  });

  it("discover handles epic search failure gracefully", async () => {
    plugin = await initPlugin();

    mockSearchProjects.mockResolvedValueOnce({ values: [] });
    mockGetAllBoards.mockResolvedValueOnce({ values: [] });
    mockSearchForIssuesUsingJql.mockRejectedValueOnce(new Error("JQL failed"));

    const discovery = await plugin.discover({});
    expect(discovery.resources.filter((r) => r.type === "epic")).toHaveLength(0);
  });

  // ── destroy() ─────────────────────────────────────────────────

  it("destroy() cleans up clients", async () => {
    plugin = await initPlugin();
    await plugin.destroy();

    await expect(
      plugin.execute("create-issue", {
        projectKey: "PROJ",
        summary: "Test",
        issueType: "Task",
      }),
    ).rejects.toThrow("not initialized");
  });

  // ── Missing params ────────────────────────────────────────────

  it("throws on missing required param (string)", async () => {
    plugin = await initPlugin();

    await expect(
      plugin.execute("create-issue", { projectKey: "PROJ" }),
    ).rejects.toThrow("Missing required parameter: summary");
  });

  it("throws on missing required param (number)", async () => {
    plugin = await initPlugin();

    await expect(
      plugin.execute("create-sprint", { name: "Sprint" }),
    ).rejects.toThrow("Missing required parameter: boardId");
  });

  it("throws on missing required param (array)", async () => {
    plugin = await initPlugin();

    await expect(
      plugin.execute("move-to-epic", { epicKey: "PROJ-100" }),
    ).rejects.toThrow("Missing required parameter: issueKeys");
  });
});
