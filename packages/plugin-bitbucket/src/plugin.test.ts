import { beforeEach, describe, expect, it, vi } from "vitest";
import { BitbucketPlugin } from "./plugin.js";

// ── Mock global fetch ───────────────────────────────────────────────

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// ── Helpers ─────────────────────────────────────────────────────────

function jsonOk(data: unknown) {
	return {
		ok: true,
		status: 200,
		statusText: "OK",
		json: async () => data,
		text: async () => JSON.stringify(data),
	};
}

function jsonError(status: number, statusText: string) {
	return {
		ok: false,
		status,
		statusText,
		json: async () => ({}),
		text: async () => "",
	};
}

// ── Metadata (preserved from original suite) ───────────────────────

describe("BitbucketPlugin — metadata", () => {
	const plugin = new BitbucketPlugin();

	it("has correct name and version", () => {
		expect(plugin.name).toBe("bitbucket");
		expect(plugin.version).toBe("0.1.0");
	});

	it("declares all expected actions", () => {
		expect(Object.keys(plugin.actions)).toEqual([
			"create-pipeline-variable",
			"update-pipeline-variable",
			"delete-pipeline-variable",
			"create-workspace-variable",
			"delete-workspace-variable",
			"create-deployment-variable",
			"list-branch-restrictions",
			"get-repository-settings",
			"security-scan",
		]);
	});

	it("marks read-only actions as idempotent", () => {
		expect(plugin.actions["list-branch-restrictions"].idempotent).toBe(true);
		expect(plugin.actions["get-repository-settings"].idempotent).toBe(true);
		expect(plugin.actions["security-scan"].idempotent).toBe(true);
	});

	it("marks create actions as reversible", () => {
		expect(plugin.actions["create-pipeline-variable"].reversible).toBe(true);
		expect(plugin.actions["create-workspace-variable"].reversible).toBe(true);
		expect(plugin.actions["create-deployment-variable"].reversible).toBe(true);
	});

	it("marks delete actions as not reversible", () => {
		expect(plugin.actions["delete-pipeline-variable"].reversible).toBe(false);
		expect(plugin.actions["delete-workspace-variable"].reversible).toBe(false);
	});

	it("throws when not initialized", async () => {
		await expect(plugin.execute("security-scan", { workspace: "test" })).rejects.toThrow("not initialized");
	});

	it("requires auth credentials on initialize", async () => {
		await expect(plugin.initialize({})).rejects.toThrow("requires either an OAuth2 token");
	});
});

// ── Auth modes ──────────────────────────────────────────────────────

describe("BitbucketPlugin — auth", () => {
	beforeEach(() => vi.clearAllMocks());

	it("uses a Bearer header when given a token", async () => {
		const plugin = new BitbucketPlugin();
		await plugin.initialize({ credentials: { token: "oauth-tok" } });
		mockFetch.mockResolvedValueOnce(jsonOk({ uuid: "{u}", key: "K", secured: false }));

		await plugin.execute("create-pipeline-variable", {
			workspace: "acme",
			repoSlug: "repo",
			key: "K",
			value: "v",
		});

		const [, init] = mockFetch.mock.calls[0];
		expect(init.headers.Authorization).toBe("Bearer oauth-tok");
	});

	it("uses a Basic header when given username + app password", async () => {
		const plugin = new BitbucketPlugin();
		await plugin.initialize({ credentials: { username: "user", appPassword: "pass" } });
		mockFetch.mockResolvedValueOnce(jsonOk({ uuid: "{u}", key: "K", secured: false }));

		await plugin.execute("create-pipeline-variable", {
			workspace: "acme",
			repoSlug: "repo",
			key: "K",
			value: "v",
		});

		const [, init] = mockFetch.mock.calls[0];
		const expected = `Basic ${Buffer.from("user:pass").toString("base64")}`;
		expect(init.headers.Authorization).toBe(expected);
	});
});

// ── Functional (HTTP-mocked) ───────────────────────────────────────

describe("BitbucketPlugin — actions", () => {
	let plugin: BitbucketPlugin;

	beforeEach(async () => {
		vi.clearAllMocks();
		plugin = new BitbucketPlugin();
		await plugin.initialize({ credentials: { token: "oauth-tok" } });
	});

	it("create-pipeline-variable POSTs to the pipelines_config endpoint", async () => {
		mockFetch.mockResolvedValueOnce(jsonOk({ uuid: "{abc}", key: "API_KEY", secured: true }));

		const result = await plugin.execute("create-pipeline-variable", {
			workspace: "acme",
			repoSlug: "web",
			key: "API_KEY",
			value: "s3cr3t",
			secured: true,
		});

		expect(result.success).toBe(true);
		expect(result.data.uuid).toBe("{abc}");
		expect(result.data.key).toBe("API_KEY");
		expect(result.rollbackData?.variableUuid).toBe("{abc}");

		const [url, init] = mockFetch.mock.calls[0];
		expect(url).toBe("https://api.bitbucket.org/2.0/repositories/acme/web/pipelines_config/variables/");
		expect(init.method).toBe("POST");
		const body = JSON.parse(init.body);
		expect(body.key).toBe("API_KEY");
		expect(body.secured).toBe(true);
	});

	it("delete-pipeline-variable issues a DELETE to the variable UUID", async () => {
		mockFetch.mockResolvedValueOnce(jsonOk({}));

		const result = await plugin.execute("delete-pipeline-variable", {
			workspace: "acme",
			repoSlug: "web",
			variableUuid: "{abc}",
		});

		expect(result.success).toBe(true);
		const [url, init] = mockFetch.mock.calls[0];
		expect(url).toContain("/pipelines_config/variables/");
		expect(init.method).toBe("DELETE");
	});

	it("security-scan over a workspace returns a findings payload", async () => {
		// security-scan first paginates the workspace's repositories.
		mockFetch.mockResolvedValue(jsonOk({ values: [], next: undefined }));

		const result = await plugin.execute("security-scan", { workspace: "acme" });

		expect(result.success).toBe(true);
		expect(result.data).toHaveProperty("findings");
		expect(Array.isArray((result.data as { findings: unknown[] }).findings)).toBe(true);
	});

	it("returns success:false (not a throw) on a 401 from the API", async () => {
		mockFetch.mockResolvedValueOnce(jsonError(401, "Unauthorized"));

		const result = await plugin.execute("create-pipeline-variable", {
			workspace: "acme",
			repoSlug: "web",
			key: "K",
			value: "v",
		});

		expect(result.success).toBe(false);
		expect(result.data.error).toBe("AuthenticationFailed");
	});

	it("maps a 404 to NotFound", async () => {
		mockFetch.mockResolvedValueOnce(jsonError(404, "Not Found"));

		const result = await plugin.execute("create-pipeline-variable", {
			workspace: "acme",
			repoSlug: "missing",
			key: "K",
			value: "v",
		});

		expect(result.success).toBe(false);
		expect(result.data.error).toBe("NotFound");
	});
});
