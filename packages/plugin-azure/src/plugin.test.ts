import { describe, it, expect, vi, beforeEach } from "vitest";
import { AzurePlugin } from "./plugin.js";
import { SecretBox } from "@rot-balance/core";

// ── Mock Azure SDKs ─────────────────────────────────────────────────

const mockGetToken = vi.fn();

vi.mock("@azure/identity", () => ({
  ClientSecretCredential: vi.fn().mockImplementation(() => ({
    getToken: mockGetToken,
  })),
}));

vi.mock("@azure/arm-authorization", () => ({
  AuthorizationManagementClient: vi.fn().mockImplementation(() => ({})),
}));

// ── Mock global fetch + crypto.randomUUID ──────────────────────────

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// Ensure crypto.randomUUID is available in test
let uuidCounter = 0;
const origCrypto = globalThis.crypto;
vi.stubGlobal("crypto", {
  ...origCrypto,
  randomUUID: () => `00000000-0000-0000-0000-${String(++uuidCounter).padStart(12, "0")}`,
});

// ── Helpers ─────────────────────────────────────────────────────────

const CREDS = { tenantId: "t", clientId: "c", clientSecret: "s" };

async function initPlugin(plugin: AzurePlugin) {
  await plugin.initialize({ credentials: CREDS });
}

function jsonOk(data: unknown) {
  return { ok: true, json: async () => data };
}

function jsonError(status: number, statusText: string) {
  return { ok: false, status, statusText };
}

// ── Tests ─────────────────────────────────────────────────────────

describe("AzurePlugin", () => {
  let plugin: AzurePlugin;

  beforeEach(() => {
    vi.clearAllMocks();
    uuidCounter = 0;
    plugin = new AzurePlugin();
    mockGetToken.mockResolvedValue({ token: "mock-token-123" });
  });

  // ── Metadata ────────────────────────────────────────────────────

  it("has correct name, version, and all 12 actions", () => {
    expect(plugin.name).toBe("azure");
    expect(plugin.version).toBe("0.2.0");
    expect(Object.keys(plugin.actions).sort()).toEqual([
      "create-app-secret",
      "create-managed-identity",
      "create-resource-group",
      "create-role-assignment",
      "delete-key-vault-secret",
      "delete-role-assignment",
      "get-key-vault-secret",
      "list-app-registrations",
      "list-resource-groups",
      "revoke-app-secret",
      "rotate-app-secret",
      "set-key-vault-secret",
    ]);
  });

  it("marks revoke-app-secret as not reversible", () => {
    expect(plugin.actions["revoke-app-secret"].reversible).toBe(false);
  });

  it("marks list-app-registrations as not reversible", () => {
    expect(plugin.actions["list-app-registrations"].reversible).toBe(false);
  });

  it("marks create-app-secret as reversible", () => {
    expect(plugin.actions["create-app-secret"].reversible).toBe(true);
  });

  it("marks Key Vault set as reversible, get and delete as not", () => {
    expect(plugin.actions["set-key-vault-secret"].reversible).toBe(true);
    expect(plugin.actions["get-key-vault-secret"].reversible).toBe(false);
    expect(plugin.actions["delete-key-vault-secret"].reversible).toBe(false);
  });

  it("marks RBAC create as reversible, delete as not", () => {
    expect(plugin.actions["create-role-assignment"].reversible).toBe(true);
    expect(plugin.actions["delete-role-assignment"].reversible).toBe(false);
  });

  it("marks create-resource-group as reversible, list as not", () => {
    expect(plugin.actions["create-resource-group"].reversible).toBe(true);
    expect(plugin.actions["list-resource-groups"].reversible).toBe(false);
  });

  it("marks create-managed-identity as reversible", () => {
    expect(plugin.actions["create-managed-identity"].reversible).toBe(true);
  });

  // ── initialize() ───────────────────────────────────────────────

  it("initialize() creates credential and auth client", async () => {
    await plugin.initialize({
      credentials: {
        tenantId: "tenant-123",
        clientId: "client-456",
        clientSecret: "secret-789",
      },
    });

    mockFetch.mockResolvedValueOnce(jsonOk({ value: [] }));

    const result = await plugin.execute("list-app-registrations", {});
    expect(result.success).toBe(true);
  });

  it("initialize() uses env vars as fallback", async () => {
    const origTenant = process.env.AZURE_TENANT_ID;
    const origClient = process.env.AZURE_CLIENT_ID;
    const origSecret = process.env.AZURE_CLIENT_SECRET;

    process.env.AZURE_TENANT_ID = "env-tenant";
    process.env.AZURE_CLIENT_ID = "env-client";
    process.env.AZURE_CLIENT_SECRET = "env-secret";

    try {
      await plugin.initialize({});

      mockFetch.mockResolvedValueOnce(jsonOk({ value: [] }));

      const result = await plugin.execute("list-app-registrations", {});
      expect(result.success).toBe(true);
    } finally {
      if (origTenant === undefined) delete process.env.AZURE_TENANT_ID;
      else process.env.AZURE_TENANT_ID = origTenant;
      if (origClient === undefined) delete process.env.AZURE_CLIENT_ID;
      else process.env.AZURE_CLIENT_ID = origClient;
      if (origSecret === undefined) delete process.env.AZURE_CLIENT_SECRET;
      else process.env.AZURE_CLIENT_SECRET = origSecret;
    }
  });

  it("throws when credentials are missing", async () => {
    const origTenant = process.env.AZURE_TENANT_ID;
    const origClient = process.env.AZURE_CLIENT_ID;
    const origSecret = process.env.AZURE_CLIENT_SECRET;

    delete process.env.AZURE_TENANT_ID;
    delete process.env.AZURE_CLIENT_ID;
    delete process.env.AZURE_CLIENT_SECRET;

    try {
      await expect(plugin.initialize({})).rejects.toThrow(
        "Azure credentials are required",
      );
    } finally {
      if (origTenant !== undefined) process.env.AZURE_TENANT_ID = origTenant;
      if (origClient !== undefined) process.env.AZURE_CLIENT_ID = origClient;
      if (origSecret !== undefined) process.env.AZURE_CLIENT_SECRET = origSecret;
    }
  });

  it("throws if not initialized", async () => {
    await expect(
      plugin.execute("list-app-registrations", {}),
    ).rejects.toThrow("not initialized");
  });

  // ── create-app-secret ─────────────────────────────────────────

  it("create-app-secret returns keyId and secretText", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(
      jsonOk({
        keyId: "key-abc-123",
        secretText: "super-secret-value",
        endDateTime: "2025-12-31T23:59:59Z",
      }),
    );

    const result = await plugin.execute("create-app-secret", {
      appId: "app-123",
      displayName: "My Secret",
    });

    expect(result.success).toBe(true);
    expect(result.data.keyId).toBe("key-abc-123");
    expect(result.data.secretText).toBe("super-secret-value");
    expect(result.rollbackData?.appId).toBe("app-123");
    expect(result.rollbackData?.keyId).toBe("key-abc-123");
  });

  // ── rotate-app-secret ─────────────────────────────────────────

  it("rotate-app-secret creates new and revokes old", async () => {
    await initPlugin(plugin);

    // First call: create new secret
    mockFetch.mockResolvedValueOnce(
      jsonOk({
        keyId: "new-key-456",
        secretText: "new-secret-value",
      }),
    );

    // Second call: revoke old secret
    mockFetch.mockResolvedValueOnce({ ok: true });

    const result = await plugin.execute("rotate-app-secret", {
      appId: "app-123",
      oldKeyId: "old-key-789",
      displayName: "Rotated Secret",
    });

    expect(result.success).toBe(true);
    expect(result.data.newKeyId).toBe("new-key-456");
    expect(result.data.revokedKeyId).toBe("old-key-789");
    expect(result.rollbackData?.appId).toBe("app-123");
    expect(result.rollbackData?.newKeyId).toBe("new-key-456");
  });

  // ── revoke-app-secret ─────────────────────────────────────────

  it("revoke-app-secret removes the secret", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce({ ok: true });

    const result = await plugin.execute("revoke-app-secret", {
      appId: "app-123",
      keyId: "key-to-revoke",
    });

    expect(result.success).toBe(true);
    expect(result.data.keyId).toBe("key-to-revoke");
    expect(result.data.revoked).toBe(true);
  });

  // ── list-app-registrations ────────────────────────────────────

  it("list-app-registrations returns applications", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(
      jsonOk({
        value: [
          { appId: "app-1", displayName: "App One" },
          { appId: "app-2", displayName: "App Two" },
        ],
      }),
    );

    const result = await plugin.execute("list-app-registrations", {});

    expect(result.success).toBe(true);
    const apps = result.data.applications as Array<{
      appId: string;
      displayName: string;
    }>;
    expect(apps).toHaveLength(2);
    expect(apps[0].displayName).toBe("App One");
  });

  // ══════════════════════════════════════════════════════════════════
  // ── Key Vault: set-key-vault-secret ─────────────────────────────
  // ══════════════════════════════════════════════════════════════════

  it("set-key-vault-secret sets value and returns SecretBox", async () => {
    await initPlugin(plugin);

    // First fetch: GET current value (no previous)
    mockFetch.mockResolvedValueOnce(jsonError(404, "Not Found"));
    // Second fetch: PUT new value
    mockFetch.mockResolvedValueOnce(
      jsonOk({
        id: "https://myvault.vault.azure.net/secrets/mysecret/abc123",
        value: "my-secret-value",
      }),
    );

    const result = await plugin.execute("set-key-vault-secret", {
      vaultName: "myvault",
      secretName: "mysecret",
      secretValue: "my-secret-value",
    });

    expect(result.success).toBe(true);
    expect(result.data.id).toBe(
      "https://myvault.vault.azure.net/secrets/mysecret/abc123",
    );
    // Value should be a SecretBox
    expect(SecretBox.isSecretBox(result.data.value)).toBe(true);
    expect((result.data.value as SecretBox).unwrap()).toBe("my-secret-value");
    // rollbackData should store null previousValue
    expect(result.rollbackData?.vaultName).toBe("myvault");
    expect(result.rollbackData?.secretName).toBe("mysecret");
    expect(result.rollbackData?.previousValue).toBeNull();
  });

  it("set-key-vault-secret stores previous value for rollback", async () => {
    await initPlugin(plugin);

    // First fetch: GET current value (exists)
    mockFetch.mockResolvedValueOnce(
      jsonOk({ value: "old-secret-value" }),
    );
    // Second fetch: PUT new value
    mockFetch.mockResolvedValueOnce(
      jsonOk({
        id: "https://myvault.vault.azure.net/secrets/mysecret/def456",
        value: "new-secret-value",
      }),
    );

    const result = await plugin.execute("set-key-vault-secret", {
      vaultName: "myvault",
      secretName: "mysecret",
      secretValue: "new-secret-value",
    });

    expect(result.success).toBe(true);
    expect(result.rollbackData?.previousValue).toBe("old-secret-value");
  });

  it("set-key-vault-secret handles API error", async () => {
    await initPlugin(plugin);

    // GET previous → 404
    mockFetch.mockResolvedValueOnce(jsonError(404, "Not Found"));
    // PUT → error
    mockFetch.mockResolvedValueOnce(jsonError(403, "Forbidden"));

    const result = await plugin.execute("set-key-vault-secret", {
      vaultName: "myvault",
      secretName: "mysecret",
      secretValue: "val",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Forbidden");
  });

  // ── Key Vault: get-key-vault-secret ─────────────────────────────

  it("get-key-vault-secret returns SecretBox-wrapped value", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(
      jsonOk({
        id: "https://myvault.vault.azure.net/secrets/mysecret/abc123",
        value: "super-secret",
      }),
    );

    const result = await plugin.execute("get-key-vault-secret", {
      vaultName: "myvault",
      secretName: "mysecret",
    });

    expect(result.success).toBe(true);
    expect(SecretBox.isSecretBox(result.data.value)).toBe(true);
    expect((result.data.value as SecretBox).unwrap()).toBe("super-secret");
  });

  it("get-key-vault-secret uses vault.azure.net scope", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(
      jsonOk({ id: "id-1", value: "v" }),
    );

    await plugin.execute("get-key-vault-secret", {
      vaultName: "myvault",
      secretName: "s",
    });

    expect(mockGetToken).toHaveBeenCalledWith("https://vault.azure.net/.default");
    expect(mockFetch).toHaveBeenCalledWith(
      "https://myvault.vault.azure.net/secrets/s?api-version=7.4",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer mock-token-123",
        }),
      }),
    );
  });

  it("get-key-vault-secret handles 404", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(jsonError(404, "Not Found"));

    const result = await plugin.execute("get-key-vault-secret", {
      vaultName: "myvault",
      secretName: "nosecret",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("NotFound");
  });

  // ── Key Vault: delete-key-vault-secret ──────────────────────────

  it("delete-key-vault-secret deletes and confirms", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(
      jsonOk({
        id: "https://myvault.vault.azure.net/deletedsecrets/mysecret",
      }),
    );

    const result = await plugin.execute("delete-key-vault-secret", {
      vaultName: "myvault",
      secretName: "mysecret",
    });

    expect(result.success).toBe(true);
    expect(result.data.deleted).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
      "https://myvault.vault.azure.net/secrets/mysecret?api-version=7.4",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("delete-key-vault-secret handles error", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(jsonError(401, "Unauthorized"));

    const result = await plugin.execute("delete-key-vault-secret", {
      vaultName: "myvault",
      secretName: "s",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Unauthorized");
  });

  // ══════════════════════════════════════════════════════════════════
  // ── RBAC: create-role-assignment ────────────────────────────────
  // ══════════════════════════════════════════════════════════════════

  it("create-role-assignment creates assignment and returns id", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(
      jsonOk({
        id: "/subscriptions/sub1/providers/Microsoft.Authorization/roleAssignments/assign-1",
        name: "assign-1",
      }),
    );

    const result = await plugin.execute("create-role-assignment", {
      scope: "subscriptions/sub1",
      roleDefinitionId: "/subscriptions/sub1/providers/Microsoft.Authorization/roleDefinitions/rd-1",
      principalId: "principal-1",
    });

    expect(result.success).toBe(true);
    expect(result.data.roleAssignmentId).toBe("assign-1");
    expect(result.rollbackData?.scope).toBe("subscriptions/sub1");
    expect(result.rollbackData?.roleAssignmentId).toBe("assign-1");
  });

  it("create-role-assignment uses ARM scope", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(
      jsonOk({ id: "id-1", name: "name-1" }),
    );

    await plugin.execute("create-role-assignment", {
      scope: "subscriptions/sub1",
      roleDefinitionId: "rd-1",
      principalId: "p-1",
    });

    expect(mockGetToken).toHaveBeenCalledWith(
      "https://management.azure.com/.default",
    );
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("management.azure.com/subscriptions/sub1/providers/Microsoft.Authorization/roleAssignments/"),
      expect.objectContaining({ method: "PUT" }),
    );
  });

  it("create-role-assignment handles error", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(jsonError(403, "Forbidden"));

    const result = await plugin.execute("create-role-assignment", {
      scope: "subscriptions/sub1",
      roleDefinitionId: "rd-1",
      principalId: "p-1",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Forbidden");
  });

  // ── RBAC: delete-role-assignment ────────────────────────────────

  it("delete-role-assignment deletes assignment", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce({ ok: true });

    const result = await plugin.execute("delete-role-assignment", {
      scope: "subscriptions/sub1",
      roleAssignmentId: "assign-1",
    });

    expect(result.success).toBe(true);
    expect(result.data.deleted).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("roleAssignments/assign-1"),
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("delete-role-assignment handles 404", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(jsonError(404, "Not Found"));

    const result = await plugin.execute("delete-role-assignment", {
      scope: "subscriptions/sub1",
      roleAssignmentId: "missing",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("NotFound");
  });

  // ══════════════════════════════════════════════════════════════════
  // ── Resource Groups: create-resource-group ──────────────────────
  // ══════════════════════════════════════════════════════════════════

  it("create-resource-group creates and returns details", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(
      jsonOk({
        id: "/subscriptions/sub1/resourceGroups/my-rg",
        name: "my-rg",
        location: "eastus",
      }),
    );

    const result = await plugin.execute("create-resource-group", {
      subscriptionId: "sub1",
      resourceGroupName: "my-rg",
      location: "eastus",
    });

    expect(result.success).toBe(true);
    expect(result.data.name).toBe("my-rg");
    expect(result.data.location).toBe("eastus");
    expect(result.rollbackData?.subscriptionId).toBe("sub1");
    expect(result.rollbackData?.resourceGroupName).toBe("my-rg");
  });

  it("create-resource-group calls correct ARM URL", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(
      jsonOk({ id: "id", name: "rg", location: "westus" }),
    );

    await plugin.execute("create-resource-group", {
      subscriptionId: "sub1",
      resourceGroupName: "rg",
      location: "westus",
    });

    expect(mockFetch).toHaveBeenCalledWith(
      "https://management.azure.com/subscriptions/sub1/resourcegroups/rg?api-version=2021-04-01",
      expect.objectContaining({ method: "PUT" }),
    );
  });

  it("create-resource-group handles error", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(jsonError(401, "Unauthorized"));

    const result = await plugin.execute("create-resource-group", {
      subscriptionId: "sub1",
      resourceGroupName: "rg",
      location: "eastus",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Unauthorized");
  });

  // ── Resource Groups: list-resource-groups ───────────────────────

  it("list-resource-groups returns resource groups", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(
      jsonOk({
        value: [
          { id: "id-1", name: "rg-1", location: "eastus" },
          { id: "id-2", name: "rg-2", location: "westus" },
        ],
      }),
    );

    const result = await plugin.execute("list-resource-groups", {
      subscriptionId: "sub1",
    });

    expect(result.success).toBe(true);
    const rgs = result.data.resourceGroups as Array<{
      id: string;
      name: string;
      location: string;
    }>;
    expect(rgs).toHaveLength(2);
    expect(rgs[0].name).toBe("rg-1");
  });

  it("list-resource-groups handles empty list", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(jsonOk({ value: [] }));

    const result = await plugin.execute("list-resource-groups", {
      subscriptionId: "sub1",
    });

    expect(result.success).toBe(true);
    expect(result.data.resourceGroups).toEqual([]);
  });

  it("list-resource-groups handles error", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(jsonError(403, "Forbidden"));

    const result = await plugin.execute("list-resource-groups", {
      subscriptionId: "sub1",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Forbidden");
  });

  // ══════════════════════════════════════════════════════════════════
  // ── Managed Identity: create-managed-identity ───────────────────
  // ══════════════════════════════════════════════════════════════════

  it("create-managed-identity creates identity and returns details", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(
      jsonOk({
        id: "/subscriptions/sub1/resourceGroups/rg1/providers/Microsoft.ManagedIdentity/userAssignedIdentities/my-id",
        name: "my-id",
        properties: {
          principalId: "principal-abc",
          clientId: "client-xyz",
        },
      }),
    );

    const result = await plugin.execute("create-managed-identity", {
      subscriptionId: "sub1",
      resourceGroupName: "rg1",
      identityName: "my-id",
      location: "eastus",
    });

    expect(result.success).toBe(true);
    expect(result.data.name).toBe("my-id");
    expect(result.data.principalId).toBe("principal-abc");
    expect(result.data.clientId).toBe("client-xyz");
    expect(result.rollbackData?.subscriptionId).toBe("sub1");
    expect(result.rollbackData?.resourceGroupName).toBe("rg1");
    expect(result.rollbackData?.identityName).toBe("my-id");
  });

  it("create-managed-identity calls correct ARM URL", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(
      jsonOk({
        id: "id",
        name: "mi",
        properties: { principalId: "p", clientId: "c" },
      }),
    );

    await plugin.execute("create-managed-identity", {
      subscriptionId: "sub1",
      resourceGroupName: "rg1",
      identityName: "mi",
      location: "eastus",
    });

    expect(mockFetch).toHaveBeenCalledWith(
      "https://management.azure.com/subscriptions/sub1/resourceGroups/rg1/providers/Microsoft.ManagedIdentity/userAssignedIdentities/mi?api-version=2023-01-31",
      expect.objectContaining({ method: "PUT" }),
    );
  });

  it("create-managed-identity handles error", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(jsonError(404, "Not Found"));

    const result = await plugin.execute("create-managed-identity", {
      subscriptionId: "sub1",
      resourceGroupName: "rg-missing",
      identityName: "mi",
      location: "eastus",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("NotFound");
  });

  // ══════════════════════════════════════════════════════════════════
  // ── Rollback: existing actions ──────────────────────────────────
  // ══════════════════════════════════════════════════════════════════

  it("rollback for create-app-secret revokes the secret", async () => {
    await initPlugin(plugin);

    const executeResult = {
      success: true,
      data: { keyId: "key-abc-123" },
      rollbackData: {
        appId: "app-123",
        keyId: "key-abc-123",
      },
    };

    const undoFn = await plugin.rollback(
      "create-app-secret",
      { appId: "app-123", displayName: "test" },
      executeResult,
    );

    mockFetch.mockResolvedValueOnce({ ok: true });
    await undoFn();

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("removePassword"),
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("rollback for rotate-app-secret revokes the new key", async () => {
    await initPlugin(plugin);

    const executeResult = {
      success: true,
      data: { newKeyId: "new-key-456" },
      rollbackData: {
        appId: "app-123",
        newKeyId: "new-key-456",
      },
    };

    const undoFn = await plugin.rollback(
      "rotate-app-secret",
      { appId: "app-123", oldKeyId: "old", displayName: "test" },
      executeResult,
    );

    mockFetch.mockResolvedValueOnce({ ok: true });
    await undoFn();

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("removePassword"),
      expect.objectContaining({ method: "POST" }),
    );
  });

  // ── Rollback: set-key-vault-secret (with previous value) ───────

  it("rollback for set-key-vault-secret restores previous value", async () => {
    await initPlugin(plugin);

    const executeResult = {
      success: true,
      data: {},
      rollbackData: {
        vaultName: "myvault",
        secretName: "mysecret",
        previousValue: "old-value",
      },
    };

    const undoFn = await plugin.rollback(
      "set-key-vault-secret",
      {},
      executeResult,
    );

    mockFetch.mockResolvedValueOnce(jsonOk({}));
    await undoFn();

    expect(mockFetch).toHaveBeenCalledWith(
      "https://myvault.vault.azure.net/secrets/mysecret?api-version=7.4",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ value: "old-value" }),
      }),
    );
  });

  it("rollback for set-key-vault-secret deletes when no previous value", async () => {
    await initPlugin(plugin);

    const executeResult = {
      success: true,
      data: {},
      rollbackData: {
        vaultName: "myvault",
        secretName: "mysecret",
        previousValue: null,
      },
    };

    const undoFn = await plugin.rollback(
      "set-key-vault-secret",
      {},
      executeResult,
    );

    mockFetch.mockResolvedValueOnce({ ok: true });
    await undoFn();

    expect(mockFetch).toHaveBeenCalledWith(
      "https://myvault.vault.azure.net/secrets/mysecret?api-version=7.4",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  // ── Rollback: create-role-assignment ────────────────────────────

  it("rollback for create-role-assignment deletes assignment", async () => {
    await initPlugin(plugin);

    const executeResult = {
      success: true,
      data: {},
      rollbackData: {
        scope: "subscriptions/sub1",
        roleAssignmentId: "assign-1",
      },
    };

    const undoFn = await plugin.rollback(
      "create-role-assignment",
      {},
      executeResult,
    );

    mockFetch.mockResolvedValueOnce({ ok: true });
    await undoFn();

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("roleAssignments/assign-1"),
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  // ── Rollback: create-resource-group ─────────────────────────────

  it("rollback for create-resource-group deletes the resource group", async () => {
    await initPlugin(plugin);

    const executeResult = {
      success: true,
      data: {},
      rollbackData: {
        subscriptionId: "sub1",
        resourceGroupName: "my-rg",
      },
    };

    const undoFn = await plugin.rollback(
      "create-resource-group",
      {},
      executeResult,
    );

    mockFetch.mockResolvedValueOnce({ ok: true });
    await undoFn();

    expect(mockFetch).toHaveBeenCalledWith(
      "https://management.azure.com/subscriptions/sub1/resourcegroups/my-rg?api-version=2021-04-01",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  // ── Rollback: create-managed-identity ───────────────────────────

  it("rollback for create-managed-identity deletes the identity", async () => {
    await initPlugin(plugin);

    const executeResult = {
      success: true,
      data: {},
      rollbackData: {
        subscriptionId: "sub1",
        resourceGroupName: "rg1",
        identityName: "my-id",
      },
    };

    const undoFn = await plugin.rollback(
      "create-managed-identity",
      {},
      executeResult,
    );

    mockFetch.mockResolvedValueOnce({ ok: true });
    await undoFn();

    expect(mockFetch).toHaveBeenCalledWith(
      "https://management.azure.com/subscriptions/sub1/resourceGroups/rg1/providers/Microsoft.ManagedIdentity/userAssignedIdentities/my-id?api-version=2023-01-31",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  // ── Rollback: non-reversible actions throw ────────────────────

  it("rollback for revoke-app-secret throws (not reversible)", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.rollback(
        "revoke-app-secret",
        { appId: "app-123", keyId: "key-1" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for list-app-registrations throws (not reversible)", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.rollback(
        "list-app-registrations",
        {},
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for get-key-vault-secret throws (not reversible)", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.rollback(
        "get-key-vault-secret",
        {},
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for delete-key-vault-secret throws (not reversible)", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.rollback(
        "delete-key-vault-secret",
        {},
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for delete-role-assignment throws (not reversible)", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.rollback(
        "delete-role-assignment",
        {},
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for list-resource-groups throws (not reversible)", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.rollback(
        "list-resource-groups",
        {},
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  // ── Rollback: missing rollbackData ─────────────────────────────

  it("rollback for create-app-secret throws on missing rollbackData", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.rollback("create-app-secret", {}, { success: true, data: {} }),
    ).rejects.toThrow("missing rollbackData");
  });

  it("rollback for set-key-vault-secret throws on missing rollbackData", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.rollback("set-key-vault-secret", {}, { success: true, data: {} }),
    ).rejects.toThrow("missing rollbackData");
  });

  it("rollback for create-role-assignment throws on missing rollbackData", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.rollback("create-role-assignment", {}, { success: true, data: {} }),
    ).rejects.toThrow("missing rollbackData");
  });

  it("rollback for create-resource-group throws on missing rollbackData", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.rollback("create-resource-group", {}, { success: true, data: {} }),
    ).rejects.toThrow("missing rollbackData");
  });

  it("rollback for create-managed-identity throws on missing rollbackData", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.rollback("create-managed-identity", {}, { success: true, data: {} }),
    ).rejects.toThrow("missing rollbackData");
  });

  // ── Unknown action ────────────────────────────────────────────

  it("execute throws on unknown action", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.execute("nonexistent-action", {}),
    ).rejects.toThrow("Unknown action: nonexistent-action");
  });

  it("rollback throws on unknown action", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.rollback("nonexistent-action", {}, { success: true, data: {} }),
    ).rejects.toThrow("Unknown action: nonexistent-action");
  });

  // ── Error handling ────────────────────────────────────────────

  it("handles Unauthorized (401) error gracefully", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(jsonError(401, "Unauthorized"));

    const result = await plugin.execute("create-app-secret", {
      appId: "app-123",
      displayName: "test",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Unauthorized");
  });

  it("handles Forbidden (403) error gracefully", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(jsonError(403, "Forbidden"));

    const result = await plugin.execute("revoke-app-secret", {
      appId: "app-123",
      keyId: "key-1",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Forbidden");
  });

  it("handles Not Found (404) error gracefully", async () => {
    await initPlugin(plugin);

    mockFetch.mockResolvedValueOnce(jsonError(404, "Not Found"));

    const result = await plugin.execute("revoke-app-secret", {
      appId: "app-999",
      keyId: "key-999",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("NotFound");
  });

  // ── Error handling for new actions ─────────────────────────────

  it("handles generic error for create-role-assignment", async () => {
    await initPlugin(plugin);

    mockFetch.mockRejectedValueOnce(new Error("network timeout"));

    const result = await plugin.execute("create-role-assignment", {
      scope: "subscriptions/sub1",
      roleDefinitionId: "rd-1",
      principalId: "p-1",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("AzureError");
  });

  it("handles generic error for create-managed-identity", async () => {
    await initPlugin(plugin);

    mockFetch.mockRejectedValueOnce(new Error("connection refused"));

    const result = await plugin.execute("create-managed-identity", {
      subscriptionId: "sub1",
      resourceGroupName: "rg1",
      identityName: "mi",
      location: "eastus",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("AzureError");
  });

  // ── discover() ────────────────────────────────────────────────

  it("discover lists app registrations and credentials", async () => {
    await initPlugin(plugin);

    // Graph: app registrations
    mockFetch.mockResolvedValueOnce(
      jsonOk({
        value: [
          {
            id: "obj-1",
            appId: "app-1",
            displayName: "App One",
            passwordCredentials: [
              {
                keyId: "cred-1",
                displayName: "My Cred",
                endDateTime: "2025-12-31T23:59:59Z",
              },
            ],
          },
          {
            id: "obj-2",
            appId: "app-2",
            displayName: "App Two",
            passwordCredentials: [],
          },
        ],
      }),
    );

    // ARM: resource groups
    mockFetch.mockResolvedValueOnce(
      jsonOk({
        value: [
          { id: "/subscriptions/sub1/resourceGroups/rg-1", name: "rg-1", location: "eastus" },
        ],
      }),
    );

    // ARM: role assignments
    mockFetch.mockResolvedValueOnce(
      jsonOk({
        value: [
          {
            id: "/subscriptions/sub1/providers/Microsoft.Authorization/roleAssignments/ra-1",
            name: "ra-1",
            properties: {
              roleDefinitionId: "rd-1",
              principalId: "p-1",
              scope: "/subscriptions/sub1",
            },
          },
        ],
      }),
    );

    // ARM: list vaults
    mockFetch.mockResolvedValueOnce(
      jsonOk({
        value: [
          {
            id: "/subscriptions/sub1/resourceGroups/rg-1/providers/Microsoft.KeyVault/vaults/vault1",
            name: "vault1",
            properties: { vaultUri: "https://vault1.vault.azure.net" },
          },
        ],
      }),
    );

    // Key Vault: list secrets in vault1
    mockFetch.mockResolvedValueOnce(
      jsonOk({
        value: [
          {
            id: "https://vault1.vault.azure.net/secrets/secret1",
            attributes: { enabled: true },
          },
        ],
      }),
    );

    const discovery = await plugin.discover({});

    expect(discovery.provider).toBe("azure");
    expect(discovery.scannedAt).toBeInstanceOf(Date);

    // 2 apps + 1 credential + 1 resource group + 1 role assignment + 1 vault + 1 kv secret = 7
    expect(discovery.resources).toHaveLength(7);

    const apps = discovery.resources.filter(
      (r) => r.type === "app-registration",
    );
    expect(apps).toHaveLength(2);
    expect(apps[0].name).toBe("App One");
    expect(apps[0].metadata.credentialCount).toBe("1");

    const secrets = discovery.resources.filter((r) => r.type === "app-secret");
    expect(secrets).toHaveLength(1);
    expect(secrets[0].metadata.appId).toBe("app-1");

    const rgs = discovery.resources.filter((r) => r.type === "resource-group");
    expect(rgs).toHaveLength(1);
    expect(rgs[0].name).toBe("rg-1");

    const ras = discovery.resources.filter((r) => r.type === "role-assignment");
    expect(ras).toHaveLength(1);
    expect(ras[0].metadata.principalId).toBe("p-1");

    const vaults = discovery.resources.filter((r) => r.type === "key-vault");
    expect(vaults).toHaveLength(1);
    expect(vaults[0].name).toBe("vault1");

    const kvSecrets = discovery.resources.filter((r) => r.type === "key-vault-secret");
    expect(kvSecrets).toHaveLength(1);
    expect(kvSecrets[0].name).toBe("vault1/secret1");

    // Ensure no secret values in discovery
    const serialized = JSON.stringify(discovery);
    expect(serialized).not.toContain("secretText");
    expect(serialized).not.toContain("clientSecret");
  });

  it("discover handles partial failures gracefully", async () => {
    await initPlugin(plugin);

    // Graph: apps succeed
    mockFetch.mockResolvedValueOnce(
      jsonOk({
        value: [
          {
            id: "obj-1",
            appId: "app-1",
            displayName: "App One",
            passwordCredentials: [],
          },
        ],
      }),
    );

    // ARM: resource groups fail
    mockFetch.mockRejectedValueOnce(new Error("timeout"));

    // ARM: role assignments fail
    mockFetch.mockRejectedValueOnce(new Error("timeout"));

    // ARM: vaults fail
    mockFetch.mockRejectedValueOnce(new Error("timeout"));

    const discovery = await plugin.discover({});

    expect(discovery.provider).toBe("azure");
    // Should still have the app registration
    expect(discovery.resources).toHaveLength(1);
    expect(discovery.resources[0].type).toBe("app-registration");
  });

  // ── destroy() ─────────────────────────────────────────────────

  it("destroy() cleans up clients", async () => {
    await initPlugin(plugin);
    await plugin.destroy();

    await expect(
      plugin.execute("list-app-registrations", {}),
    ).rejects.toThrow("not initialized");
  });

  // ── Missing params ────────────────────────────────────────────

  it("throws on missing required param for create-app-secret", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.execute("create-app-secret", {}),
    ).rejects.toThrow("Missing required parameter: appId");
  });

  it("throws on missing required param for set-key-vault-secret", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.execute("set-key-vault-secret", { vaultName: "v" }),
    ).rejects.toThrow("Missing required parameter: secretName");
  });

  it("throws on missing required param for create-role-assignment", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.execute("create-role-assignment", {}),
    ).rejects.toThrow("Missing required parameter: scope");
  });

  it("throws on missing required param for create-resource-group", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.execute("create-resource-group", { subscriptionId: "s" }),
    ).rejects.toThrow("Missing required parameter: resourceGroupName");
  });

  it("throws on missing required param for create-managed-identity", async () => {
    await initPlugin(plugin);

    await expect(
      plugin.execute("create-managed-identity", {
        subscriptionId: "s",
        resourceGroupName: "rg",
      }),
    ).rejects.toThrow("Missing required parameter: identityName");
  });
});
