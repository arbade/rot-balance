import { beforeEach, describe, expect, it, vi } from "vitest";
import { GitLabPlugin } from "./plugin.js";

// ── Mock global fetch ───────────────────────────────────────────────

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// ── Helpers ─────────────────────────────────────────────────────────

function jsonOk(data: unknown, headers: Record<string, string> = {}) {
	return {
		ok: true,
		status: 200,
		statusText: "OK",
		json: async () => data,
		text: async () => JSON.stringify(data),
		headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
	};
}

function jsonError(status: number, statusText: string) {
	return {
		ok: false,
		status,
		statusText,
		json: async () => ({}),
		text: async () => "",
		headers: { get: () => null },
	};
}

async function initPlugin(plugin: GitLabPlugin) {
	await plugin.initialize({ credentials: { token: "glpat-test-token" } });
}

// ── Metadata (preserved from original suite) ───────────────────────

describe("GitLabPlugin — metadata", () => {
	const plugin = new GitLabPlugin();

	it("has correct name and version", () => {
		expect(plugin.name).toBe("gitlab");
		expect(plugin.version).toBe("0.1.0");
	});

	it("declares all expected actions", () => {
		expect(Object.keys(plugin.actions)).toEqual([
			"create-project-variable",
			"update-project-variable",
			"delete-project-variable",
			"create-group-variable",
			"delete-group-variable",
			"list-protected-branches",
			"get-project-settings",
			"security-scan",
		]);
	});

	it("marks read-only actions as idempotent", () => {
		expect(plugin.actions["list-protected-branches"].idempotent).toBe(true);
		expect(plugin.actions["get-project-settings"].idempotent).toBe(true);
		expect(plugin.actions["security-scan"].idempotent).toBe(true);
	});

	it("marks create actions as reversible", () => {
		expect(plugin.actions["create-project-variable"].reversible).toBe(true);
		expect(plugin.actions["create-group-variable"].reversible).toBe(true);
	});

	it("throws when not initialized", async () => {
		await expect(plugin.execute("security-scan", { groupId: 1 })).rejects.toThrow("not initialized");
	});

	it("requires a token on initialize", async () => {
		await expect(plugin.initialize({})).rejects.toThrow("requires a personal access token");
	});
});

// ── Functional (HTTP-mocked) ───────────────────────────────────────

describe("GitLabPlugin — actions", () => {
	let plugin: GitLabPlugin;

	beforeEach(() => {
		vi.clearAllMocks();
		plugin = new GitLabPlugin();
	});

	it("create-project-variable POSTs to the variables endpoint with PRIVATE-TOKEN", async () => {
		await initPlugin(plugin);
		mockFetch.mockResolvedValueOnce(jsonOk({ key: "API_KEY", protected: true, masked: false }));

		const result = await plugin.execute("create-project-variable", {
			projectId: 42,
			key: "API_KEY",
			value: "s3cr3t",
			protected: true,
		});

		expect(result.success).toBe(true);
		expect(result.data.key).toBe("API_KEY");
		expect(result.rollbackData?.projectId).toBe(42);
		expect(result.rollbackData?.key).toBe("API_KEY");

		const [url, init] = mockFetch.mock.calls[0];
		expect(url).toBe("https://gitlab.com/api/v4/projects/42/variables");
		expect(init.method).toBe("POST");
		expect(init.headers["PRIVATE-TOKEN"]).toBe("glpat-test-token");
		const body = JSON.parse(init.body);
		expect(body.key).toBe("API_KEY");
		expect(body.protected).toBe(true);
	});

	it("delete-project-variable issues a DELETE and reports deleted", async () => {
		await initPlugin(plugin);
		mockFetch.mockResolvedValueOnce(jsonOk({}));

		const result = await plugin.execute("delete-project-variable", {
			projectId: 42,
			key: "API_KEY",
		});

		expect(result.success).toBe(true);
		expect(result.data.deleted).toBe(true);
		const [url, init] = mockFetch.mock.calls[0];
		expect(url).toBe("https://gitlab.com/api/v4/projects/42/variables/API_KEY");
		expect(init.method).toBe("DELETE");
	});

	it("list-protected-branches paginates and maps access levels", async () => {
		await initPlugin(plugin);
		mockFetch.mockResolvedValueOnce(
			jsonOk(
				[
					{
						id: 1,
						name: "main",
						allow_force_push: false,
						push_access_levels: [{ access_level: 40, access_level_description: "Maintainers" }],
						merge_access_levels: [{ access_level: 30, access_level_description: "Developers" }],
					},
				],
				{ "x-total-pages": "1" },
			),
		);

		const result = await plugin.execute("list-protected-branches", { projectId: 42 });

		expect(result.success).toBe(true);
		expect(result.data.totalCount).toBe(1);
		const branches = result.data.branches as Array<{ name: string }>;
		expect(branches[0].name).toBe("main");
	});

	it("security-scan over a group returns a findings payload", async () => {
		await initPlugin(plugin);
		// security-scan first lists the group's projects, then group variables;
		// resolve every fetch with a benign empty payload so it produces a findings structure.
		mockFetch.mockResolvedValue(jsonOk([], { "x-total-pages": "1" }));

		const result = await plugin.execute("security-scan", { groupId: 7 });

		expect(result.success).toBe(true);
		expect(result.data).toHaveProperty("findings");
		expect(Array.isArray((result.data as { findings: unknown[] }).findings)).toBe(true);
	});

	it("returns success:false (not a throw) on a 401 from the API", async () => {
		await initPlugin(plugin);
		mockFetch.mockResolvedValueOnce(jsonError(401, "Unauthorized"));

		const result = await plugin.execute("create-project-variable", {
			projectId: 42,
			key: "API_KEY",
			value: "v",
		});

		expect(result.success).toBe(false);
		expect(result.data.error).toBe("AuthenticationFailed");
	});

	it("maps a 404 to NotFound", async () => {
		await initPlugin(plugin);
		mockFetch.mockResolvedValueOnce(jsonError(404, "Not Found"));

		const result = await plugin.execute("create-project-variable", {
			projectId: 99,
			key: "K",
			value: "v",
		});

		expect(result.success).toBe(false);
		expect(result.data.error).toBe("NotFound");
	});
});
