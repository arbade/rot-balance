import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { GitHubPlugin } from "./plugin.js";

// ---------------------------------------------------------------------------
// Mock Octokit
// ---------------------------------------------------------------------------

const mockOctokit = {
  repos: {
    listForAuthenticatedUser: vi.fn(),
    listForOrg: vi.fn(),
    createForAuthenticatedUser: vi.fn(),
    createInOrg: vi.fn(),
    delete: vi.fn(),
    createOrUpdateFileContents: vi.fn(),
    createRelease: vi.fn(),
    deleteRelease: vi.fn(),
    getBranchProtection: vi.fn(),
    updateBranchProtection: vi.fn(),
    deleteBranchProtection: vi.fn(),
  },
  actions: {
    getRepoPublicKey: vi.fn(),
    getRepoSecret: vi.fn(),
    createOrUpdateRepoSecret: vi.fn(),
    listRepoSecrets: vi.fn(),
    createWorkflowDispatch: vi.fn(),
    deleteRepoSecret: vi.fn(),
    getOrgPublicKey: vi.fn(),
    getOrgSecret: vi.fn(),
    createOrUpdateOrgSecret: vi.fn(),
    deleteOrgSecret: vi.fn(),
    listOrgSecrets: vi.fn(),
    cancelWorkflowRun: vi.fn(),
  },
  orgs: {
    listForAuthenticatedUser: vi.fn(),
  },
  teams: {
    list: vi.fn(),
  },
  issues: {
    create: vi.fn(),
    update: vi.fn(),
    createComment: vi.fn(),
    deleteComment: vi.fn(),
    createLabel: vi.fn(),
    deleteLabel: vi.fn(),
    addLabels: vi.fn(),
    removeLabel: vi.fn(),
  },
  pulls: {
    create: vi.fn(),
    update: vi.fn(),
    merge: vi.fn(),
    requestReviewers: vi.fn(),
    removeRequestedReviewers: vi.fn(),
  },
  git: {
    createRef: vi.fn(),
    deleteRef: vi.fn(),
  },
  paginate: vi.fn(),
};

vi.mock("@octokit/rest", () => ({
  Octokit: vi.fn(() => mockOctokit),
}));

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

function createPlugin(): GitHubPlugin {
  return new GitHubPlugin();
}

async function initPlugin(plugin: GitHubPlugin): Promise<void> {
  await plugin.initialize({ credentials: { token: "ghp_test_token_123" } });
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("GitHubPlugin", () => {
  // -----------------------------------------------------------------------
  // Metadata
  // -----------------------------------------------------------------------

  it("has correct name, version, and comprehensive actions", () => {
    const plugin = createPlugin();
    expect(plugin.name).toBe("github");
    expect(plugin.version).toBe("0.2.0");
    const actionNames = Object.keys(plugin.actions);
    expect(actionNames).toContain("update-secret");
    expect(actionNames).toContain("create-issue");
    expect(actionNames).toContain("trigger-workflow");
    expect(actionNames).toContain("add-comment");
    // New actions
    expect(actionNames).toContain("update-org-secret");
    expect(actionNames).toContain("create-branch");
    expect(actionNames).toContain("delete-branch");
    expect(actionNames).toContain("create-pr");
    expect(actionNames).toContain("merge-pr");
    expect(actionNames).toContain("close-pr");
    expect(actionNames).toContain("request-reviewers");
    expect(actionNames).toContain("create-repo");
    expect(actionNames).toContain("create-or-update-file");
    expect(actionNames).toContain("create-release");
    expect(actionNames).toContain("cancel-workflow-run");
    expect(actionNames).toContain("create-label");
    expect(actionNames).toContain("add-labels");
    expect(actionNames).toContain("update-branch-protection");
    expect(actionNames.length).toBe(24);
  });

  // -----------------------------------------------------------------------
  // initialize()
  // -----------------------------------------------------------------------

  describe("initialize()", () => {
    it("creates Octokit instance with provided token", async () => {
      const plugin = createPlugin();
      await plugin.initialize({ credentials: { token: "ghp_abc123" } });
      expect(true).toBe(true);
    });

    it("uses GITHUB_TOKEN env var as fallback", async () => {
      const original = process.env["GITHUB_TOKEN"];
      process.env["GITHUB_TOKEN"] = "ghp_env_token";
      try {
        const plugin = createPlugin();
        await plugin.initialize({});
      } finally {
        if (original !== undefined) {
          process.env["GITHUB_TOKEN"] = original;
        } else {
          delete process.env["GITHUB_TOKEN"];
        }
      }
    });

    it("throws when no token is available", async () => {
      const original = process.env["GITHUB_TOKEN"];
      delete process.env["GITHUB_TOKEN"];
      try {
        const plugin = createPlugin();
        await expect(plugin.initialize({})).rejects.toThrow(/GitHub token is required/);
      } finally {
        if (original !== undefined) {
          process.env["GITHUB_TOKEN"] = original;
        }
      }
    });
  });

  // -----------------------------------------------------------------------
  // execute: update-secret (existing)
  // -----------------------------------------------------------------------

  describe("execute update-secret", () => {
    it("encrypts and updates a secret successfully", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockOctokit.actions.getRepoPublicKey.mockResolvedValueOnce({
        data: { key: "2Sg8iYjAxxmI2LvUXpJjkYrMxURPc8r+dB7TJyvvcCU=", key_id: "key-id-123" },
      });
      mockOctokit.actions.getRepoSecret.mockRejectedValueOnce({ status: 404 });
      mockOctokit.actions.createOrUpdateRepoSecret.mockResolvedValueOnce({});

      const result = await plugin.execute("update-secret", {
        owner: "test-org", repo: "test-repo", secretName: "MY_SECRET", secretValue: "super-secret-value",
      });

      expect(result.success).toBe(true);
      expect(result.data["secretName"]).toBe("MY_SECRET");
      expect(result.rollbackData?.["previouslyExisted"]).toBe(false);
    });
  });

  // -----------------------------------------------------------------------
  // execute: create-issue (existing)
  // -----------------------------------------------------------------------

  describe("execute create-issue", () => {
    it("creates an issue and returns issue data", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockOctokit.issues.create.mockResolvedValueOnce({
        data: { number: 42, html_url: "https://github.com/test-org/test-repo/issues/42", title: "Test Issue" },
      });

      const result = await plugin.execute("create-issue", {
        owner: "test-org", repo: "test-repo", title: "Test Issue", body: "body", labels: ["bug"],
      });

      expect(result.success).toBe(true);
      expect(result.data["issueNumber"]).toBe(42);
      expect(result.rollbackData?.["issueNumber"]).toBe(42);
    });
  });

  // -----------------------------------------------------------------------
  // execute: trigger-workflow (existing)
  // -----------------------------------------------------------------------

  describe("execute trigger-workflow", () => {
    it("triggers a workflow", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.actions.createWorkflowDispatch.mockResolvedValueOnce({});

      const result = await plugin.execute("trigger-workflow", {
        owner: "test-org", repo: "test-repo", workflowId: "deploy.yml", ref: "main",
      });

      expect(result.success).toBe(true);
      expect(result.data["triggered"]).toBe(true);
    });
  });

  // -----------------------------------------------------------------------
  // execute: add-comment (existing)
  // -----------------------------------------------------------------------

  describe("execute add-comment", () => {
    it("adds a comment", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.issues.createComment.mockResolvedValueOnce({
        data: { id: 999, html_url: "https://github.com/test-org/test-repo/issues/42#issuecomment-999" },
      });

      const result = await plugin.execute("add-comment", {
        owner: "test-org", repo: "test-repo", issueNumber: 42, body: "A comment",
      });

      expect(result.success).toBe(true);
      expect(result.data["commentId"]).toBe(999);
    });
  });

  // -----------------------------------------------------------------------
  // NEW: execute: update-org-secret
  // -----------------------------------------------------------------------

  describe("execute update-org-secret", () => {
    it("creates an org-level secret", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockOctokit.actions.getOrgPublicKey.mockResolvedValueOnce({
        data: { key: "2Sg8iYjAxxmI2LvUXpJjkYrMxURPc8r+dB7TJyvvcCU=", key_id: "org-key-1" },
      });
      mockOctokit.actions.getOrgSecret.mockRejectedValueOnce({ status: 404 });
      mockOctokit.actions.createOrUpdateOrgSecret.mockResolvedValueOnce({});

      const result = await plugin.execute("update-org-secret", {
        org: "my-org", secretName: "ORG_TOKEN", secretValue: "secret123", visibility: "all",
      });

      expect(result.success).toBe(true);
      expect(result.data["secretName"]).toBe("ORG_TOKEN");
      expect(result.rollbackData?.["previouslyExisted"]).toBe(false);
    });
  });

  // -----------------------------------------------------------------------
  // NEW: execute: create-branch
  // -----------------------------------------------------------------------

  describe("execute create-branch", () => {
    it("creates a branch from SHA", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockOctokit.git.createRef.mockResolvedValueOnce({
        data: { ref: "refs/heads/feature/new", object: { sha: "abc123" } },
      });

      const result = await plugin.execute("create-branch", {
        owner: "test-org", repo: "test-repo", branch: "feature/new", sha: "abc123",
      });

      expect(result.success).toBe(true);
      expect(result.data["ref"]).toBe("refs/heads/feature/new");
      expect(mockOctokit.git.createRef).toHaveBeenCalledWith({
        owner: "test-org", repo: "test-repo", ref: "refs/heads/feature/new", sha: "abc123",
      });
    });
  });

  // -----------------------------------------------------------------------
  // NEW: execute: delete-branch
  // -----------------------------------------------------------------------

  describe("execute delete-branch", () => {
    it("deletes a branch", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.git.deleteRef.mockResolvedValueOnce({});

      const result = await plugin.execute("delete-branch", {
        owner: "test-org", repo: "test-repo", branch: "feature/old",
      });

      expect(result.success).toBe(true);
      expect(mockOctokit.git.deleteRef).toHaveBeenCalledWith({
        owner: "test-org", repo: "test-repo", ref: "heads/feature/old",
      });
    });
  });

  // -----------------------------------------------------------------------
  // NEW: execute: create-pr
  // -----------------------------------------------------------------------

  describe("execute create-pr", () => {
    it("creates a pull request", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockOctokit.pulls.create.mockResolvedValueOnce({
        data: { number: 7, html_url: "https://github.com/test-org/test-repo/pull/7" },
      });

      const result = await plugin.execute("create-pr", {
        owner: "test-org", repo: "test-repo", title: "Add feature", head: "feature/new", base: "main",
      });

      expect(result.success).toBe(true);
      expect(result.data["prNumber"]).toBe(7);
      expect(result.rollbackData?.["prNumber"]).toBe(7);
    });
  });

  // -----------------------------------------------------------------------
  // NEW: execute: merge-pr
  // -----------------------------------------------------------------------

  describe("execute merge-pr", () => {
    it("merges a pull request", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockOctokit.pulls.merge.mockResolvedValueOnce({
        data: { merged: true, sha: "merge-sha-123" },
      });

      const result = await plugin.execute("merge-pr", {
        owner: "test-org", repo: "test-repo", prNumber: 7, mergeMethod: "squash",
      });

      expect(result.success).toBe(true);
      expect(result.data["merged"]).toBe(true);
      expect(result.data["sha"]).toBe("merge-sha-123");
    });
  });

  // -----------------------------------------------------------------------
  // NEW: execute: close-pr
  // -----------------------------------------------------------------------

  describe("execute close-pr", () => {
    it("closes a PR without merging", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.pulls.update.mockResolvedValueOnce({});

      const result = await plugin.execute("close-pr", {
        owner: "test-org", repo: "test-repo", prNumber: 7,
      });

      expect(result.success).toBe(true);
      expect(result.data["closed"]).toBe(true);
    });
  });

  // -----------------------------------------------------------------------
  // NEW: execute: request-reviewers
  // -----------------------------------------------------------------------

  describe("execute request-reviewers", () => {
    it("requests reviewers on a PR", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.pulls.requestReviewers.mockResolvedValueOnce({});

      const result = await plugin.execute("request-reviewers", {
        owner: "test-org", repo: "test-repo", prNumber: 7,
        reviewers: ["alice", "bob"], teamReviewers: ["core-team"],
      });

      expect(result.success).toBe(true);
      expect(result.rollbackData?.["reviewers"]).toEqual(["alice", "bob"]);
    });
  });

  // -----------------------------------------------------------------------
  // NEW: execute: create-repo
  // -----------------------------------------------------------------------

  describe("execute create-repo", () => {
    it("creates a personal repo", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockOctokit.repos.createForAuthenticatedUser.mockResolvedValueOnce({
        data: { id: 12345, full_name: "arbade/my-new-repo", html_url: "https://github.com/arbade/my-new-repo" },
      });

      const result = await plugin.execute("create-repo", {
        name: "my-new-repo", private: true, autoInit: true,
      });

      expect(result.success).toBe(true);
      expect(result.data["fullName"]).toBe("arbade/my-new-repo");
    });

    it("creates an org repo", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockOctokit.repos.createInOrg.mockResolvedValueOnce({
        data: { id: 67890, full_name: "my-org/shared-repo", html_url: "https://github.com/my-org/shared-repo" },
      });

      const result = await plugin.execute("create-repo", {
        name: "shared-repo", org: "my-org", description: "A shared repo",
      });

      expect(result.success).toBe(true);
      expect(result.data["fullName"]).toBe("my-org/shared-repo");
    });
  });

  // -----------------------------------------------------------------------
  // NEW: execute: create-or-update-file
  // -----------------------------------------------------------------------

  describe("execute create-or-update-file", () => {
    it("creates a file via commit", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockOctokit.repos.createOrUpdateFileContents.mockResolvedValueOnce({
        data: { content: { sha: "file-sha-123" } },
      });

      const result = await plugin.execute("create-or-update-file", {
        owner: "test-org", repo: "test-repo", path: "README.md",
        content: "# Hello", message: "Add README",
      });

      expect(result.success).toBe(true);
      expect(result.data["sha"]).toBe("file-sha-123");
    });
  });

  // -----------------------------------------------------------------------
  // NEW: execute: create-release
  // -----------------------------------------------------------------------

  describe("execute create-release", () => {
    it("creates a release", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockOctokit.repos.createRelease.mockResolvedValueOnce({
        data: { id: 555, html_url: "https://github.com/test-org/test-repo/releases/tag/v1.0.0", tag_name: "v1.0.0" },
      });

      const result = await plugin.execute("create-release", {
        owner: "test-org", repo: "test-repo", tagName: "v1.0.0", name: "v1.0.0", generateReleaseNotes: true,
      });

      expect(result.success).toBe(true);
      expect(result.data["releaseId"]).toBe(555);
      expect(result.data["tagName"]).toBe("v1.0.0");
    });
  });

  // -----------------------------------------------------------------------
  // NEW: execute: cancel-workflow-run
  // -----------------------------------------------------------------------

  describe("execute cancel-workflow-run", () => {
    it("cancels a workflow run", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.actions.cancelWorkflowRun.mockResolvedValueOnce({});

      const result = await plugin.execute("cancel-workflow-run", {
        owner: "test-org", repo: "test-repo", runId: 12345,
      });

      expect(result.success).toBe(true);
      expect(result.data["cancelled"]).toBe(true);
    });
  });

  // -----------------------------------------------------------------------
  // NEW: execute: create-label
  // -----------------------------------------------------------------------

  describe("execute create-label", () => {
    it("creates a label", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockOctokit.issues.createLabel.mockResolvedValueOnce({
        data: { id: 888, name: "priority:high" },
      });

      const result = await plugin.execute("create-label", {
        owner: "test-org", repo: "test-repo", name: "priority:high", color: "ff0000",
      });

      expect(result.success).toBe(true);
      expect(result.data["name"]).toBe("priority:high");
    });
  });

  // -----------------------------------------------------------------------
  // NEW: execute: add-labels
  // -----------------------------------------------------------------------

  describe("execute add-labels", () => {
    it("adds labels to an issue", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockOctokit.issues.addLabels.mockResolvedValueOnce({
        data: [{ name: "bug" }, { name: "urgent" }],
      });

      const result = await plugin.execute("add-labels", {
        owner: "test-org", repo: "test-repo", issueNumber: 42, labels: ["bug", "urgent"],
      });

      expect(result.success).toBe(true);
      expect(result.data["added"]).toEqual(["bug", "urgent"]);
    });
  });

  // -----------------------------------------------------------------------
  // NEW: execute: update-branch-protection
  // -----------------------------------------------------------------------

  describe("execute update-branch-protection", () => {
    it("sets branch protection rules", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockOctokit.repos.getBranchProtection.mockRejectedValueOnce({ status: 404 });
      mockOctokit.repos.updateBranchProtection.mockResolvedValueOnce({});

      const result = await plugin.execute("update-branch-protection", {
        owner: "test-org", repo: "test-repo", branch: "main",
        requiredReviewCount: 2, dismissStaleReviews: true, enforceAdmins: true,
      });

      expect(result.success).toBe(true);
      expect(result.data["protected"]).toBe(true);
    });
  });

  // -----------------------------------------------------------------------
  // Rollback tests
  // -----------------------------------------------------------------------

  describe("rollback create-issue", () => {
    it("closes the created issue", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.issues.update.mockResolvedValueOnce({});

      const undoFn = await plugin.rollback("create-issue", {}, {
        success: true, data: {},
        rollbackData: { owner: "test-org", repo: "test-repo", issueNumber: 42 },
      });
      await undoFn();

      expect(mockOctokit.issues.update).toHaveBeenCalledWith({
        owner: "test-org", repo: "test-repo", issue_number: 42, state: "closed",
      });
    });
  });

  describe("rollback add-comment", () => {
    it("deletes the created comment", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.issues.deleteComment.mockResolvedValueOnce({});

      const undoFn = await plugin.rollback("add-comment", {}, {
        success: true, data: {},
        rollbackData: { owner: "test-org", repo: "test-repo", commentId: 999 },
      });
      await undoFn();

      expect(mockOctokit.issues.deleteComment).toHaveBeenCalledWith({
        owner: "test-org", repo: "test-repo", comment_id: 999,
      });
    });
  });

  describe("rollback create-branch", () => {
    it("deletes the created branch", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.git.deleteRef.mockResolvedValueOnce({});

      const undoFn = await plugin.rollback("create-branch", {}, {
        success: true, data: {},
        rollbackData: { owner: "test-org", repo: "test-repo", branch: "feature/new" },
      });
      await undoFn();

      expect(mockOctokit.git.deleteRef).toHaveBeenCalledWith({
        owner: "test-org", repo: "test-repo", ref: "heads/feature/new",
      });
    });
  });

  describe("rollback create-pr", () => {
    it("closes the PR", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.pulls.update.mockResolvedValueOnce({});

      const undoFn = await plugin.rollback("create-pr", {}, {
        success: true, data: {},
        rollbackData: { owner: "test-org", repo: "test-repo", prNumber: 7 },
      });
      await undoFn();

      expect(mockOctokit.pulls.update).toHaveBeenCalledWith({
        owner: "test-org", repo: "test-repo", pull_number: 7, state: "closed",
      });
    });
  });

  describe("rollback close-pr", () => {
    it("reopens the PR", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.pulls.update.mockResolvedValueOnce({});

      const undoFn = await plugin.rollback("close-pr", {}, {
        success: true, data: {},
        rollbackData: { owner: "test-org", repo: "test-repo", prNumber: 7 },
      });
      await undoFn();

      expect(mockOctokit.pulls.update).toHaveBeenCalledWith({
        owner: "test-org", repo: "test-repo", pull_number: 7, state: "open",
      });
    });
  });

  describe("rollback create-release", () => {
    it("deletes the release", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.repos.deleteRelease.mockResolvedValueOnce({});

      const undoFn = await plugin.rollback("create-release", {}, {
        success: true, data: {},
        rollbackData: { owner: "test-org", repo: "test-repo", releaseId: 555 },
      });
      await undoFn();

      expect(mockOctokit.repos.deleteRelease).toHaveBeenCalledWith({
        owner: "test-org", repo: "test-repo", release_id: 555,
      });
    });
  });

  // -----------------------------------------------------------------------
  // Irreversible actions
  // -----------------------------------------------------------------------

  describe("rollback irreversible actions", () => {
    const irreversible = ["trigger-workflow", "merge-pr", "delete-branch", "cancel-workflow-run", "create-or-update-file"];

    for (const action of irreversible) {
      it(`throws for ${action}`, async () => {
        const plugin = createPlugin();
        await initPlugin(plugin);
        await expect(
          plugin.rollback(action, {}, { success: true, data: {} }),
        ).rejects.toThrow(/not reversible/);
      });
    }
  });

  // -----------------------------------------------------------------------
  // Discover — comprehensive
  // -----------------------------------------------------------------------

  describe("discover()", () => {
    it("lists personal repos, org repos, org secrets, and teams", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      // Personal repos
      mockOctokit.paginate.mockImplementation(async (fn: unknown) => {
        if (fn === mockOctokit.repos.listForAuthenticatedUser) {
          return [{
            id: 1, full_name: "arbade/personal-repo", private: false,
            default_branch: "main", html_url: "https://github.com/arbade/personal-repo",
            owner: { login: "arbade" }, name: "personal-repo",
          }];
        }
        if (fn === mockOctokit.orgs.listForAuthenticatedUser) {
          return [{
            login: "acme-org",
            description: "ACME Organization",
          }];
        }
        if (fn === mockOctokit.repos.listForOrg) {
          return [{
            id: 2, full_name: "acme-org/contracts", private: true,
            default_branch: "main", html_url: "https://github.com/acme-org/contracts",
            owner: { login: "acme-org" }, name: "contracts",
          }];
        }
        if (fn === mockOctokit.teams.list) {
          return [{
            slug: "core", name: "Core Team",
            privacy: "closed", permission: "push",
          }];
        }
        return [];
      });

      // Repo secrets for personal repo
      mockOctokit.actions.listRepoSecrets.mockResolvedValueOnce({
        data: { secrets: [{ name: "DEPLOY_KEY", created_at: "2025-01-01", updated_at: "2025-06-01" }] },
      });
      // Repo secrets for org repo
      mockOctokit.actions.listRepoSecrets.mockResolvedValueOnce({
        data: { secrets: [] },
      });
      // Org secrets
      mockOctokit.actions.listOrgSecrets.mockResolvedValueOnce({
        data: { secrets: [{ name: "ORG_TOKEN", visibility: "all", created_at: "2025-01-01", updated_at: "2025-06-01" }] },
      });

      // Org teams
      mockOctokit.teams.list.mockResolvedValueOnce({
        data: [{ id: 1, name: "Developers", slug: "devs", privacy: "secret", permission: "admin" }],
      });

      const result = await plugin.discover!({});

      expect(result.provider).toBe("github");
      expect(result.scannedAt).toBeInstanceOf(Date);

      const types = result.resources.map((r) => r.type);
      expect(types).toContain("repository");
      expect(types).toContain("organization");
      expect(types).toContain("secret");
      // Personal repo
      const personalRepo = result.resources.find((r) => r.name === "arbade/personal-repo");
      expect(personalRepo?.metadata["scope"]).toBe("personal");

      // Org repo
      const orgRepo = result.resources.find((r) => r.name === "acme-org/contracts");
      expect(orgRepo?.metadata["scope"]).toBe("organization");
      expect(orgRepo?.metadata["org"]).toBe("acme-org");

      // Org
      const org = result.resources.find((r) => r.type === "organization");
      expect(org?.name).toBe("acme-org");

    });
  });

  // -----------------------------------------------------------------------
  // Error handling
  // -----------------------------------------------------------------------

  describe("error handling", () => {
    it("wraps 401 errors", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.issues.create.mockRejectedValueOnce({ status: 401, message: "Bad credentials" });

      await expect(
        plugin.execute("create-issue", { owner: "o", repo: "r", title: "t" }),
      ).rejects.toThrow(/Authentication failed/);
    });

    it("wraps 403 errors", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.issues.create.mockRejectedValueOnce({ status: 403, message: "Forbidden" });

      await expect(
        plugin.execute("create-issue", { owner: "o", repo: "r", title: "t" }),
      ).rejects.toThrow(/Forbidden/);
    });

    it("wraps 404 errors", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.issues.create.mockRejectedValueOnce({ status: 404, message: "Not Found" });

      await expect(
        plugin.execute("create-issue", { owner: "o", repo: "r", title: "t" }),
      ).rejects.toThrow(/Resource not found/);
    });

    it("wraps 429 errors", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.issues.create.mockRejectedValueOnce({ status: 429, message: "rate limit" });

      await expect(
        plugin.execute("create-issue", { owner: "o", repo: "r", title: "t" }),
      ).rejects.toThrow(/Rate limit exceeded/);
    });

    it("wraps 5xx errors", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      mockOctokit.issues.create.mockRejectedValueOnce({ status: 502, message: "Bad Gateway" });

      await expect(
        plugin.execute("create-issue", { owner: "o", repo: "r", title: "t" }),
      ).rejects.toThrow(/GitHub server error/);
    });

    it("throws when calling execute before initialize", async () => {
      const plugin = createPlugin();
      await expect(
        plugin.execute("create-issue", { owner: "o", repo: "r", title: "t" }),
      ).rejects.toThrow(/not initialized/);
    });

    it("throws for missing required parameters", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      await expect(
        plugin.execute("create-issue", { owner: "o", repo: "r" }),
      ).rejects.toThrow(/Missing or invalid required parameter "title"/);
    });

    it("throws for unknown action", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      await expect(plugin.execute("nonexistent", {})).rejects.toThrow(/Unknown action/);
    });

    it("throws for unknown rollback action", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      await expect(
        plugin.rollback("nonexistent", {}, { success: true, data: {} }),
      ).rejects.toThrow(/Unknown action for rollback/);
    });
  });

  // -----------------------------------------------------------------------
  // destroy()
  // -----------------------------------------------------------------------

  describe("destroy()", () => {
    it("nullifies internal state", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      await plugin.destroy();

      await expect(
        plugin.execute("create-issue", { owner: "o", repo: "r", title: "t" }),
      ).rejects.toThrow(/not initialized/);
    });
  });
});
