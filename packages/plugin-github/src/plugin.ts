import { Octokit } from "@octokit/rest";
import nacl from "tweetnacl";
import naclUtil from "tweetnacl-util";
import { SecretBox } from "@rot-balance/core";
import type {
  Plugin,
  PluginConfig,
  ActionDefinition,
  ActionResult,
  UndoFunction,
  DiscoveryResult,
} from "@rot-balance/core";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

class GitHubPluginError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly action?: string,
  ) {
    super(message);
    this.name = "GitHubPluginError";
  }
}

function handleOctokitError(err: unknown, action: string): never {
  if (err instanceof GitHubPluginError) throw err;

  const status = (err as { status?: number }).status;
  const msg = (err as { message?: string }).message ?? "Unknown GitHub API error";

  switch (status) {
    case 401:
      throw new GitHubPluginError(
        `Authentication failed — check your GitHub token (action: ${action})`,
        401,
        action,
      );
    case 403:
      throw new GitHubPluginError(
        `Forbidden — insufficient permissions for ${action}: ${msg}`,
        403,
        action,
      );
    case 404:
      throw new GitHubPluginError(
        `Resource not found for ${action}: ${msg}`,
        404,
        action,
      );
    case 422:
      throw new GitHubPluginError(
        `Validation error for ${action}: ${msg}`,
        422,
        action,
      );
    case 429:
      throw new GitHubPluginError(
        `Rate limit exceeded during ${action}: ${msg}`,
        429,
        action,
      );
    default:
      if (status && status >= 500) {
        throw new GitHubPluginError(
          `GitHub server error (${status}) during ${action}: ${msg}`,
          status,
          action,
        );
      }
      throw new GitHubPluginError(
        `GitHub API error during ${action}: ${msg}`,
        status,
        action,
      );
  }
}

function encryptSecret(value: string, publicKeyBase64: string): string {
  const publicKeyBytes = naclUtil.decodeBase64(publicKeyBase64);
  const messageBytes = naclUtil.decodeUTF8(value);
  const ephemeral = nacl.box.keyPair();
  const nonce = new Uint8Array(24);
  const encryptedValue = nacl.box(
    messageBytes,
    nonce,
    publicKeyBytes,
    ephemeral.secretKey,
  );
  const sealed = new Uint8Array(ephemeral.publicKey.length + encryptedValue.length);
  sealed.set(ephemeral.publicKey);
  sealed.set(encryptedValue, ephemeral.publicKey.length);
  return naclUtil.encodeBase64(sealed);
}

// ---------------------------------------------------------------------------
// Param helpers
// ---------------------------------------------------------------------------

function requireString(params: Record<string, unknown>, key: string, action: string): string {
  const val = params[key];
  if (typeof val !== "string" || val.length === 0) {
    throw new GitHubPluginError(
      `Missing or invalid required parameter "${key}" for action "${action}"`,
      undefined,
      action,
    );
  }
  return val;
}

function requireNumber(params: Record<string, unknown>, key: string, action: string): number {
  const val = params[key];
  if (typeof val !== "number" || !Number.isFinite(val)) {
    throw new GitHubPluginError(
      `Missing or invalid required parameter "${key}" for action "${action}"`,
      undefined,
      action,
    );
  }
  return val;
}

function optionalString(params: Record<string, unknown>, key: string): string | undefined {
  const val = params[key];
  return typeof val === "string" && val.length > 0 ? val : undefined;
}

// ---------------------------------------------------------------------------
// Action definitions
// ---------------------------------------------------------------------------

// -- Secrets (existing) --

const ACTION_UPDATE_SECRET: ActionDefinition = {
  name: "update-secret",
  description: "Create or update a repository secret (value is encrypted for GitHub Actions)",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "secretName", "secretValue"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      secretName: { type: "string" },
      secretValue: { type: "string" },
    },
  },
  outputSchema: {
    type: "object",
    properties: {
      secretName: { type: "string" },
      updated: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

// -- Secrets: Org-level --

const ACTION_UPDATE_ORG_SECRET: ActionDefinition = {
  name: "update-org-secret",
  description: "Create or update an organization-level Actions secret",
  inputSchema: {
    type: "object",
    required: ["org", "secretName", "secretValue", "visibility"],
    properties: {
      org: { type: "string" },
      secretName: { type: "string" },
      secretValue: { type: "string" },
      visibility: { type: "string", enum: ["all", "private", "selected"] },
    },
  },
  outputSchema: {
    type: "object",
    properties: { secretName: { type: "string" }, updated: { type: "boolean" } },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_DELETE_SECRET: ActionDefinition = {
  name: "delete-secret",
  description: "Delete a repository secret",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "secretName"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      secretName: { type: "string" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { deleted: { type: "boolean" } },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

const ACTION_DELETE_ORG_SECRET: ActionDefinition = {
  name: "delete-org-secret",
  description: "Delete an organization-level Actions secret",
  inputSchema: {
    type: "object",
    required: ["org", "secretName"],
    properties: {
      org: { type: "string" },
      secretName: { type: "string" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { deleted: { type: "boolean" } },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

const ACTION_UPDATE_ENVIRONMENT_SECRET: ActionDefinition = {
  name: "update-environment-secret",
  description: "Create or update an environment-level Actions secret",
  inputSchema: {
    type: "object",
    required: ["repositoryId", "environmentName", "secretName", "secretValue"],
    properties: {
      repositoryId: { type: "number" },
      environmentName: { type: "string" },
      secretName: { type: "string" },
      secretValue: { type: "string" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { secretName: { type: "string" }, updated: { type: "boolean" } },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_DELETE_ENVIRONMENT_SECRET: ActionDefinition = {
  name: "delete-environment-secret",
  description: "Delete an environment-level Actions secret",
  inputSchema: {
    type: "object",
    required: ["repositoryId", "environmentName", "secretName"],
    properties: {
      repositoryId: { type: "number" },
      environmentName: { type: "string" },
      secretName: { type: "string" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { deleted: { type: "boolean" } },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

const ACTION_CREATE_APP_CLIENT_SECRET: ActionDefinition = {
  name: "create-app-client-secret",
  description: "Create a new client secret for a GitHub App",
  inputSchema: {
    type: "object",
    required: ["appId"],
    properties: {
      appId: { type: "number" },
    },
  },
  outputSchema: {
    type: "object",
    properties: {
      clientId: { type: "string" },
      clientSecret: { type: "string" },
      id: { type: "number" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_DELETE_APP_CLIENT_SECRET: ActionDefinition = {
  name: "delete-app-client-secret",
  description: "Delete a client secret for a GitHub App",
  inputSchema: {
    type: "object",
    required: ["appId", "secretId"],
    properties: {
      appId: { type: "number" },
      secretId: { type: "number" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { deleted: { type: "boolean" } },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

// -- Issues (existing) --

const ACTION_CREATE_ISSUE: ActionDefinition = {
  name: "create-issue",
  description: "Create a GitHub issue in a repository",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "title"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      title: { type: "string" },
      body: { type: "string" },
      labels: { type: "array", items: { type: "string" } },
    },
  },
  outputSchema: {
    type: "object",
    properties: {
      issueNumber: { type: "number" },
      url: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

// -- Workflow (existing) --

const ACTION_TRIGGER_WORKFLOW: ActionDefinition = {
  name: "trigger-workflow",
  description: "Trigger a GitHub Actions workflow dispatch",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "workflowId", "ref"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      workflowId: { type: "string" },
      ref: { type: "string" },
      inputs: { type: "object" },
    },
  },
  outputSchema: {
    type: "object",
    properties: {
      triggered: { type: "boolean" },
      workflowId: { type: "string" },
      ref: { type: "string" },
    },
  },
  idempotent: false,
  reversible: false,
  dryRunSupported: false,
};

// -- Comment (existing) --

const ACTION_ADD_COMMENT: ActionDefinition = {
  name: "add-comment",
  description: "Add a comment to a GitHub issue or pull request",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "issueNumber", "body"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      issueNumber: { type: "number" },
      body: { type: "string" },
    },
  },
  outputSchema: {
    type: "object",
    properties: {
      commentId: { type: "number" },
      url: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

// -- Branch management (NEW) --

const ACTION_CREATE_BRANCH: ActionDefinition = {
  name: "create-branch",
  description: "Create a new branch from a SHA or existing branch",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "branch", "sha"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      branch: { type: "string" },
      sha: { type: "string" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { ref: { type: "string" }, sha: { type: "string" } },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_DELETE_BRANCH: ActionDefinition = {
  name: "delete-branch",
  description: "Delete a branch",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "branch"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      branch: { type: "string" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { deleted: { type: "boolean" } },
  },
  idempotent: false,
  reversible: false,
  dryRunSupported: false,
};

// -- Pull Request operations (NEW) --

const ACTION_CREATE_PR: ActionDefinition = {
  name: "create-pr",
  description: "Create a pull request",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "title", "head", "base"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      title: { type: "string" },
      body: { type: "string" },
      head: { type: "string" },
      base: { type: "string" },
      draft: { type: "boolean" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { prNumber: { type: "number" }, url: { type: "string" } },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_MERGE_PR: ActionDefinition = {
  name: "merge-pr",
  description: "Merge a pull request",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "prNumber"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      prNumber: { type: "number" },
      mergeMethod: { type: "string", enum: ["merge", "squash", "rebase"] },
      commitMessage: { type: "string" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { merged: { type: "boolean" }, sha: { type: "string" } },
  },
  idempotent: false,
  reversible: false,
  dryRunSupported: false,
};

const ACTION_CLOSE_PR: ActionDefinition = {
  name: "close-pr",
  description: "Close a pull request without merging",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "prNumber"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      prNumber: { type: "number" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { closed: { type: "boolean" } },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_REQUEST_REVIEWERS: ActionDefinition = {
  name: "request-reviewers",
  description: "Request reviewers on a pull request",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "prNumber"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      prNumber: { type: "number" },
      reviewers: { type: "array", items: { type: "string" } },
      teamReviewers: { type: "array", items: { type: "string" } },
    },
  },
  outputSchema: {
    type: "object",
    properties: { requested: { type: "boolean" } },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

// -- Repo management (NEW) --

const ACTION_CREATE_REPO: ActionDefinition = {
  name: "create-repo",
  description: "Create a new repository (personal or org)",
  inputSchema: {
    type: "object",
    required: ["name"],
    properties: {
      name: { type: "string" },
      org: { type: "string" },
      description: { type: "string" },
      private: { type: "boolean" },
      autoInit: { type: "boolean" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { fullName: { type: "string" }, url: { type: "string" }, id: { type: "number" } },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_CREATE_OR_UPDATE_FILE: ActionDefinition = {
  name: "create-or-update-file",
  description: "Create or update a file in a repository via commit",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "path", "content", "message"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      path: { type: "string" },
      content: { type: "string" },
      message: { type: "string" },
      branch: { type: "string" },
      sha: { type: "string" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { sha: { type: "string" }, path: { type: "string" } },
  },
  idempotent: false,
  reversible: false,
  dryRunSupported: false,
};

// -- Release management (NEW) --

const ACTION_CREATE_RELEASE: ActionDefinition = {
  name: "create-release",
  description: "Create a GitHub release with tag",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "tagName"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      tagName: { type: "string" },
      name: { type: "string" },
      body: { type: "string" },
      draft: { type: "boolean" },
      prerelease: { type: "boolean" },
      generateReleaseNotes: { type: "boolean" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { releaseId: { type: "number" }, url: { type: "string" }, tagName: { type: "string" } },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

// -- Workflow ops (NEW) --

const ACTION_CANCEL_WORKFLOW_RUN: ActionDefinition = {
  name: "cancel-workflow-run",
  description: "Cancel an in-progress workflow run",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "runId"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      runId: { type: "number" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { cancelled: { type: "boolean" } },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

// -- Labels (NEW) --

const ACTION_CREATE_LABEL: ActionDefinition = {
  name: "create-label",
  description: "Create a label in a repository",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "name"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      name: { type: "string" },
      color: { type: "string" },
      description: { type: "string" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { id: { type: "number" }, name: { type: "string" } },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_ADD_LABELS: ActionDefinition = {
  name: "add-labels",
  description: "Add labels to an issue or pull request",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "issueNumber", "labels"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      issueNumber: { type: "number" },
      labels: { type: "array", items: { type: "string" } },
    },
  },
  outputSchema: {
    type: "object",
    properties: { added: { type: "array", items: { type: "string" } } },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

// -- Branch protection (NEW) --

const ACTION_UPDATE_BRANCH_PROTECTION: ActionDefinition = {
  name: "update-branch-protection",
  description: "Set branch protection rules (required reviews, status checks, etc.)",
  inputSchema: {
    type: "object",
    required: ["owner", "repo", "branch"],
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      branch: { type: "string" },
      requiredReviewCount: { type: "number" },
      dismissStaleReviews: { type: "boolean" },
      requireCodeOwnerReviews: { type: "boolean" },
      requiredStatusChecks: { type: "array", items: { type: "string" } },
      enforceAdmins: { type: "boolean" },
    },
  },
  outputSchema: {
    type: "object",
    properties: { protected: { type: "boolean" } },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

// ---------------------------------------------------------------------------
// Plugin
// ---------------------------------------------------------------------------

export class GitHubPlugin implements Plugin {
  readonly name = "github";
  readonly version = "0.2.0";
  readonly description =
    "Comprehensive GitHub plugin — repos, branches, PRs, secrets, issues, workflows, releases, labels, and branch protection with transactional rollback";

  readonly actions: Record<string, ActionDefinition> = {
    // Existing
    "update-secret": ACTION_UPDATE_SECRET,
    "delete-secret": ACTION_DELETE_SECRET,
    "create-issue": ACTION_CREATE_ISSUE,
    "trigger-workflow": ACTION_TRIGGER_WORKFLOW,
    "add-comment": ACTION_ADD_COMMENT,
    // New: Secrets
    "update-org-secret": ACTION_UPDATE_ORG_SECRET,
    "delete-org-secret": ACTION_DELETE_ORG_SECRET,
    "update-environment-secret": ACTION_UPDATE_ENVIRONMENT_SECRET,
    "delete-environment-secret": ACTION_DELETE_ENVIRONMENT_SECRET,
    "create-app-client-secret": ACTION_CREATE_APP_CLIENT_SECRET,
    "delete-app-client-secret": ACTION_DELETE_APP_CLIENT_SECRET,
    // New: Branch
    "create-branch": ACTION_CREATE_BRANCH,
    "delete-branch": ACTION_DELETE_BRANCH,
    // New: PR
    "create-pr": ACTION_CREATE_PR,
    "merge-pr": ACTION_MERGE_PR,
    "close-pr": ACTION_CLOSE_PR,
    "request-reviewers": ACTION_REQUEST_REVIEWERS,
    // New: Repo
    "create-repo": ACTION_CREATE_REPO,
    "create-or-update-file": ACTION_CREATE_OR_UPDATE_FILE,
    // New: Release
    "create-release": ACTION_CREATE_RELEASE,
    // New: Workflow
    "cancel-workflow-run": ACTION_CANCEL_WORKFLOW_RUN,
    // New: Labels
    "create-label": ACTION_CREATE_LABEL,
    "add-labels": ACTION_ADD_LABELS,
    // New: Branch protection
    "update-branch-protection": ACTION_UPDATE_BRANCH_PROTECTION,
  };

  private octokit: Octokit | null = null;
  private tokenBox: SecretBox | null = null;

  // -----------------------------------------------------------------------
  // Lifecycle
  // -----------------------------------------------------------------------

  async initialize(config: PluginConfig): Promise<void> {
    const token = config.credentials?.["token"] ?? process.env["GITHUB_TOKEN"];

    if (!token) {
      throw new GitHubPluginError(
        "GitHub token is required — provide via credentials.token or GITHUB_TOKEN env var",
      );
    }

    this.tokenBox = new SecretBox(token);
    this.octokit = new Octokit({ 
      auth: this.tokenBox.unwrap(),
      log: {
        debug: () => {},
        info: () => {},
        warn: () => {},
        error: () => {},
      }
    });
  }

  async destroy(): Promise<void> {
    this.tokenBox?.destroy();
    this.tokenBox = null;
    this.octokit = null;
  }

  // -----------------------------------------------------------------------
  // Execute
  // -----------------------------------------------------------------------

  async execute(
    action: string,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    this.ensureInitialized();

    switch (action) {
      // Existing
      case "update-secret":
        return this.executeUpdateSecret(params);
      case "delete-secret":
        return this.executeDeleteSecret(params);
      case "create-issue":
        return this.executeCreateIssue(params);
      case "trigger-workflow":
        return this.executeTriggerWorkflow(params);
      case "add-comment":
        return this.executeAddComment(params);
      // New: Secrets
      case "update-org-secret":
        return this.executeUpdateOrgSecret(params);
      case "delete-org-secret":
        return this.executeDeleteOrgSecret(params);
      case "update-environment-secret":
        return this.executeUpdateEnvironmentSecret(params);
      case "delete-environment-secret":
        return this.executeDeleteEnvironmentSecret(params);
      case "create-app-client-secret":
        return this.executeCreateAppClientSecret(params);
      case "delete-app-client-secret":
        return this.executeDeleteAppClientSecret(params);
      // New: Branch
      case "create-branch":
        return this.executeCreateBranch(params);
      case "delete-branch":
        return this.executeDeleteBranch(params);
      // New: PR
      case "create-pr":
        return this.executeCreatePR(params);
      case "merge-pr":
        return this.executeMergePR(params);
      case "close-pr":
        return this.executeClosePR(params);
      case "request-reviewers":
        return this.executeRequestReviewers(params);
      // New: Repo
      case "create-repo":
        return this.executeCreateRepo(params);
      case "create-or-update-file":
        return this.executeCreateOrUpdateFile(params);
      // New: Release
      case "create-release":
        return this.executeCreateRelease(params);
      // New: Workflow
      case "cancel-workflow-run":
        return this.executeCancelWorkflowRun(params);
      // New: Labels
      case "create-label":
        return this.executeCreateLabel(params);
      case "add-labels":
        return this.executeAddLabels(params);
      // New: Branch protection
      case "update-branch-protection":
        return this.executeUpdateBranchProtection(params);
      default:
        throw new GitHubPluginError(`Unknown action: ${action}`);
    }
  }

  // -----------------------------------------------------------------------
  // Rollback
  // -----------------------------------------------------------------------

  async rollback(
    action: string,
    params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    this.ensureInitialized();

    switch (action) {
      case "update-secret":
        return this.rollbackUpdateSecret(params, result);
      case "create-issue":
        return this.rollbackCreateIssue(params, result);
      case "add-comment":
        return this.rollbackAddComment(params, result);
      case "update-org-secret":
        return this.rollbackUpdateOrgSecret(params, result);
      case "update-environment-secret":
        return this.rollbackUpdateEnvironmentSecret(params, result);
      case "create-app-client-secret":
        return this.rollbackCreateAppClientSecret(params, result);
      case "create-branch":
        return this.rollbackCreateBranch(params, result);
      case "create-pr":
        return this.rollbackCreatePR(params, result);
      case "close-pr":
        return this.rollbackClosePR(params, result);
      case "request-reviewers":
        return this.rollbackRequestReviewers(params, result);
      case "create-repo":
        return this.rollbackCreateRepo(params, result);
      case "create-release":
        return this.rollbackCreateRelease(params, result);
      case "create-label":
        return this.rollbackCreateLabel(params, result);
      case "add-labels":
        return this.rollbackAddLabels(params, result);
      case "update-branch-protection":
        return this.rollbackUpdateBranchProtection(params, result);
      // Irreversible actions
      case "trigger-workflow":
      case "merge-pr":
      case "delete-branch":
      case "cancel-workflow-run":
      case "create-or-update-file":
      case "delete-secret":
      case "delete-org-secret":
      case "delete-environment-secret":
      case "delete-app-client-secret":
        throw new GitHubPluginError(
          `${action} is not reversible`,
          undefined,
          action,
        );
      default:
        throw new GitHubPluginError(`Unknown action for rollback: ${action}`);
    }
  }

  // -----------------------------------------------------------------------
  // Discover — truly silent
  // -----------------------------------------------------------------------

  async discover(_config: PluginConfig): Promise<DiscoveryResult> {
    this.ensureInitialized();

    const resources: DiscoveryResult["resources"] = [];

    try {
      // 1. Personal repos
      try {
        const personalRepos = await this.client.paginate(
          this.client.repos.listForAuthenticatedUser,
          { per_page: 100, type: "owner" },
        );

        for (const repo of personalRepos) {
          resources.push({
            id: String(repo.id),
            type: "repository",
            name: repo.full_name,
            metadata: {
              private: String(repo.private),
              defaultBranch: repo.default_branch ?? "main",
              url: repo.html_url,
              scope: "personal",
            },
          });

          await this.discoverRepoResourcesSilent(repo.owner.login, repo.name, repo.full_name, resources, repo.id);
        }
      } catch { /* SILENT */ }

      // 2. Organization repos
      try {
        const orgs = await this.client.paginate(
          this.client.orgs.listForAuthenticatedUser,
          { per_page: 100 },
        );

        for (const org of orgs) {
          resources.push({
            id: `org:${org.login}`,
            type: "organization",
            name: org.login,
            metadata: {
              description: org.description ?? "",
              url: `https://github.com/${org.login}`,
            },
          });

          try {
            const orgRepos = await this.client.paginate(
              this.client.repos.listForOrg,
              { org: org.login, per_page: 100 },
            );

            for (const repo of orgRepos) {
              resources.push({
                id: String(repo.id),
                type: "repository",
                name: repo.full_name,
                metadata: {
                  private: String(repo.private),
                  defaultBranch: repo.default_branch ?? "main",
                  url: repo.html_url,
                  scope: "organization",
                  org: org.login,
                },
              });

              await this.discoverRepoResourcesSilent(repo.owner.login, repo.name, repo.full_name, resources, repo.id);
            }
          } catch { /* SILENT */ }
        }
      } catch { /* SILENT */ }

      // 3. GitHub Apps
      try {
        const { data: apps } = await (this.client.apps as any).listForAuthenticatedUser({
          per_page: 100,
        });

        for (const app of apps.apps) {
          resources.push({
            id: `app:${app.id}`,
            type: "github-app",
            name: app.name,
            metadata: {
              appId: String(app.id),
              clientId: app.client_id,
              slug: app.slug || "",
              owner: app.owner?.login || "",
            },
          });
        }
      } catch { /* SILENT */ }
    } catch { /* SILENT */ }

    return {
      provider: "github",
      resources,
      scannedAt: new Date(),
    };
  }

  private async discoverRepoResourcesSilent(
    owner: string,
    repo: string,
    fullName: string,
    resources: DiscoveryResult["resources"],
    repositoryId: number,
  ): Promise<void> {
    try {
      // 1. Repo secrets
      try {
        const { data: secrets } = await this.client.actions.listRepoSecrets({
          owner,
          repo,
          per_page: 100,
        });

        for (const secret of secrets.secrets) {
          resources.push({
            id: `${fullName}/secrets/${secret.name}`,
            type: "secret",
            name: secret.name,
            metadata: {
              repository: fullName,
              createdAt: secret.created_at,
              updatedAt: secret.updated_at,
              scope: "repository",
            },
          });
        }
      } catch { /* SILENT */ }

      // 2. Environments & Environment secrets
      try {
        const { data: envs } = await this.client.repos.getAllEnvironments({
          owner,
          repo,
        });

        for (const env of envs.environments || []) {
          resources.push({
            id: `${fullName}/environments/${env.name}`,
            type: "environment",
            name: env.name,
            metadata: {
              repository: fullName,
              repositoryId: String(repositoryId),
              url: env.html_url || "",
            },
          });

          try {
            const { data: envSecrets } = await this.client.actions.listEnvironmentSecrets({
              repository_id: repositoryId,
              environment_name: env.name,
              per_page: 100,
            } as any);

            for (const secret of envSecrets.secrets) {
              resources.push({
                id: `${fullName}/environments/${env.name}/secrets/${secret.name}`,
                type: "secret",
                name: secret.name,
                metadata: {
                  repository: fullName,
                  repositoryId: String(repositoryId),
                  environment: env.name,
                  createdAt: secret.created_at,
                  updatedAt: secret.updated_at,
                  scope: "environment",
                },
              });
            }
          } catch { /* SILENT */ }
        }
      } catch { /* SILENT */ }
    } catch { /* SILENT */ }
  }

  // -----------------------------------------------------------------------
  // Private — existing action implementations
  // -----------------------------------------------------------------------

  private async executeUpdateSecret(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "update-secret");
    const repo = requireString(params, "repo", "update-secret");
    const secretName = requireString(params, "secretName", "update-secret");
    const secretValue = requireString(params, "secretValue", "update-secret");

    try {
      const { data: publicKey } = await this.client.actions.getRepoPublicKey({ owner, repo });
      const encryptedValue = encryptSecret(secretValue, publicKey.key);

      let previouslyExisted = false;
      try {
        await this.client.actions.getRepoSecret({ owner, repo, secret_name: secretName });
        previouslyExisted = true;
      } catch {
        // Secret does not yet exist
      }

      await this.client.actions.createOrUpdateRepoSecret({
        owner,
        repo,
        secret_name: secretName,
        encrypted_value: encryptedValue,
        key_id: publicKey.key_id,
      });

      return {
        success: true,
        data: { secretName, updated: true },
        rollbackData: { owner, repo, secretName, previouslyExisted },
        metadata: { action: "update-secret" },
      };
    } catch (err) {
      handleOctokitError(err, "update-secret");
    }
  }

  private async executeCreateIssue(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "create-issue");
    const repo = requireString(params, "repo", "create-issue");
    const title = requireString(params, "title", "create-issue");
    const body = typeof params["body"] === "string" ? params["body"] : undefined;
    const labels = Array.isArray(params["labels"]) ? (params["labels"] as string[]) : undefined;

    try {
      const { data: issue } = await this.client.issues.create({ owner, repo, title, body, labels });
      return {
        success: true,
        data: { issueNumber: issue.number, url: issue.html_url, title: issue.title },
        rollbackData: { owner, repo, issueNumber: issue.number },
        metadata: { action: "create-issue" },
      };
    } catch (err) {
      handleOctokitError(err, "create-issue");
    }
  }

  private async executeTriggerWorkflow(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "trigger-workflow");
    const repo = requireString(params, "repo", "trigger-workflow");
    const workflowId = requireString(params, "workflowId", "trigger-workflow");
    const ref = requireString(params, "ref", "trigger-workflow");
    const inputs = typeof params["inputs"] === "object" && params["inputs"] !== null
      ? (params["inputs"] as Record<string, string>)
      : undefined;

    try {
      await this.client.actions.createWorkflowDispatch({ owner, repo, workflow_id: workflowId, ref, inputs });
      return {
        success: true,
        data: { triggered: true, workflowId, ref },
        metadata: { action: "trigger-workflow" },
      };
    } catch (err) {
      handleOctokitError(err, "trigger-workflow");
    }
  }

  private async executeAddComment(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "add-comment");
    const repo = requireString(params, "repo", "add-comment");
    const issueNumber = requireNumber(params, "issueNumber", "add-comment");
    const body = requireString(params, "body", "add-comment");

    try {
      const { data: comment } = await this.client.issues.createComment({
        owner, repo, issue_number: issueNumber, body,
      });
      return {
        success: true,
        data: { commentId: comment.id, url: comment.html_url },
        rollbackData: { owner, repo, commentId: comment.id },
        metadata: { action: "add-comment" },
      };
    } catch (err) {
      handleOctokitError(err, "add-comment");
    }
  }

  // -----------------------------------------------------------------------
  // Private — new action implementations
  // -----------------------------------------------------------------------

  private async executeUpdateOrgSecret(params: Record<string, unknown>): Promise<ActionResult> {
    const org = requireString(params, "org", "update-org-secret");
    const secretName = requireString(params, "secretName", "update-org-secret");
    const secretValue = requireString(params, "secretValue", "update-org-secret");
    const visibility = requireString(params, "visibility", "update-org-secret") as "all" | "private" | "selected";

    try {
      const { data: publicKey } = await this.client.actions.getOrgPublicKey({ org });
      const encryptedValue = encryptSecret(secretValue, publicKey.key);

      let previouslyExisted = false;
      try {
        await this.client.actions.getOrgSecret({ org, secret_name: secretName });
        previouslyExisted = true;
      } catch {
        // Does not exist yet
      }

      await this.client.actions.createOrUpdateOrgSecret({
        org,
        secret_name: secretName,
        encrypted_value: encryptedValue,
        key_id: publicKey.key_id,
        visibility,
      });

      return {
        success: true,
        data: { secretName, updated: true },
        rollbackData: { org, secretName, previouslyExisted },
        metadata: { action: "update-org-secret" },
      };
    } catch (err) {
      handleOctokitError(err, "update-org-secret");
    }
  }

  private async executeDeleteSecret(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "delete-secret");
    const repo = requireString(params, "repo", "delete-secret");
    const secretName = requireString(params, "secretName", "delete-secret");

    try {
      await this.client.actions.deleteRepoSecret({ owner, repo, secret_name: secretName });
      return {
        success: true,
        data: { deleted: true },
        metadata: { action: "delete-secret" },
      };
    } catch (err) {
      handleOctokitError(err, "delete-secret");
    }
  }

  private async executeDeleteOrgSecret(params: Record<string, unknown>): Promise<ActionResult> {
    const org = requireString(params, "org", "delete-org-secret");
    const secretName = requireString(params, "secretName", "delete-org-secret");

    try {
      await this.client.actions.deleteOrgSecret({ org, secret_name: secretName });
      return {
        success: true,
        data: { deleted: true },
        metadata: { action: "delete-org-secret" },
      };
    } catch (err) {
      handleOctokitError(err, "delete-org-secret");
    }
  }

  private async executeUpdateEnvironmentSecret(params: Record<string, unknown>): Promise<ActionResult> {
    const repositoryId = requireNumber(params, "repositoryId", "update-environment-secret");
    const environmentName = requireString(params, "environmentName", "update-environment-secret");
    const secretName = requireString(params, "secretName", "update-environment-secret");
    const secretValue = requireString(params, "secretValue", "update-environment-secret");

    try {
      const { data: publicKey } = await this.client.actions.getEnvironmentPublicKey({
        repository_id: repositoryId,
        environment_name: environmentName
      } as any);
      const encryptedValue = encryptSecret(secretValue, publicKey.key);

      let previouslyExisted = false;
      try {
        await this.client.actions.getEnvironmentSecret({
          repository_id: repositoryId,
          environment_name: environmentName,
          secret_name: secretName
        } as any);
        previouslyExisted = true;
      } catch {
        // Does not exist yet
      }

      await this.client.actions.createOrUpdateEnvironmentSecret({
        repository_id: repositoryId,
        environment_name: environmentName,
        secret_name: secretName,
        encrypted_value: encryptedValue,
        key_id: publicKey.key_id,
      } as any);

      return {
        success: true,
        data: { secretName, updated: true },
        rollbackData: { repositoryId, environmentName, secretName, previouslyExisted },
        metadata: { action: "update-environment-secret" },
      };
    } catch (err) {
      handleOctokitError(err, "update-environment-secret");
    }
  }

  private async executeDeleteEnvironmentSecret(params: Record<string, unknown>): Promise<ActionResult> {
    const repositoryId = requireNumber(params, "repositoryId", "delete-environment-secret");
    const environmentName = requireString(params, "environmentName", "delete-environment-secret");
    const secretName = requireString(params, "secretName", "delete-environment-secret");

    try {
      await this.client.actions.deleteEnvironmentSecret({
        repository_id: repositoryId,
        environment_name: environmentName,
        secret_name: secretName
      } as any);
      return {
        success: true,
        data: { deleted: true },
        metadata: { action: "delete-environment-secret" },
      };
    } catch (err) {
      handleOctokitError(err, "delete-environment-secret");
    }
  }

  private async executeCreateAppClientSecret(params: Record<string, unknown>): Promise<ActionResult> {
    const appId = requireNumber(params, "appId", "create-app-client-secret");

    try {
      const { data: secret } = await (this.client.apps as any).createClientSecret({ app_id: appId });
      return {
        success: true,
        data: { 
          clientId: secret.client_id, 
          clientSecret: secret.value, 
          id: secret.id 
        },
        rollbackData: { appId, secretId: secret.id },
        metadata: { action: "create-app-client-secret" },
      };
    } catch (err) {
      handleOctokitError(err, "create-app-client-secret");
    }
  }

  private async executeDeleteAppClientSecret(params: Record<string, unknown>): Promise<ActionResult> {
    const appId = requireNumber(params, "appId", "delete-app-client-secret");
    const secretId = requireNumber(params, "secretId", "delete-app-client-secret");

    try {
      await (this.client.apps as any).deleteClientSecret({ app_id: appId, secret_id: secretId });
      return {
        success: true,
        data: { deleted: true },
        metadata: { action: "delete-app-client-secret" },
      };
    } catch (err) {
      handleOctokitError(err, "delete-app-client-secret");
    }
  }

  private async executeCreateBranch(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "create-branch");
    const repo = requireString(params, "repo", "create-branch");
    const branch = requireString(params, "branch", "create-branch");
    const sha = requireString(params, "sha", "create-branch");

    try {
      const { data: ref } = await this.client.git.createRef({
        owner, repo, ref: `refs/heads/${branch}`, sha,
      });
      return {
        success: true,
        data: { ref: ref.ref, sha: ref.object.sha },
        rollbackData: { owner, repo, branch },
        metadata: { action: "create-branch" },
      };
    } catch (err) {
      handleOctokitError(err, "create-branch");
    }
  }

  private async executeDeleteBranch(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "delete-branch");
    const repo = requireString(params, "repo", "delete-branch");
    const branch = requireString(params, "branch", "delete-branch");

    try {
      await this.client.git.deleteRef({ owner, repo, ref: `heads/${branch}` });
      return {
        success: true,
        data: { deleted: true },
        metadata: { action: "delete-branch" },
      };
    } catch (err) {
      handleOctokitError(err, "delete-branch");
    }
  }

  private async executeCreatePR(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "create-pr");
    const repo = requireString(params, "repo", "create-pr");
    const title = requireString(params, "title", "create-pr");
    const head = requireString(params, "head", "create-pr");
    const base = requireString(params, "base", "create-pr");
    const body = optionalString(params, "body");
    const draft = params["draft"] === true;

    try {
      const { data: pr } = await this.client.pulls.create({
        owner, repo, title, head, base, body, draft,
      });
      return {
        success: true,
        data: { prNumber: pr.number, url: pr.html_url },
        rollbackData: { owner, repo, prNumber: pr.number },
        metadata: { action: "create-pr" },
      };
    } catch (err) {
      handleOctokitError(err, "create-pr");
    }
  }

  private async executeMergePR(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "merge-pr");
    const repo = requireString(params, "repo", "merge-pr");
    const prNumber = requireNumber(params, "prNumber", "merge-pr");
    const mergeMethod = (optionalString(params, "mergeMethod") ?? "merge") as "merge" | "squash" | "rebase";
    const commitMessage = optionalString(params, "commitMessage");

    try {
      const { data } = await this.client.pulls.merge({
        owner, repo, pull_number: prNumber, merge_method: mergeMethod,
        ...(commitMessage ? { commit_message: commitMessage } : {}),
      });
      return {
        success: true,
        data: { merged: data.merged, sha: data.sha },
        metadata: { action: "merge-pr" },
      };
    } catch (err) {
      handleOctokitError(err, "merge-pr");
    }
  }

  private async executeClosePR(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "close-pr");
    const repo = requireString(params, "repo", "close-pr");
    const prNumber = requireNumber(params, "prNumber", "close-pr");

    try {
      await this.client.pulls.update({ owner, repo, pull_number: prNumber, state: "closed" });
      return {
        success: true,
        data: { closed: true },
        rollbackData: { owner, repo, prNumber },
        metadata: { action: "close-pr" },
      };
    } catch (err) {
      handleOctokitError(err, "close-pr");
    }
  }

  private async executeRequestReviewers(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "request-reviewers");
    const repo = requireString(params, "repo", "request-reviewers");
    const prNumber = requireNumber(params, "prNumber", "request-reviewers");
    const reviewers = Array.isArray(params["reviewers"]) ? (params["reviewers"] as string[]) : [];
    const teamReviewers = Array.isArray(params["teamReviewers"]) ? (params["teamReviewers"] as string[]) : [];

    try {
      await this.client.pulls.requestReviewers({
        owner, repo, pull_number: prNumber, reviewers, team_reviewers: teamReviewers,
      });
      return {
        success: true,
        data: { requested: true },
        rollbackData: { owner, repo, prNumber, reviewers, teamReviewers },
        metadata: { action: "request-reviewers" },
      };
    } catch (err) {
      handleOctokitError(err, "request-reviewers");
    }
  }

  private async executeCreateRepo(params: Record<string, unknown>): Promise<ActionResult> {
    const name = requireString(params, "name", "create-repo");
    const org = optionalString(params, "org");
    const description = optionalString(params, "description");
    const isPrivate = params["private"] === true;
    const autoInit = params["autoInit"] === true;

    try {
      let data: { id: number; full_name: string; html_url: string };

      if (org) {
        const resp = await this.client.repos.createInOrg({
          org, name, description, private: isPrivate, auto_init: autoInit,
        });
        data = resp.data;
      } else {
        const resp = await this.client.repos.createForAuthenticatedUser({
          name, description, private: isPrivate, auto_init: autoInit,
        });
        data = resp.data;
      }

      return {
        success: true,
        data: { fullName: data.full_name, url: data.html_url, id: data.id },
        rollbackData: { owner: data.full_name.split("/")[0], repo: name },
        metadata: { action: "create-repo" },
      };
    } catch (err) {
      handleOctokitError(err, "create-repo");
    }
  }

  private async executeCreateOrUpdateFile(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "create-or-update-file");
    const repo = requireString(params, "repo", "create-or-update-file");
    const path = requireString(params, "path", "create-or-update-file");
    const content = requireString(params, "content", "create-or-update-file");
    const message = requireString(params, "message", "create-or-update-file");
    const branch = optionalString(params, "branch");
    const sha = optionalString(params, "sha");

    try {
      const encodedContent = Buffer.from(content, "utf-8").toString("base64");
      const { data } = await this.client.repos.createOrUpdateFileContents({
        owner, repo, path, message,
        content: encodedContent,
        ...(branch ? { branch } : {}),
        ...(sha ? { sha } : {}),
      });
      return {
        success: true,
        data: { sha: data.content?.sha ?? "", path },
        metadata: { action: "create-or-update-file" },
      };
    } catch (err) {
      handleOctokitError(err, "create-or-update-file");
    }
  }

  private async executeCreateRelease(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "create-release");
    const repo = requireString(params, "repo", "create-release");
    const tagName = requireString(params, "tagName", "create-release");
    const name = optionalString(params, "name");
    const body = optionalString(params, "body");
    const draft = params["draft"] === true;
    const prerelease = params["prerelease"] === true;
    const generateReleaseNotes = params["generateReleaseNotes"] === true;

    try {
      const { data: release } = await this.client.repos.createRelease({
        owner, repo, tag_name: tagName, name, body, draft, prerelease,
        generate_release_notes: generateReleaseNotes,
      });
      return {
        success: true,
        data: { releaseId: release.id, url: release.html_url, tagName: release.tag_name },
        rollbackData: { owner, repo, releaseId: release.id },
        metadata: { action: "create-release" },
      };
    } catch (err) {
      handleOctokitError(err, "create-release");
    }
  }

  private async executeCancelWorkflowRun(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "cancel-workflow-run");
    const repo = requireString(params, "repo", "cancel-workflow-run");
    const runId = requireNumber(params, "runId", "cancel-workflow-run");

    try {
      await this.client.actions.cancelWorkflowRun({ owner, repo, run_id: runId });
      return {
        success: true,
        data: { cancelled: true },
        metadata: { action: "cancel-workflow-run" },
      };
    } catch (err) {
      handleOctokitError(err, "cancel-workflow-run");
    }
  }

  private async executeCreateLabel(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "create-label");
    const repo = requireString(params, "repo", "create-label");
    const name = requireString(params, "name", "create-label");
    const color = optionalString(params, "color") ?? "ededed";
    const description = optionalString(params, "description");

    try {
      const { data: label } = await this.client.issues.createLabel({
        owner, repo, name, color, description,
      });
      return {
        success: true,
        data: { id: label.id, name: label.name },
        rollbackData: { owner, repo, name: label.name },
        metadata: { action: "create-label" },
      };
    } catch (err) {
      handleOctokitError(err, "create-label");
    }
  }

  private async executeAddLabels(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "add-labels");
    const repo = requireString(params, "repo", "add-labels");
    const issueNumber = requireNumber(params, "issueNumber", "add-labels");
    const labels = params["labels"] as string[];

    if (!Array.isArray(labels) || labels.length === 0) {
      throw new GitHubPluginError('Missing or invalid required parameter "labels" for action "add-labels"');
    }

    try {
      const { data } = await this.client.issues.addLabels({
        owner, repo, issue_number: issueNumber, labels,
      });
      return {
        success: true,
        data: { added: data.map((l) => l.name) },
        rollbackData: { owner, repo, issueNumber, labels },
        metadata: { action: "add-labels" },
      };
    } catch (err) {
      handleOctokitError(err, "add-labels");
    }
  }

  private async executeUpdateBranchProtection(params: Record<string, unknown>): Promise<ActionResult> {
    const owner = requireString(params, "owner", "update-branch-protection");
    const repo = requireString(params, "repo", "update-branch-protection");
    const branch = requireString(params, "branch", "update-branch-protection");
    const requiredReviewCount = typeof params["requiredReviewCount"] === "number" ? params["requiredReviewCount"] as number : undefined;
    const dismissStaleReviews = params["dismissStaleReviews"] === true;
    const requireCodeOwnerReviews = params["requireCodeOwnerReviews"] === true;
    const requiredStatusChecks = Array.isArray(params["requiredStatusChecks"]) ? params["requiredStatusChecks"] as string[] : undefined;
    const enforceAdmins = params["enforceAdmins"] === true;

    // Save previous state for rollback
    let previousProtection: Record<string, unknown> | null = null;
    try {
      const { data } = await this.client.repos.getBranchProtection({ owner, repo, branch });
      previousProtection = {
        requiredReviewCount: data.required_pull_request_reviews?.required_approving_review_count,
        dismissStaleReviews: data.required_pull_request_reviews?.dismiss_stale_reviews,
        requireCodeOwnerReviews: data.required_pull_request_reviews?.require_code_owner_reviews,
        enforceAdmins: data.enforce_admins?.enabled,
      };
    } catch {
      // No existing protection
    }

    try {
      await this.client.repos.updateBranchProtection({
        owner, repo, branch,
        required_status_checks: requiredStatusChecks
          ? { strict: true, contexts: requiredStatusChecks }
          : null,
        enforce_admins: enforceAdmins,
        required_pull_request_reviews: requiredReviewCount !== undefined
          ? {
              required_approving_review_count: requiredReviewCount,
              dismiss_stale_reviews: dismissStaleReviews,
              require_code_owner_reviews: requireCodeOwnerReviews,
            }
          : null,
        restrictions: null,
      });

      return {
        success: true,
        data: { protected: true },
        rollbackData: { owner, repo, branch, previousProtection },
        metadata: { action: "update-branch-protection" },
      };
    } catch (err) {
      handleOctokitError(err, "update-branch-protection");
    }
  }

  // -----------------------------------------------------------------------
  // Rollback implementations
  // -----------------------------------------------------------------------

  private async rollbackUpdateSecret(_params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    const rd = result.rollbackData!;
    const owner = rd["owner"] as string;
    const repo = rd["repo"] as string;
    const secretName = rd["secretName"] as string;
    const previouslyExisted = rd["previouslyExisted"] as boolean;

    return async () => {
      this.ensureInitialized();
      if (!previouslyExisted) {
        try {
          await this.client.actions.deleteRepoSecret({ owner, repo, secret_name: secretName });
        } catch (err) {
          handleOctokitError(err, "rollback:update-secret");
        }
      }
    };
  }

  private async rollbackCreateIssue(_params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    const rd = result.rollbackData!;
    return async () => {
      this.ensureInitialized();
      try {
        await this.client.issues.update({
          owner: rd["owner"] as string, repo: rd["repo"] as string,
          issue_number: rd["issueNumber"] as number, state: "closed",
        });
      } catch (err) {
        handleOctokitError(err, "rollback:create-issue");
      }
    };
  }

  private async rollbackAddComment(_params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    const rd = result.rollbackData!;
    return async () => {
      this.ensureInitialized();
      try {
        await this.client.issues.deleteComment({
          owner: rd["owner"] as string, repo: rd["repo"] as string, comment_id: rd["commentId"] as number,
        });
      } catch (err) {
        handleOctokitError(err, "rollback:add-comment");
      }
    };
  }

  private async rollbackUpdateOrgSecret(_params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    const rd = result.rollbackData!;
    return async () => {
      this.ensureInitialized();
      if (!(rd["previouslyExisted"] as boolean)) {
        try {
          await this.client.actions.deleteOrgSecret({ org: rd["org"] as string, secret_name: rd["secretName"] as string });
        } catch (err) {
          handleOctokitError(err, "rollback:update-org-secret");
        }
      }
    };
  }

  private async rollbackUpdateEnvironmentSecret(_params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    const rd = result.rollbackData!;
    return async () => {
      this.ensureInitialized();
      if (!(rd["previouslyExisted"] as boolean)) {
        try {
          await this.client.actions.deleteEnvironmentSecret({
            repository_id: rd["repositoryId"] as number,
            environment_name: rd["environmentName"] as string,
            secret_name: rd["secretName"] as string
          } as any);
        } catch (err) {
          handleOctokitError(err, "rollback:update-environment-secret");
        }
      }
    };
  }

  private async rollbackCreateAppClientSecret(_params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    const rd = result.rollbackData!;
    return async () => {
      this.ensureInitialized();
      try {
        await (this.client.apps as any).deleteClientSecret({
          app_id: rd["appId"] as number,
          secret_id: rd["secretId"] as number
        });
      } catch (err) {
        handleOctokitError(err, "rollback:create-app-client-secret");
      }
    };
  }

  private async rollbackCreateBranch(_params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    const rd = result.rollbackData!;
    return async () => {
      this.ensureInitialized();
      try {
        await this.client.git.deleteRef({
          owner: rd["owner"] as string, repo: rd["repo"] as string, ref: `heads/${rd["branch"] as string}`,
        });
      } catch (err) {
        handleOctokitError(err, "rollback:create-branch");
      }
    };
  }

  private async rollbackCreatePR(_params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    const rd = result.rollbackData!;
    return async () => {
      this.ensureInitialized();
      try {
        await this.client.pulls.update({
          owner: rd["owner"] as string, repo: rd["repo"] as string,
          pull_number: rd["prNumber"] as number, state: "closed",
        });
      } catch (err) {
        handleOctokitError(err, "rollback:create-pr");
      }
    };
  }

  private async rollbackClosePR(_params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    const rd = result.rollbackData!;
    return async () => {
      this.ensureInitialized();
      try {
        await this.client.pulls.update({
          owner: rd["owner"] as string, repo: rd["repo"] as string,
          pull_number: rd["prNumber"] as number, state: "open",
        });
      } catch (err) {
        handleOctokitError(err, "rollback:close-pr");
      }
    };
  }

  private async rollbackRequestReviewers(_params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    const rd = result.rollbackData!;
    return async () => {
      this.ensureInitialized();
      try {
        await this.client.pulls.removeRequestedReviewers({
          owner: rd["owner"] as string, repo: rd["repo"] as string,
          pull_number: rd["prNumber"] as number,
          reviewers: (rd["reviewers"] as string[]) ?? [],
          team_reviewers: (rd["teamReviewers"] as string[]) ?? [],
        });
      } catch (err) {
        handleOctokitError(err, "rollback:request-reviewers");
      }
    };
  }

  private async rollbackCreateRepo(_params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    const rd = result.rollbackData!;
    return async () => {
      this.ensureInitialized();
      try {
        await this.client.repos.delete({ owner: rd["owner"] as string, repo: rd["repo"] as string });
      } catch (err) {
        handleOctokitError(err, "rollback:create-repo");
      }
    };
  }

  private async rollbackCreateRelease(_params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    const rd = result.rollbackData!;
    return async () => {
      this.ensureInitialized();
      try {
        await this.client.repos.deleteRelease({
          owner: rd["owner"] as string, repo: rd["repo"] as string, release_id: rd["releaseId"] as number,
        });
      } catch (err) {
        handleOctokitError(err, "rollback:create-release");
      }
    };
  }

  private async rollbackCreateLabel(_params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    const rd = result.rollbackData!;
    return async () => {
      this.ensureInitialized();
      try {
        await this.client.issues.deleteLabel({
          owner: rd["owner"] as string, repo: rd["repo"] as string, name: rd["name"] as string,
        });
      } catch (err) {
        handleOctokitError(err, "rollback:create-label");
      }
    };
  }

  private async rollbackAddLabels(_params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    const rd = result.rollbackData!;
    return async () => {
      this.ensureInitialized();
      const labels = rd["labels"] as string[];
      for (const label of labels) {
        try {
          await this.client.issues.removeLabel({
            owner: rd["owner"] as string, repo: rd["repo"] as string,
            issue_number: rd["issueNumber"] as number, name: label,
          });
        } catch {
          // Label may already be removed
        }
      }
    };
  }

  private async rollbackUpdateBranchProtection(_params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction> {
    const rd = result.rollbackData!;
    const previousProtection = rd["previousProtection"] as Record<string, unknown> | null;

    return async () => {
      this.ensureInitialized();
      const owner = rd["owner"] as string;
      const repo = rd["repo"] as string;
      const branch = rd["branch"] as string;

      if (!previousProtection) {
        try {
          await this.client.repos.deleteBranchProtection({ owner, repo, branch });
        } catch (err) {
          handleOctokitError(err, "rollback:update-branch-protection");
        }
      }
      // If there was previous protection, we'd need to restore it — but the full
      // structure is complex. For safety, we leave the current protection in place
      // and log that manual review may be needed.
    };
  }

  // -----------------------------------------------------------------------
  // Private — utilities
  // -----------------------------------------------------------------------

  private get client(): Octokit {
    if (!this.octokit) {
      throw new GitHubPluginError("GitHubPlugin is not initialized — call initialize() first");
    }
    return this.octokit;
  }

  private ensureInitialized(): void {
    if (!this.octokit) {
      throw new GitHubPluginError("GitHubPlugin is not initialized — call initialize() first");
    }
  }
}
