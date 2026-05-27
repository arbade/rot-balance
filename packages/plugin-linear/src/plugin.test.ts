import { describe, it, expect, vi, beforeEach } from "vitest";
import { LinearPlugin } from "./plugin.js";

// ── Mock @linear/sdk ────────────────────────────────────────────────

const mockCreateIssue = vi.fn();
const mockUpdateIssue = vi.fn();
const mockArchiveIssue = vi.fn();
const mockCreateComment = vi.fn();
const mockDeleteComment = vi.fn();
const mockIssue = vi.fn();
const mockTeams = vi.fn();
const mockProjects = vi.fn();
const mockCreateProject = vi.fn();
const mockDeleteProject = vi.fn();
const mockCreateCycle = vi.fn();
const mockArchiveCycle = vi.fn();
const mockCreateIssueLabel = vi.fn();
const mockDeleteIssueLabel = vi.fn();
const mockSearchIssues = vi.fn();
const mockUnarchiveIssue = vi.fn();
const mockCycles = vi.fn();
const mockIssueLabels = vi.fn();

vi.mock("@linear/sdk", () => ({
  LinearClient: vi.fn().mockImplementation(() => ({
    createIssue: mockCreateIssue,
    updateIssue: mockUpdateIssue,
    archiveIssue: mockArchiveIssue,
    createComment: mockCreateComment,
    deleteComment: mockDeleteComment,
    issue: mockIssue,
    teams: mockTeams,
    projects: mockProjects,
    createProject: mockCreateProject,
    deleteProject: mockDeleteProject,
    createCycle: mockCreateCycle,
    archiveCycle: mockArchiveCycle,
    createIssueLabel: mockCreateIssueLabel,
    deleteIssueLabel: mockDeleteIssueLabel,
    searchIssues: mockSearchIssues,
    unarchiveIssue: mockUnarchiveIssue,
    cycles: mockCycles,
    issueLabels: mockIssueLabels,
  })),
}));

// ── Tests ─────────────────────────────────────────────────────────

describe("LinearPlugin", () => {
  let plugin: LinearPlugin;

  beforeEach(() => {
    vi.clearAllMocks();
    plugin = new LinearPlugin();
  });

  // ── Metadata ────────────────────────────────────────────────────

  it("has correct name, version, and all 9 actions", () => {
    expect(plugin.name).toBe("linear");
    expect(plugin.version).toBe("0.2.0");
    expect(Object.keys(plugin.actions)).toEqual([
      "create-issue",
      "update-issue",
      "add-comment",
      "create-project",
      "create-cycle",
      "create-label",
      "assign-issue",
      "search-issues",
      "archive-issue",
    ]);
  });

  it("marks reversible actions correctly", () => {
    const reversible = [
      "create-issue",
      "update-issue",
      "add-comment",
      "create-project",
      "create-cycle",
      "create-label",
      "assign-issue",
      "archive-issue",
    ];
    for (const name of reversible) {
      expect(plugin.actions[name].reversible).toBe(true);
    }
    expect(plugin.actions["search-issues"].reversible).toBe(false);
  });

  it("has correct idempotent flags", () => {
    expect(plugin.actions["create-issue"].idempotent).toBe(false);
    expect(plugin.actions["update-issue"].idempotent).toBe(true);
    expect(plugin.actions["add-comment"].idempotent).toBe(false);
    expect(plugin.actions["create-project"].idempotent).toBe(false);
    expect(plugin.actions["create-cycle"].idempotent).toBe(false);
    expect(plugin.actions["create-label"].idempotent).toBe(false);
    expect(plugin.actions["assign-issue"].idempotent).toBe(true);
    expect(plugin.actions["search-issues"].idempotent).toBe(true);
    expect(plugin.actions["archive-issue"].idempotent).toBe(true);
  });

  // ── initialize() ───────────────────────────────────────────────

  it("initialize() creates Linear client with API key", async () => {
    await plugin.initialize({
      credentials: { apiKey: "lin_api_test_key" },
    });

    // Should not throw on execute
    mockCreateIssue.mockResolvedValueOnce({
      issue: Promise.resolve({
        id: "issue-1",
        identifier: "TEAM-1",
        url: "https://linear.app/team/issue/TEAM-1",
      }),
    });

    const result = await plugin.execute("create-issue", {
      teamId: "team-1",
      title: "Test issue",
    });
    expect(result.success).toBe(true);
  });

  it("initialize() uses LINEAR_API_KEY env var as fallback", async () => {
    const original = process.env.LINEAR_API_KEY;
    process.env.LINEAR_API_KEY = "lin_api_env_key";

    try {
      await plugin.initialize({});

      mockCreateIssue.mockResolvedValueOnce({
        issue: Promise.resolve({
          id: "issue-1",
          identifier: "TEAM-1",
          url: "https://linear.app/team/issue/TEAM-1",
        }),
      });

      const result = await plugin.execute("create-issue", {
        teamId: "team-1",
        title: "Test",
      });
      expect(result.success).toBe(true);
    } finally {
      if (original === undefined) delete process.env.LINEAR_API_KEY;
      else process.env.LINEAR_API_KEY = original;
    }
  });

  it("throws when API key is missing", async () => {
    const original = process.env.LINEAR_API_KEY;
    delete process.env.LINEAR_API_KEY;

    try {
      await expect(plugin.initialize({})).rejects.toThrow(
        "Linear API key is required",
      );
    } finally {
      if (original !== undefined) process.env.LINEAR_API_KEY = original;
    }
  });

  it("throws if not initialized", async () => {
    await expect(
      plugin.execute("create-issue", { teamId: "t", title: "x" }),
    ).rejects.toThrow("not initialized");
  });

  // ── create-issue ──────────────────────────────────────────────

  it("create-issue returns issueId, identifier, and url", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockCreateIssue.mockResolvedValueOnce({
      issue: Promise.resolve({
        id: "issue-abc-123",
        identifier: "ENG-42",
        url: "https://linear.app/eng/issue/ENG-42",
      }),
    });

    const result = await plugin.execute("create-issue", {
      teamId: "team-eng",
      title: "Implement feature X",
      description: "Detailed description here",
      priority: 2,
    });

    expect(result.success).toBe(true);
    expect(result.data.issueId).toBe("issue-abc-123");
    expect(result.data.identifier).toBe("ENG-42");
    expect(result.data.url).toContain("ENG-42");
    expect(result.rollbackData?.issueId).toBe("issue-abc-123");
  });

  // ── update-issue ──────────────────────────────────────────────

  it("update-issue stores previous state for rollback", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockIssue.mockResolvedValueOnce({
      title: "Old Title",
      description: "Old Description",
      priority: 3,
    });
    mockUpdateIssue.mockResolvedValueOnce({});

    const result = await plugin.execute("update-issue", {
      issueId: "issue-abc-123",
      title: "New Title",
    });

    expect(result.success).toBe(true);
    expect(result.data.updated).toBe(true);
    expect(result.rollbackData?.previousTitle).toBe("Old Title");
    expect(result.rollbackData?.previousDescription).toBe("Old Description");
    expect(result.rollbackData?.previousPriority).toBe("3");
  });

  // ── add-comment ───────────────────────────────────────────────

  it("add-comment returns commentId", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockCreateComment.mockResolvedValueOnce({
      comment: Promise.resolve({
        id: "comment-xyz-789",
      }),
    });

    const result = await plugin.execute("add-comment", {
      issueId: "issue-abc-123",
      body: "This is a comment",
    });

    expect(result.success).toBe(true);
    expect(result.data.commentId).toBe("comment-xyz-789");
    expect(result.rollbackData?.commentId).toBe("comment-xyz-789");
  });

  // ── create-project ────────────────────────────────────────────

  it("create-project returns projectId, name, and url", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockCreateProject.mockResolvedValueOnce({
      project: Promise.resolve({
        id: "proj-abc-123",
        name: "Project Alpha",
        url: "https://linear.app/team/project/alpha",
      }),
    });

    const result = await plugin.execute("create-project", {
      teamIds: ["team-eng"],
      name: "Project Alpha",
      description: "A new project",
      state: "planned",
    });

    expect(result.success).toBe(true);
    expect(result.data.projectId).toBe("proj-abc-123");
    expect(result.data.name).toBe("Project Alpha");
    expect(result.data.url).toContain("alpha");
    expect(result.rollbackData?.projectId).toBe("proj-abc-123");

    expect(mockCreateProject).toHaveBeenCalledWith({
      teamIds: ["team-eng"],
      name: "Project Alpha",
      description: "A new project",
      state: "planned",
    });
  });

  it("create-project works without optional params", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockCreateProject.mockResolvedValueOnce({
      project: Promise.resolve({
        id: "proj-def-456",
        name: "Minimal Project",
        url: "https://linear.app/team/project/minimal",
      }),
    });

    const result = await plugin.execute("create-project", {
      teamIds: ["team-eng"],
      name: "Minimal Project",
    });

    expect(result.success).toBe(true);
    expect(mockCreateProject).toHaveBeenCalledWith({
      teamIds: ["team-eng"],
      name: "Minimal Project",
    });
  });

  it("create-project throws on missing teamIds", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    await expect(
      plugin.execute("create-project", { name: "Test" }),
    ).rejects.toThrow("Missing required parameter: teamIds");
  });

  it("create-project throws on empty teamIds array", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    await expect(
      plugin.execute("create-project", { teamIds: [], name: "Test" }),
    ).rejects.toThrow("Missing required parameter: teamIds");
  });

  // ── create-cycle ──────────────────────────────────────────────

  it("create-cycle returns cycleId and name", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockCreateCycle.mockResolvedValueOnce({
      cycle: Promise.resolve({
        id: "cycle-abc-123",
        name: "Sprint 1",
      }),
    });

    const result = await plugin.execute("create-cycle", {
      teamId: "team-eng",
      name: "Sprint 1",
      startsAt: "2026-06-01T00:00:00Z",
      endsAt: "2026-06-14T00:00:00Z",
    });

    expect(result.success).toBe(true);
    expect(result.data.cycleId).toBe("cycle-abc-123");
    expect(result.data.name).toBe("Sprint 1");
    expect(result.rollbackData?.cycleId).toBe("cycle-abc-123");

    expect(mockCreateCycle).toHaveBeenCalledWith({
      teamId: "team-eng",
      name: "Sprint 1",
      startsAt: new Date("2026-06-01T00:00:00Z"),
      endsAt: new Date("2026-06-14T00:00:00Z"),
    });
  });

  it("create-cycle throws on missing params", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    await expect(
      plugin.execute("create-cycle", {
        teamId: "team-eng",
        name: "Sprint 1",
        startsAt: "2026-06-01T00:00:00Z",
      }),
    ).rejects.toThrow("Missing required parameter: endsAt");
  });

  // ── create-label ──────────────────────────────────────────────

  it("create-label returns labelId and name", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockCreateIssueLabel.mockResolvedValueOnce({
      issueLabel: Promise.resolve({
        id: "label-abc-123",
        name: "Bug",
      }),
    });

    const result = await plugin.execute("create-label", {
      teamId: "team-eng",
      name: "Bug",
      color: "#ff0000",
    });

    expect(result.success).toBe(true);
    expect(result.data.labelId).toBe("label-abc-123");
    expect(result.data.name).toBe("Bug");
    expect(result.rollbackData?.labelId).toBe("label-abc-123");

    expect(mockCreateIssueLabel).toHaveBeenCalledWith({
      teamId: "team-eng",
      name: "Bug",
      color: "#ff0000",
    });
  });

  it("create-label works without optional color", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockCreateIssueLabel.mockResolvedValueOnce({
      issueLabel: Promise.resolve({
        id: "label-def-456",
        name: "Feature",
      }),
    });

    const result = await plugin.execute("create-label", {
      teamId: "team-eng",
      name: "Feature",
    });

    expect(result.success).toBe(true);
    expect(mockCreateIssueLabel).toHaveBeenCalledWith({
      teamId: "team-eng",
      name: "Feature",
    });
  });

  // ── assign-issue ──────────────────────────────────────────────

  it("assign-issue assigns user and stores previous assignee", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockIssue.mockResolvedValueOnce({
      assignee: Promise.resolve({ id: "user-old-123" }),
    });
    mockUpdateIssue.mockResolvedValueOnce({});

    const result = await plugin.execute("assign-issue", {
      issueId: "issue-abc-123",
      assigneeId: "user-new-456",
    });

    expect(result.success).toBe(true);
    expect(result.data.issueId).toBe("issue-abc-123");
    expect(result.data.assigneeId).toBe("user-new-456");
    expect(result.rollbackData?.previousAssigneeId).toBe("user-old-123");

    expect(mockUpdateIssue).toHaveBeenCalledWith("issue-abc-123", {
      assigneeId: "user-new-456",
    });
  });

  it("assign-issue handles unassigned issues (no previous assignee)", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockIssue.mockResolvedValueOnce({
      assignee: Promise.resolve(null),
    });
    mockUpdateIssue.mockResolvedValueOnce({});

    const result = await plugin.execute("assign-issue", {
      issueId: "issue-abc-123",
      assigneeId: "user-new-456",
    });

    expect(result.success).toBe(true);
    expect(result.rollbackData?.previousAssigneeId).toBe("");
  });

  // ── search-issues ─────────────────────────────────────────────

  it("search-issues returns matching issues", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockSearchIssues.mockResolvedValueOnce({
      nodes: [
        {
          id: "issue-1",
          identifier: "ENG-1",
          title: "Fix bug",
          url: "https://linear.app/eng/issue/ENG-1",
        },
        {
          id: "issue-2",
          identifier: "ENG-2",
          title: "Add feature",
          url: "https://linear.app/eng/issue/ENG-2",
        },
      ],
    });

    const result = await plugin.execute("search-issues", {
      query: "bug",
    });

    expect(result.success).toBe(true);
    const issues = result.data.issues as Array<Record<string, string>>;
    expect(issues).toHaveLength(2);
    expect(issues[0].id).toBe("issue-1");
    expect(issues[0].identifier).toBe("ENG-1");
    expect(issues[0].title).toBe("Fix bug");
    expect(issues[0].url).toContain("ENG-1");
    expect(result.rollbackData).toBeUndefined();
  });

  it("search-issues filters by teamId via SDK", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    // The SDK's searchIssues handles teamId filtering server-side
    mockSearchIssues.mockResolvedValueOnce({
      nodes: [
        {
          id: "issue-1",
          identifier: "ENG-1",
          title: "Fix bug",
          url: "https://linear.app/eng/issue/ENG-1",
        },
      ],
    });

    const result = await plugin.execute("search-issues", {
      query: "fix",
      teamId: "team-eng",
    });

    expect(result.success).toBe(true);
    const issues = result.data.issues as Array<Record<string, string>>;
    expect(issues).toHaveLength(1);
    expect(issues[0].identifier).toBe("ENG-1");

    // Verify teamId was passed to the SDK
    expect(mockSearchIssues).toHaveBeenCalledWith("fix", { teamId: "team-eng" });
  });

  it("search-issues returns empty array when no matches", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockSearchIssues.mockResolvedValueOnce({
      nodes: [],
    });

    const result = await plugin.execute("search-issues", {
      query: "nonexistent",
    });

    expect(result.success).toBe(true);
    const issues = result.data.issues as Array<Record<string, string>>;
    expect(issues).toHaveLength(0);
  });

  // ── archive-issue ─────────────────────────────────────────────

  it("archive-issue archives the issue", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockArchiveIssue.mockResolvedValueOnce({});

    const result = await plugin.execute("archive-issue", {
      issueId: "issue-abc-123",
    });

    expect(result.success).toBe(true);
    expect(result.data.issueId).toBe("issue-abc-123");
    expect(result.data.archived).toBe(true);
    expect(result.rollbackData?.issueId).toBe("issue-abc-123");

    expect(mockArchiveIssue).toHaveBeenCalledWith("issue-abc-123");
  });

  // ── Rollback: create-issue ────────────────────────────────────

  it("rollback for create-issue archives the issue", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    const executeResult = {
      success: true,
      data: { issueId: "issue-abc-123" },
      rollbackData: { issueId: "issue-abc-123" },
    };

    const undoFn = await plugin.rollback(
      "create-issue",
      { teamId: "team-eng", title: "Test" },
      executeResult,
    );

    mockArchiveIssue.mockResolvedValueOnce({});
    await undoFn();

    expect(mockArchiveIssue).toHaveBeenCalledWith("issue-abc-123");
  });

  // ── Rollback: update-issue ────────────────────────────────────

  it("rollback for update-issue restores previous fields", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    const executeResult = {
      success: true,
      data: { issueId: "issue-abc-123", updated: true },
      rollbackData: {
        issueId: "issue-abc-123",
        previousTitle: "Old Title",
        previousDescription: "Old Description",
        previousPriority: "3",
      },
    };

    const undoFn = await plugin.rollback(
      "update-issue",
      { issueId: "issue-abc-123", title: "New Title" },
      executeResult,
    );

    mockUpdateIssue.mockResolvedValueOnce({});
    await undoFn();

    expect(mockUpdateIssue).toHaveBeenCalledWith("issue-abc-123", {
      title: "Old Title",
      description: "Old Description",
      priority: 3,
    });
  });

  // ── Rollback: add-comment ─────────────────────────────────────

  it("rollback for add-comment deletes the comment", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    const executeResult = {
      success: true,
      data: { commentId: "comment-xyz-789" },
      rollbackData: { commentId: "comment-xyz-789" },
    };

    const undoFn = await plugin.rollback(
      "add-comment",
      { issueId: "issue-abc-123", body: "comment" },
      executeResult,
    );

    mockDeleteComment.mockResolvedValueOnce({});
    await undoFn();

    expect(mockDeleteComment).toHaveBeenCalledWith("comment-xyz-789");
  });

  // ── Rollback: create-project ──────────────────────────────────

  it("rollback for create-project deletes the project", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    const executeResult = {
      success: true,
      data: { projectId: "proj-abc-123" },
      rollbackData: { projectId: "proj-abc-123" },
    };

    const undoFn = await plugin.rollback(
      "create-project",
      { teamIds: ["team-eng"], name: "Test" },
      executeResult,
    );

    mockDeleteProject.mockResolvedValueOnce({});
    await undoFn();

    expect(mockDeleteProject).toHaveBeenCalledWith("proj-abc-123");
  });

  it("rollback for create-project throws without rollbackData", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    await expect(
      plugin.rollback(
        "create-project",
        { teamIds: ["team-eng"], name: "Test" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("missing rollbackData");
  });

  // ── Rollback: create-cycle ────────────────────────────────────

  it("rollback for create-cycle deletes the cycle", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    const executeResult = {
      success: true,
      data: { cycleId: "cycle-abc-123" },
      rollbackData: { cycleId: "cycle-abc-123" },
    };

    const undoFn = await plugin.rollback(
      "create-cycle",
      { teamId: "team-eng", name: "Sprint 1", startsAt: "a", endsAt: "b" },
      executeResult,
    );

    mockArchiveCycle.mockResolvedValueOnce({});
    await undoFn();

    expect(mockArchiveCycle).toHaveBeenCalledWith("cycle-abc-123");
  });

  it("rollback for create-cycle invokes archiveCycle correctly", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    // Execute create-cycle first
    mockCreateCycle.mockResolvedValueOnce({
      cycle: Promise.resolve({
        id: "cycle-full-test",
        name: "Full Test Cycle",
      }),
    });

    const result = await plugin.execute("create-cycle", {
      teamId: "team-eng",
      name: "Full Test Cycle",
      startsAt: "2026-07-01T00:00:00Z",
      endsAt: "2026-07-14T00:00:00Z",
    });

    const undoFn = await plugin.rollback(
      "create-cycle",
      { teamId: "team-eng", name: "Full Test Cycle", startsAt: "2026-07-01T00:00:00Z", endsAt: "2026-07-14T00:00:00Z" },
      result,
    );

    mockArchiveCycle.mockResolvedValueOnce({});
    await undoFn();

    expect(mockArchiveCycle).toHaveBeenCalledWith("cycle-full-test");
  });

  it("rollback for create-cycle throws without rollbackData", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    await expect(
      plugin.rollback(
        "create-cycle",
        { teamId: "t", name: "S", startsAt: "a", endsAt: "b" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("missing rollbackData");
  });

  // ── Rollback: create-label ────────────────────────────────────

  it("rollback for create-label deletes the label", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    const executeResult = {
      success: true,
      data: { labelId: "label-abc-123" },
      rollbackData: { labelId: "label-abc-123" },
    };

    const undoFn = await plugin.rollback(
      "create-label",
      { teamId: "team-eng", name: "Bug" },
      executeResult,
    );

    mockDeleteIssueLabel.mockResolvedValueOnce({});
    await undoFn();

    expect(mockDeleteIssueLabel).toHaveBeenCalledWith("label-abc-123");
  });

  it("rollback for create-label throws without rollbackData", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    await expect(
      plugin.rollback(
        "create-label",
        { teamId: "team-eng", name: "Bug" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("missing rollbackData");
  });

  // ── Rollback: assign-issue ────────────────────────────────────

  it("rollback for assign-issue restores previous assignee", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    const executeResult = {
      success: true,
      data: { issueId: "issue-abc-123", assigneeId: "user-new-456" },
      rollbackData: {
        issueId: "issue-abc-123",
        previousAssigneeId: "user-old-123",
      },
    };

    const undoFn = await plugin.rollback(
      "assign-issue",
      { issueId: "issue-abc-123", assigneeId: "user-new-456" },
      executeResult,
    );

    mockUpdateIssue.mockResolvedValueOnce({});
    await undoFn();

    expect(mockUpdateIssue).toHaveBeenCalledWith("issue-abc-123", {
      assigneeId: "user-old-123",
    });
  });

  it("rollback for assign-issue unassigns when no previous assignee", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    const executeResult = {
      success: true,
      data: { issueId: "issue-abc-123", assigneeId: "user-new-456" },
      rollbackData: {
        issueId: "issue-abc-123",
        previousAssigneeId: "",
      },
    };

    const undoFn = await plugin.rollback(
      "assign-issue",
      { issueId: "issue-abc-123", assigneeId: "user-new-456" },
      executeResult,
    );

    mockUpdateIssue.mockResolvedValueOnce({});
    await undoFn();

    expect(mockUpdateIssue).toHaveBeenCalledWith("issue-abc-123", {
      assigneeId: null,
    });
  });

  it("rollback for assign-issue throws without rollbackData", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    await expect(
      plugin.rollback(
        "assign-issue",
        { issueId: "issue-abc-123", assigneeId: "user-new-456" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("missing rollbackData");
  });

  // ── Rollback: search-issues (not reversible) ─────────────────

  it("rollback for search-issues throws (read-only)", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    await expect(
      plugin.rollback(
        "search-issues",
        { query: "bug" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("read-only and cannot be rolled back");
  });

  // ── Rollback: archive-issue ───────────────────────────────────

  it("rollback for archive-issue unarchives the issue", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    const executeResult = {
      success: true,
      data: { issueId: "issue-abc-123", archived: true },
      rollbackData: { issueId: "issue-abc-123" },
    };

    const undoFn = await plugin.rollback(
      "archive-issue",
      { issueId: "issue-abc-123" },
      executeResult,
    );

    mockUnarchiveIssue.mockResolvedValueOnce({});
    await undoFn();

    expect(mockUnarchiveIssue).toHaveBeenCalledWith("issue-abc-123");
  });

  it("rollback for archive-issue throws without rollbackData", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    await expect(
      plugin.rollback(
        "archive-issue",
        { issueId: "issue-abc-123" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("missing rollbackData");
  });

  // ── Unknown action ────────────────────────────────────────────

  it("execute throws on unknown action", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    await expect(
      plugin.execute("nonexistent-action", {}),
    ).rejects.toThrow("Unknown action: nonexistent-action");
  });

  it("rollback throws on unknown action", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    await expect(
      plugin.rollback("nonexistent-action", {}, { success: true, data: {} }),
    ).rejects.toThrow("Unknown action: nonexistent-action");
  });

  // ── Error handling ────────────────────────────────────────────

  it("handles authentication error gracefully", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockCreateIssue.mockRejectedValueOnce(
      new Error("authentication required"),
    );

    const result = await plugin.execute("create-issue", {
      teamId: "team-eng",
      title: "Test",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Unauthorized");
  });

  it("handles not found error gracefully", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockIssue.mockRejectedValueOnce(
      new Error("Entity not found"),
    );

    const result = await plugin.execute("update-issue", {
      issueId: "nonexistent-id",
      title: "New Title",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("NotFound");
  });

  it("handles 403 forbidden error for create-project", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockCreateProject.mockRejectedValueOnce(
      new Error("403 Forbidden"),
    );

    const result = await plugin.execute("create-project", {
      teamIds: ["team-eng"],
      name: "Test",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Forbidden");
  });

  it("handles generic error for search-issues", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockSearchIssues.mockRejectedValueOnce(
      new Error("Network timeout"),
    );

    const result = await plugin.execute("search-issues", {
      query: "test",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("LinearError");
  });

  it("handles 404 error for archive-issue", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockArchiveIssue.mockRejectedValueOnce(
      new Error("404 not found"),
    );

    const result = await plugin.execute("archive-issue", {
      issueId: "nonexistent",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("NotFound");
  });

  // ── discover() ────────────────────────────────────────────────

  it("discover lists teams, projects, cycles, and labels", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockTeams.mockResolvedValueOnce({
      nodes: [
        {
          id: "team-eng",
          name: "Engineering",
          key: "ENG",
          description: "Engineering team",
        },
        {
          id: "team-design",
          name: "Design",
          key: "DES",
          description: null,
        },
      ],
    });

    mockProjects.mockResolvedValueOnce({
      nodes: [
        {
          id: "proj-1",
          name: "Project Alpha",
          state: "started",
          url: "https://linear.app/team/project/alpha",
        },
      ],
    });

    mockCycles.mockResolvedValueOnce({
      nodes: [
        {
          id: "cycle-1",
          name: "Sprint 1",
          number: 1,
          startsAt: new Date("2026-06-01T00:00:00Z"),
          endsAt: new Date("2026-06-14T00:00:00Z"),
        },
        {
          id: "cycle-2",
          name: null,
          number: 2,
          startsAt: new Date("2026-06-15T00:00:00Z"),
          endsAt: new Date("2026-06-28T00:00:00Z"),
        },
      ],
    });

    mockIssueLabels.mockResolvedValueOnce({
      nodes: [
        {
          id: "label-1",
          name: "Bug",
          color: "#ff0000",
        },
        {
          id: "label-2",
          name: "Feature",
          color: null,
        },
      ],
    });

    const discovery = await plugin.discover({});

    expect(discovery.provider).toBe("linear");
    expect(discovery.scannedAt).toBeInstanceOf(Date);
    // 2 teams + 1 project + 2 cycles + 2 labels = 7
    expect(discovery.resources).toHaveLength(7);

    const teams = discovery.resources.filter((r) => r.type === "team");
    expect(teams).toHaveLength(2);
    expect(teams[0].name).toBe("Engineering");
    expect(teams[0].metadata.key).toBe("ENG");

    const projects = discovery.resources.filter((r) => r.type === "project");
    expect(projects).toHaveLength(1);
    expect(projects[0].name).toBe("Project Alpha");
    expect(projects[0].metadata.state).toBe("started");

    const cycles = discovery.resources.filter((r) => r.type === "cycle");
    expect(cycles).toHaveLength(2);
    expect(cycles[0].name).toBe("Sprint 1");
    expect(cycles[0].metadata.startsAt).toBe("2026-06-01T00:00:00.000Z");
    expect(cycles[1].name).toBe("Cycle 2"); // fallback name

    const labels = discovery.resources.filter((r) => r.type === "label");
    expect(labels).toHaveLength(2);
    expect(labels[0].name).toBe("Bug");
    expect(labels[0].metadata.color).toBe("#ff0000");
    expect(labels[1].metadata.color).toBe(""); // null → ""
  });

  it("discover handles auth error in scanning", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockTeams.mockRejectedValueOnce(new Error("401 authentication failed"));

    await expect(plugin.discover({})).rejects.toThrow(
      "Access denied while discovering Linear resources",
    );
  });

  it("discover returns partial results on non-auth errors", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    mockTeams.mockResolvedValueOnce({
      nodes: [
        {
          id: "team-eng",
          name: "Engineering",
          key: "ENG",
          description: "Engineering team",
        },
      ],
    });

    // Projects throws a non-auth error
    mockProjects.mockRejectedValueOnce(new Error("Network timeout"));

    const discovery = await plugin.discover({});

    // Should return at least team resources
    expect(discovery.resources.length).toBeGreaterThanOrEqual(1);
  });

  // ── destroy() ─────────────────────────────────────────────────

  it("destroy() cleans up clients", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });
    await plugin.destroy();

    await expect(
      plugin.execute("create-issue", { teamId: "t", title: "x" }),
    ).rejects.toThrow("not initialized");
  });

  // ── Missing params ────────────────────────────────────────────

  it("throws on missing required param", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    await expect(
      plugin.execute("create-issue", { teamId: "team-eng" }),
    ).rejects.toThrow("Missing required parameter: title");
  });

  it("throws on missing required param for assign-issue", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    await expect(
      plugin.execute("assign-issue", { issueId: "issue-abc" }),
    ).rejects.toThrow("Missing required parameter: assigneeId");
  });

  it("throws on missing required param for create-label", async () => {
    await plugin.initialize({ credentials: { apiKey: "lin_api_test" } });

    await expect(
      plugin.execute("create-label", { teamId: "team-eng" }),
    ).rejects.toThrow("Missing required parameter: name");
  });
});
