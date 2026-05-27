import { describe, it, expect, vi, beforeEach } from "vitest";
import { GCPPlugin } from "./plugin.js";
import { SecretBox } from "@rot-balance/core";

// ── Mock IAMAdminClient methods ─────────────────────────────────────

const mockCreateServiceAccountKey = vi.fn();
const mockDisableServiceAccountKey = vi.fn();
const mockEnableServiceAccountKey = vi.fn();
const mockDeleteServiceAccountKey = vi.fn();
const mockListServiceAccounts = vi.fn();
const mockListServiceAccountKeys = vi.fn();
const mockGetIamPolicy = vi.fn();
const mockSetIamPolicy = vi.fn();
const mockCloseIAM = vi.fn();

const mockIAMAdminClient = {
  createServiceAccountKey: mockCreateServiceAccountKey,
  disableServiceAccountKey: mockDisableServiceAccountKey,
  enableServiceAccountKey: mockEnableServiceAccountKey,
  deleteServiceAccountKey: mockDeleteServiceAccountKey,
  listServiceAccounts: mockListServiceAccounts,
  listServiceAccountKeys: mockListServiceAccountKeys,
  getIamPolicy: mockGetIamPolicy,
  setIamPolicy: mockSetIamPolicy,
  close: mockCloseIAM,
};

// ── Mock SecretManagerClient methods ────────────────────────────────

const mockCreateSecret = vi.fn();
const mockAddSecretVersion = vi.fn();
const mockAccessSecretVersion = vi.fn();
const mockDeleteSecret = vi.fn();
const mockListSecrets = vi.fn();
const mockCloseSecretManager = vi.fn();

const mockSecretManagerClient = {
  createSecret: mockCreateSecret,
  addSecretVersion: mockAddSecretVersion,
  accessSecretVersion: mockAccessSecretVersion,
  deleteSecret: mockDeleteSecret,
  listSecrets: mockListSecrets,
  close: mockCloseSecretManager,
};

// ── Mock CloudRunClient methods ─────────────────────────────────────

const mockGetService = vi.fn();
const mockCreateService = vi.fn();
const mockUpdateService = vi.fn();
const mockDeleteService = vi.fn();
const mockListServices = vi.fn();
const mockCloseCloudRun = vi.fn();

const mockCloudRunClient = {
  getService: mockGetService,
  createService: mockCreateService,
  updateService: mockUpdateService,
  deleteService: mockDeleteService,
  listServices: mockListServices,
  close: mockCloseCloudRun,
};

// ── Mock PubSubClient methods ──────────────────────────────────────

const mockCreateTopic = vi.fn();
const mockDeleteTopic = vi.fn();
const mockPublish = vi.fn();
const mockListTopics = vi.fn();
const mockClosePubSub = vi.fn();

const mockPubSubClient = {
  createTopic: mockCreateTopic,
  deleteTopic: mockDeleteTopic,
  publish: mockPublish,
  listTopics: mockListTopics,
  close: mockClosePubSub,
};

/**
 * Subclass that injects all mock clients via the
 * protected buildXxxClient() override points.
 */
class TestableGCPPlugin extends GCPPlugin {
  protected buildIAMClient(): typeof mockIAMAdminClient {
    return mockIAMAdminClient;
  }
  protected buildSecretManagerClient(): typeof mockSecretManagerClient {
    return mockSecretManagerClient;
  }
  protected buildCloudRunClient(): typeof mockCloudRunClient {
    return mockCloudRunClient;
  }
  protected buildPubSubClient(): typeof mockPubSubClient {
    return mockPubSubClient;
  }
}

// ── Tests ─────────────────────────────────────────────────────────

describe("GCPPlugin", () => {
  let plugin: TestableGCPPlugin;

  beforeEach(() => {
    vi.clearAllMocks();
    plugin = new TestableGCPPlugin();
  });

  // ── Metadata ────────────────────────────────────────────────────

  it("has correct name, version, and description", () => {
    expect(plugin.name).toBe("gcp");
    expect(plugin.version).toBe("0.2.0");
    expect(plugin.description).toContain("GCP plugin");
  });

  it("exposes all 12 actions", () => {
    expect(Object.keys(plugin.actions).sort()).toEqual([
      "create-secret",
      "create-service-account-key",
      "create-topic",
      "delete-secret",
      "delete-service-account-key",
      "deploy-service",
      "disable-service-account-key",
      "enable-service-account-key",
      "get-secret-version",
      "get-service",
      "publish-message",
      "set-iam-policy",
    ]);
  });

  it("marks delete-service-account-key as not reversible", () => {
    expect(plugin.actions["delete-service-account-key"].reversible).toBe(false);
  });

  it("marks create-service-account-key as reversible", () => {
    expect(plugin.actions["create-service-account-key"].reversible).toBe(true);
  });

  it("marks delete-secret as not reversible", () => {
    expect(plugin.actions["delete-secret"].reversible).toBe(false);
  });

  it("marks publish-message as not reversible", () => {
    expect(plugin.actions["publish-message"].reversible).toBe(false);
  });

  it("marks get-secret-version as not reversible", () => {
    expect(plugin.actions["get-secret-version"].reversible).toBe(false);
  });

  it("marks get-service as not reversible", () => {
    expect(plugin.actions["get-service"].reversible).toBe(false);
  });

  it("marks create-secret as reversible", () => {
    expect(plugin.actions["create-secret"].reversible).toBe(true);
  });

  it("marks deploy-service as reversible", () => {
    expect(plugin.actions["deploy-service"].reversible).toBe(true);
  });

  it("marks create-topic as reversible", () => {
    expect(plugin.actions["create-topic"].reversible).toBe(true);
  });

  it("marks set-iam-policy as reversible", () => {
    expect(plugin.actions["set-iam-policy"].reversible).toBe(true);
  });

  // ── initialize() ───────────────────────────────────────────────

  it("initialize() creates all clients with credentials", async () => {
    await plugin.initialize({
      credentials: {
        projectId: "my-project",
        keyFile: "/path/to/key.json",
      },
    });

    mockCreateServiceAccountKey.mockResolvedValueOnce([
      {
        name: "projects/my-project/serviceAccounts/sa@proj.iam.gserviceaccount.com/keys/key123",
        privateKeyData: "base64-encoded-key",
        validAfterTime: "2024-01-01T00:00:00Z",
        validBeforeTime: "2025-01-01T00:00:00Z",
      },
    ]);

    const result = await plugin.execute("create-service-account-key", {
      serviceAccountEmail: "sa@proj.iam.gserviceaccount.com",
    });
    expect(result.success).toBe(true);
  });

  it("initialize() works without explicit credentials (default chain)", async () => {
    await plugin.initialize({});

    mockCreateServiceAccountKey.mockResolvedValueOnce([
      {
        name: "projects/unknown/serviceAccounts/sa@proj.iam.gserviceaccount.com/keys/key123",
        privateKeyData: "base64-encoded-key",
      },
    ]);

    const result = await plugin.execute("create-service-account-key", {
      serviceAccountEmail: "sa@proj.iam.gserviceaccount.com",
    });
    expect(result.success).toBe(true);
  });

  it("throws if not initialized", async () => {
    await expect(
      plugin.execute("create-service-account-key", {
        serviceAccountEmail: "test@example.com",
      }),
    ).rejects.toThrow("not initialized");
  });

  // ── create-service-account-key ────────────────────────────────

  it("create-service-account-key returns keyId and SecretBox", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    mockCreateServiceAccountKey.mockResolvedValueOnce([
      {
        name: "projects/my-project/serviceAccounts/sa@proj.iam.gserviceaccount.com/keys/key123",
        privateKeyData: "super-secret-private-key-data",
        validAfterTime: "2024-01-01T00:00:00Z",
        validBeforeTime: "2025-01-01T00:00:00Z",
      },
    ]);

    const result = await plugin.execute("create-service-account-key", {
      serviceAccountEmail: "sa@proj.iam.gserviceaccount.com",
    });

    expect(result.success).toBe(true);
    expect(result.data.keyId).toBe("key123");
    expect(SecretBox.isSecretBox(result.data.privateKeyData)).toBe(true);
    expect(String(result.data.privateKeyData)).toBe("[REDACTED]");
    expect(JSON.stringify(result.data.privateKeyData)).toBe('"[REDACTED]"');
    expect(result.rollbackData?.keyName).toContain("key123");
  });

  // ── disable-service-account-key ───────────────────────────────

  it("disable-service-account-key disables the key", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });
    mockDisableServiceAccountKey.mockResolvedValueOnce([{}]);

    const keyName = "projects/my-project/serviceAccounts/sa@example.com/keys/key123";
    const result = await plugin.execute("disable-service-account-key", {
      keyName,
    });

    expect(result.success).toBe(true);
    expect(result.data.keyName).toBe(keyName);
    expect(result.data.disabled).toBe(true);
    expect(mockDisableServiceAccountKey).toHaveBeenCalledWith({ name: keyName });
  });

  // ── enable-service-account-key ────────────────────────────────

  it("enable-service-account-key enables the key", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });
    mockEnableServiceAccountKey.mockResolvedValueOnce([{}]);

    const keyName = "projects/my-project/serviceAccounts/sa@example.com/keys/key123";
    const result = await plugin.execute("enable-service-account-key", {
      keyName,
    });

    expect(result.success).toBe(true);
    expect(result.data.keyName).toBe(keyName);
    expect(result.data.enabled).toBe(true);
    expect(mockEnableServiceAccountKey).toHaveBeenCalledWith({ name: keyName });
  });

  // ── delete-service-account-key ────────────────────────────────

  it("delete-service-account-key deletes the key", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });
    mockDeleteServiceAccountKey.mockResolvedValueOnce([{}]);

    const keyName = "projects/my-project/serviceAccounts/sa@example.com/keys/key123";
    const result = await plugin.execute("delete-service-account-key", {
      keyName,
    });

    expect(result.success).toBe(true);
    expect(result.data.keyName).toBe(keyName);
    expect(result.data.deleted).toBe(true);
  });

  // ── set-iam-policy ────────────────────────────────────────────

  it("set-iam-policy sets policy and stores previous for rollback", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const resource = "projects/my-project/serviceAccounts/sa@example.com";
    const previousPolicy = {
      version: 1,
      bindings: [{ role: "roles/viewer", members: ["user:old@example.com"] }],
      etag: "etag-1",
    };
    const newPolicy = {
      version: 1,
      bindings: [{ role: "roles/editor", members: ["user:new@example.com"] }],
    };
    const returnedPolicy = { ...newPolicy, etag: "etag-2" };

    mockGetIamPolicy.mockResolvedValueOnce([previousPolicy]);
    mockSetIamPolicy.mockResolvedValueOnce([returnedPolicy]);

    const result = await plugin.execute("set-iam-policy", {
      resource,
      policy: newPolicy,
    });

    expect(result.success).toBe(true);
    expect(result.data.resource).toBe(resource);
    expect(result.rollbackData?.resource).toBe(resource);
    expect(result.rollbackData?.previousPolicy).toEqual(previousPolicy);
    expect(mockSetIamPolicy).toHaveBeenCalledWith({
      resource,
      policy: newPolicy,
    });
  });

  it("set-iam-policy throws on missing policy parameter", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    await expect(
      plugin.execute("set-iam-policy", { resource: "projects/x" }),
    ).rejects.toThrow("Missing required parameter: policy");
  });

  it("set-iam-policy handles PermissionDenied error", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const permError = new Error("Permission denied");
    (permError as Error & { code: number }).code = 7;
    mockGetIamPolicy.mockRejectedValueOnce(permError);

    const result = await plugin.execute("set-iam-policy", {
      resource: "projects/x/serviceAccounts/sa@example.com",
      policy: { bindings: [] },
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("PermissionDenied");
  });

  // ── create-secret ─────────────────────────────────────────────

  it("create-secret creates a secret without initial data", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    mockCreateSecret.mockResolvedValueOnce([
      {
        name: "projects/my-project/secrets/my-secret",
        createTime: "2024-01-01T00:00:00Z",
      },
    ]);

    const result = await plugin.execute("create-secret", {
      secretId: "my-secret",
      projectId: "my-project",
    });

    expect(result.success).toBe(true);
    expect(result.data.secretName).toBe("projects/my-project/secrets/my-secret");
    expect(result.data.versionName).toBe("");
    expect(result.rollbackData?.secretName).toBe("projects/my-project/secrets/my-secret");
    expect(mockCreateSecret).toHaveBeenCalledWith({
      parent: "projects/my-project",
      secretId: "my-secret",
      secret: { replication: { automatic: {} } },
    });
  });

  it("create-secret creates a secret with initial data", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    mockCreateSecret.mockResolvedValueOnce([
      { name: "projects/my-project/secrets/my-secret" },
    ]);
    mockAddSecretVersion.mockResolvedValueOnce([
      { name: "projects/my-project/secrets/my-secret/versions/1" },
    ]);

    const result = await plugin.execute("create-secret", {
      secretId: "my-secret",
      projectId: "my-project",
      secretData: "super-secret-value",
    });

    expect(result.success).toBe(true);
    expect(result.data.versionName).toBe("projects/my-project/secrets/my-secret/versions/1");
    expect(mockAddSecretVersion).toHaveBeenCalledWith({
      parent: "projects/my-project/secrets/my-secret",
      payload: { data: btoa("super-secret-value") },
    });
  });

  it("create-secret handles AlreadyExists error", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const existsError = new Error("Secret already exists");
    (existsError as Error & { code: number }).code = 6;
    mockCreateSecret.mockRejectedValueOnce(existsError);

    const result = await plugin.execute("create-secret", {
      secretId: "my-secret",
      projectId: "my-project",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("AlreadyExists");
  });

  // ── get-secret-version ────────────────────────────────────────

  it("get-secret-version returns payload wrapped in SecretBox", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    mockAccessSecretVersion.mockResolvedValueOnce([
      {
        name: "projects/my-project/secrets/my-secret/versions/1",
        payload: { data: "c2VjcmV0LXZhbHVl" },
      },
    ]);

    const result = await plugin.execute("get-secret-version", {
      secretName: "projects/my-project/secrets/my-secret/versions/latest",
    });

    expect(result.success).toBe(true);
    expect(SecretBox.isSecretBox(result.data.payload)).toBe(true);
    expect(String(result.data.payload)).toBe("[REDACTED]");
    expect(JSON.stringify(result.data.payload)).toBe('"[REDACTED]"');
    // The actual value is accessible via unwrap
    expect((result.data.payload as SecretBox).unwrap()).toBe("c2VjcmV0LXZhbHVl");
  });

  it("get-secret-version handles NotFound error", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const notFoundError = new Error("Secret version not found");
    (notFoundError as Error & { code: number }).code = 5;
    mockAccessSecretVersion.mockRejectedValueOnce(notFoundError);

    const result = await plugin.execute("get-secret-version", {
      secretName: "projects/my-project/secrets/nonexistent/versions/1",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("NotFound");
  });

  // ── delete-secret ─────────────────────────────────────────────

  it("delete-secret deletes the secret", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });
    mockDeleteSecret.mockResolvedValueOnce([{}]);

    const result = await plugin.execute("delete-secret", {
      secretName: "projects/my-project/secrets/my-secret",
    });

    expect(result.success).toBe(true);
    expect(result.data.secretName).toBe("projects/my-project/secrets/my-secret");
    expect(result.data.deleted).toBe(true);
    expect(mockDeleteSecret).toHaveBeenCalledWith({
      name: "projects/my-project/secrets/my-secret",
    });
  });

  it("delete-secret handles NotFound error", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const notFoundError = new Error("Secret not found");
    (notFoundError as Error & { code: number }).code = 5;
    mockDeleteSecret.mockRejectedValueOnce(notFoundError);

    const result = await plugin.execute("delete-secret", {
      secretName: "projects/my-project/secrets/nonexistent",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("NotFound");
  });

  // ── deploy-service ────────────────────────────────────────────

  it("deploy-service creates a new Cloud Run service", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    // getService throws NotFound — service does not exist yet
    const notFoundError = new Error("Service not found");
    (notFoundError as Error & { code: number }).code = 5;
    mockGetService.mockRejectedValueOnce(notFoundError);

    mockCreateService.mockResolvedValueOnce([
      {
        name: "projects/my-project/locations/us-central1/services/my-svc",
        uri: "https://my-svc-abc123.run.app",
        latestReadyRevision: "my-svc-00001-rev",
      },
    ]);

    const result = await plugin.execute("deploy-service", {
      serviceName: "my-svc",
      projectId: "my-project",
      region: "us-central1",
      image: "gcr.io/my-project/my-svc:latest",
    });

    expect(result.success).toBe(true);
    expect(result.data.uri).toBe("https://my-svc-abc123.run.app");
    expect(result.data.latestRevision).toBe("my-svc-00001-rev");
    expect(result.rollbackData?.isNewService).toBe(true);
    expect(mockCreateService).toHaveBeenCalledWith({
      parent: "projects/my-project/locations/us-central1",
      serviceId: "my-svc",
      service: { template: { containers: [{ image: "gcr.io/my-project/my-svc:latest" }] } },
    });
  });

  it("deploy-service updates an existing Cloud Run service", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    // getService returns existing service
    mockGetService.mockResolvedValueOnce([
      {
        name: "projects/my-project/locations/us-central1/services/my-svc",
        latestReadyRevision: "my-svc-00001-rev",
        template: { containers: [{ image: "gcr.io/my-project/my-svc:v1" }] },
      },
    ]);

    mockUpdateService.mockResolvedValueOnce([
      {
        name: "projects/my-project/locations/us-central1/services/my-svc",
        uri: "https://my-svc-abc123.run.app",
        latestReadyRevision: "my-svc-00002-rev",
      },
    ]);

    const result = await plugin.execute("deploy-service", {
      serviceName: "my-svc",
      projectId: "my-project",
      region: "us-central1",
      image: "gcr.io/my-project/my-svc:v2",
    });

    expect(result.success).toBe(true);
    expect(result.rollbackData?.isNewService).toBe(false);
    expect(result.rollbackData?.previousImage).toBe("gcr.io/my-project/my-svc:v1");
    expect(result.rollbackData?.previousRevision).toBe("my-svc-00001-rev");
    expect(mockUpdateService).toHaveBeenCalled();
  });

  it("deploy-service handles PermissionDenied error", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const permError = new Error("Permission denied");
    (permError as Error & { code: number }).code = 7;
    mockGetService.mockRejectedValueOnce(permError);

    // The outer try/catch should handle the permission error
    const result = await plugin.execute("deploy-service", {
      serviceName: "my-svc",
      projectId: "my-project",
      region: "us-central1",
      image: "gcr.io/my-project/my-svc:latest",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("PermissionDenied");
  });

  // ── get-service ───────────────────────────────────────────────

  it("get-service returns service info", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    mockGetService.mockResolvedValueOnce([
      {
        name: "projects/my-project/locations/us-central1/services/my-svc",
        uri: "https://my-svc-abc123.run.app",
        latestReadyRevision: "my-svc-00001-rev",
        template: { containers: [{ image: "gcr.io/my-project/my-svc:v1" }] },
      },
    ]);

    const result = await plugin.execute("get-service", {
      serviceName: "my-svc",
      projectId: "my-project",
      region: "us-central1",
    });

    expect(result.success).toBe(true);
    expect(result.data.serviceName).toBe(
      "projects/my-project/locations/us-central1/services/my-svc",
    );
    expect(result.data.uri).toBe("https://my-svc-abc123.run.app");
    expect(result.data.image).toBe("gcr.io/my-project/my-svc:v1");
    expect(result.data.latestRevision).toBe("my-svc-00001-rev");
  });

  it("get-service handles NotFound error", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const notFoundError = new Error("Service not found");
    (notFoundError as Error & { code: number }).code = 5;
    mockGetService.mockRejectedValueOnce(notFoundError);

    const result = await plugin.execute("get-service", {
      serviceName: "nonexistent",
      projectId: "my-project",
      region: "us-central1",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("NotFound");
  });

  // ── create-topic ──────────────────────────────────────────────

  it("create-topic creates a Pub/Sub topic", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    mockCreateTopic.mockResolvedValueOnce([
      { name: "projects/my-project/topics/my-topic" },
    ]);

    const result = await plugin.execute("create-topic", {
      topicName: "my-topic",
      projectId: "my-project",
    });

    expect(result.success).toBe(true);
    expect(result.data.topicName).toBe("my-topic");
    expect(result.data.fullName).toBe("projects/my-project/topics/my-topic");
    expect(result.rollbackData?.fullName).toBe("projects/my-project/topics/my-topic");
    expect(mockCreateTopic).toHaveBeenCalledWith({
      name: "projects/my-project/topics/my-topic",
    });
  });

  it("create-topic handles AlreadyExists error", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const existsError = new Error("Topic already exists");
    (existsError as Error & { code: number }).code = 6;
    mockCreateTopic.mockRejectedValueOnce(existsError);

    const result = await plugin.execute("create-topic", {
      topicName: "my-topic",
      projectId: "my-project",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("AlreadyExists");
  });

  // ── publish-message ───────────────────────────────────────────

  it("publish-message publishes to a topic", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    mockPublish.mockResolvedValueOnce([{ messageIds: ["msg-123"] }]);

    const result = await plugin.execute("publish-message", {
      topicName: "my-topic",
      projectId: "my-project",
      message: "hello world",
    });

    expect(result.success).toBe(true);
    expect(result.data.messageId).toBe("msg-123");
    expect(result.data.topicName).toBe("projects/my-project/topics/my-topic");
    expect(mockPublish).toHaveBeenCalledWith({
      topic: "projects/my-project/topics/my-topic",
      messages: [{ data: btoa("hello world") }],
    });
  });

  it("publish-message handles generic GCP error", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    mockPublish.mockRejectedValueOnce(new Error("Internal error"));

    const result = await plugin.execute("publish-message", {
      topicName: "my-topic",
      projectId: "my-project",
      message: "hello",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("GCPError");
  });

  // ── Rollback: create-service-account-key ──────────────────────

  it("rollback for create-service-account-key deletes the key", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const keyName = "projects/my-project/serviceAccounts/sa@example.com/keys/key123";
    const executeResult = {
      success: true,
      data: { keyId: "key123", keyName },
      rollbackData: { keyName },
    };

    const undoFn = await plugin.rollback(
      "create-service-account-key",
      { serviceAccountEmail: "sa@example.com" },
      executeResult,
    );

    mockDeleteServiceAccountKey.mockResolvedValueOnce([{}]);
    await undoFn();

    expect(mockDeleteServiceAccountKey).toHaveBeenCalledWith({ name: keyName });
  });

  // ── Rollback: disable-service-account-key ─────────────────────

  it("rollback for disable-service-account-key enables the key", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const keyName = "projects/my-project/serviceAccounts/sa@example.com/keys/key123";
    const executeResult = {
      success: true,
      data: { keyName, disabled: true },
      rollbackData: { keyName },
    };

    const undoFn = await plugin.rollback(
      "disable-service-account-key",
      { keyName },
      executeResult,
    );

    mockEnableServiceAccountKey.mockResolvedValueOnce([{}]);
    await undoFn();

    expect(mockEnableServiceAccountKey).toHaveBeenCalledWith({ name: keyName });
  });

  // ── Rollback: enable-service-account-key ──────────────────────

  it("rollback for enable-service-account-key disables the key", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const keyName = "projects/my-project/serviceAccounts/sa@example.com/keys/key123";
    const executeResult = {
      success: true,
      data: { keyName, enabled: true },
      rollbackData: { keyName },
    };

    const undoFn = await plugin.rollback(
      "enable-service-account-key",
      { keyName },
      executeResult,
    );

    mockDisableServiceAccountKey.mockResolvedValueOnce([{}]);
    await undoFn();

    expect(mockDisableServiceAccountKey).toHaveBeenCalledWith({ name: keyName });
  });

  // ── Rollback: set-iam-policy ──────────────────────────────────

  it("rollback for set-iam-policy restores previous policy", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const resource = "projects/my-project/serviceAccounts/sa@example.com";
    const previousPolicy = {
      version: 1,
      bindings: [{ role: "roles/viewer", members: ["user:old@example.com"] }],
      etag: "etag-1",
    };

    const executeResult = {
      success: true,
      data: { resource, policy: {} },
      rollbackData: { resource, previousPolicy },
    };

    const undoFn = await plugin.rollback(
      "set-iam-policy",
      { resource, policy: {} },
      executeResult,
    );

    mockSetIamPolicy.mockResolvedValueOnce([previousPolicy]);
    await undoFn();

    expect(mockSetIamPolicy).toHaveBeenCalledWith({
      resource,
      policy: previousPolicy,
    });
  });

  it("rollback for set-iam-policy throws on missing rollbackData", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    await expect(
      plugin.rollback(
        "set-iam-policy",
        { resource: "x" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("missing rollbackData");
  });

  // ── Rollback: create-secret ───────────────────────────────────

  it("rollback for create-secret deletes the secret", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const secretName = "projects/my-project/secrets/my-secret";
    const executeResult = {
      success: true,
      data: { secretName },
      rollbackData: { secretName },
    };

    const undoFn = await plugin.rollback(
      "create-secret",
      { secretId: "my-secret", projectId: "my-project" },
      executeResult,
    );

    mockDeleteSecret.mockResolvedValueOnce([{}]);
    await undoFn();

    expect(mockDeleteSecret).toHaveBeenCalledWith({ name: secretName });
  });

  it("rollback for create-secret throws on missing rollbackData", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    await expect(
      plugin.rollback(
        "create-secret",
        { secretId: "x", projectId: "y" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("missing rollbackData");
  });

  // ── Rollback: deploy-service (new) ────────────────────────────

  it("rollback for deploy-service (new service) deletes it", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const fullName = "projects/my-project/locations/us-central1/services/my-svc";
    const executeResult = {
      success: true,
      data: { serviceName: fullName },
      rollbackData: {
        fullName,
        previousRevision: "",
        previousImage: "",
        isNewService: true,
      },
    };

    const undoFn = await plugin.rollback(
      "deploy-service",
      { serviceName: "my-svc", projectId: "my-project", region: "us-central1", image: "img" },
      executeResult,
    );

    mockDeleteService.mockResolvedValueOnce([{}]);
    await undoFn();

    expect(mockDeleteService).toHaveBeenCalledWith({ name: fullName });
  });

  // ── Rollback: deploy-service (update) ─────────────────────────

  it("rollback for deploy-service (update) reverts to previous image", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const fullName = "projects/my-project/locations/us-central1/services/my-svc";
    const executeResult = {
      success: true,
      data: { serviceName: fullName },
      rollbackData: {
        fullName,
        previousRevision: "my-svc-00001-rev",
        previousImage: "gcr.io/my-project/my-svc:v1",
        isNewService: false,
      },
    };

    const undoFn = await plugin.rollback(
      "deploy-service",
      { serviceName: "my-svc", projectId: "my-project", region: "us-central1", image: "img" },
      executeResult,
    );

    mockUpdateService.mockResolvedValueOnce([{}]);
    await undoFn();

    expect(mockUpdateService).toHaveBeenCalledWith({
      name: fullName,
      service: {
        template: {
          containers: [{ image: "gcr.io/my-project/my-svc:v1" }],
        },
      },
    });
  });

  it("rollback for deploy-service throws on missing rollbackData", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    await expect(
      plugin.rollback(
        "deploy-service",
        {},
        { success: true, data: {} },
      ),
    ).rejects.toThrow("missing rollbackData");
  });

  // ── Rollback: create-topic ────────────────────────────────────

  it("rollback for create-topic deletes the topic", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const fullName = "projects/my-project/topics/my-topic";
    const executeResult = {
      success: true,
      data: { topicName: "my-topic", fullName },
      rollbackData: { fullName },
    };

    const undoFn = await plugin.rollback(
      "create-topic",
      { topicName: "my-topic", projectId: "my-project" },
      executeResult,
    );

    mockDeleteTopic.mockResolvedValueOnce([{}]);
    await undoFn();

    expect(mockDeleteTopic).toHaveBeenCalledWith({ topic: fullName });
  });

  it("rollback for create-topic throws on missing rollbackData", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    await expect(
      plugin.rollback(
        "create-topic",
        { topicName: "x", projectId: "y" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("missing rollbackData");
  });

  // ── Rollback: non-reversible actions throw ────────────────────

  it("rollback for delete-service-account-key throws (not reversible)", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    await expect(
      plugin.rollback(
        "delete-service-account-key",
        { keyName: "some/key" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for get-secret-version throws (not reversible)", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    await expect(
      plugin.rollback(
        "get-secret-version",
        { secretName: "x" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for delete-secret throws (not reversible)", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    await expect(
      plugin.rollback(
        "delete-secret",
        { secretName: "x" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for get-service throws (not reversible)", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    await expect(
      plugin.rollback(
        "get-service",
        { serviceName: "x", projectId: "y", region: "z" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for publish-message throws (not reversible)", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    await expect(
      plugin.rollback(
        "publish-message",
        { topicName: "x", projectId: "y", message: "z" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  // ── Unknown action ────────────────────────────────────────────

  it("execute throws on unknown action", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("nonexistent-action", {}),
    ).rejects.toThrow("Unknown action: nonexistent-action");
  });

  it("rollback throws on unknown action", async () => {
    await plugin.initialize({});

    await expect(
      plugin.rollback("nonexistent-action", {}, { success: true, data: {} }),
    ).rejects.toThrow("Unknown action: nonexistent-action");
  });

  // ── Error handling ────────────────────────────────────────────

  it("handles PermissionDenied error gracefully", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const permError = new Error("Permission denied on resource");
    (permError as Error & { code: number }).code = 7;

    mockCreateServiceAccountKey.mockRejectedValueOnce(permError);

    const result = await plugin.execute("create-service-account-key", {
      serviceAccountEmail: "sa@example.com",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("PermissionDenied");
  });

  it("handles Unauthenticated (code 16) error gracefully", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const authError = new Error("Unauthenticated");
    (authError as Error & { code: number }).code = 16;

    mockDeleteSecret.mockRejectedValueOnce(authError);

    const result = await plugin.execute("delete-secret", {
      secretName: "projects/my-project/secrets/my-secret",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("PermissionDenied");
  });

  it("handles NotFound error gracefully", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const notFoundError = new Error("Resource not found");
    (notFoundError as Error & { code: number }).code = 5;

    mockDisableServiceAccountKey.mockRejectedValueOnce(notFoundError);

    const result = await plugin.execute("disable-service-account-key", {
      keyName: "projects/x/serviceAccounts/y/keys/z",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("NotFound");
  });

  it("handles AlreadyExists error gracefully", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const existsError = new Error("Already exists");
    (existsError as Error & { code: number }).code = 6;

    mockCreateTopic.mockRejectedValueOnce(existsError);

    const result = await plugin.execute("create-topic", {
      topicName: "dup-topic",
      projectId: "my-project",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("AlreadyExists");
  });

  // ── discover() ────────────────────────────────────────────────

  it("discover lists service accounts and their keys", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    mockListServiceAccounts.mockResolvedValueOnce([
      [
        {
          email: "sa1@my-project.iam.gserviceaccount.com",
          uniqueId: "sa-uid-1",
          displayName: "Service Account 1",
          disabled: false,
        },
        {
          email: "sa2@my-project.iam.gserviceaccount.com",
          uniqueId: "sa-uid-2",
          displayName: "Service Account 2",
          disabled: true,
        },
      ],
    ]);

    mockListServiceAccountKeys.mockResolvedValueOnce([
      [
        {
          name: "projects/my-project/serviceAccounts/sa1@my-project.iam.gserviceaccount.com/keys/key1",
          keyAlgorithm: "KEY_ALG_RSA_2048",
          keyOrigin: "GOOGLE_PROVIDED",
          keyType: "USER_MANAGED",
          validAfterTime: "2024-01-01T00:00:00Z",
          validBeforeTime: "2025-01-01T00:00:00Z",
          disabled: false,
        },
      ],
    ]);
    mockListServiceAccountKeys.mockResolvedValueOnce([[]]);

    // No secrets, services, or topics for this test
    mockListSecrets.mockResolvedValueOnce([[]]);
    mockListServices.mockResolvedValueOnce([[]]);
    mockListTopics.mockResolvedValueOnce([[]]);

    const discovery = await plugin.discover({});

    expect(discovery.provider).toBe("gcp");
    expect(discovery.scannedAt).toBeInstanceOf(Date);

    const serviceAccounts = discovery.resources.filter(
      (r) => r.type === "service-account",
    );
    expect(serviceAccounts).toHaveLength(2);
    expect(serviceAccounts[0].name).toBe("sa1@my-project.iam.gserviceaccount.com");
    expect(serviceAccounts[1].metadata.disabled).toBe("true");

    const keys = discovery.resources.filter(
      (r) => r.type === "service-account-key",
    );
    expect(keys).toHaveLength(1);
    expect(keys[0].metadata.keyAlgorithm).toBe("KEY_ALG_RSA_2048");

    const serialized = JSON.stringify(discovery);
    expect(serialized).not.toContain("privateKeyData");
  });

  it("discover lists secrets from Secret Manager", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    mockListServiceAccounts.mockResolvedValueOnce([[]]);
    mockListSecrets.mockResolvedValueOnce([
      [
        {
          name: "projects/my-project/secrets/api-key",
          createTime: "2024-06-01T00:00:00Z",
        },
        {
          name: "projects/my-project/secrets/db-password",
          createTime: "2024-07-01T00:00:00Z",
        },
      ],
    ]);
    mockListServices.mockResolvedValueOnce([[]]);
    mockListTopics.mockResolvedValueOnce([[]]);

    const discovery = await plugin.discover({});

    const secrets = discovery.resources.filter((r) => r.type === "secret");
    expect(secrets).toHaveLength(2);
    expect(secrets[0].id).toBe("api-key");
    expect(secrets[0].name).toBe("projects/my-project/secrets/api-key");
    expect(secrets[0].metadata.createTime).toBe("2024-06-01T00:00:00Z");
    expect(secrets[1].id).toBe("db-password");
  });

  it("discover lists Cloud Run services", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    mockListServiceAccounts.mockResolvedValueOnce([[]]);
    mockListSecrets.mockResolvedValueOnce([[]]);
    mockListServices.mockResolvedValueOnce([
      [
        {
          name: "projects/my-project/locations/us-central1/services/web-app",
          uid: "svc-uid-1",
          uri: "https://web-app-abc.run.app",
          latestReadyRevision: "web-app-00003-rev",
        },
      ],
    ]);
    mockListTopics.mockResolvedValueOnce([[]]);

    const discovery = await plugin.discover({});

    const services = discovery.resources.filter((r) => r.type === "cloud-run-service");
    expect(services).toHaveLength(1);
    expect(services[0].id).toBe("svc-uid-1");
    expect(services[0].metadata.uri).toBe("https://web-app-abc.run.app");
    expect(services[0].metadata.latestRevision).toBe("web-app-00003-rev");
  });

  it("discover lists Pub/Sub topics", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    mockListServiceAccounts.mockResolvedValueOnce([[]]);
    mockListSecrets.mockResolvedValueOnce([[]]);
    mockListServices.mockResolvedValueOnce([[]]);
    mockListTopics.mockResolvedValueOnce([
      [
        { name: "projects/my-project/topics/events" },
        { name: "projects/my-project/topics/notifications" },
      ],
    ]);

    const discovery = await plugin.discover({});

    const topics = discovery.resources.filter((r) => r.type === "pubsub-topic");
    expect(topics).toHaveLength(2);
    expect(topics[0].id).toBe("events");
    expect(topics[0].name).toBe("projects/my-project/topics/events");
    expect(topics[1].id).toBe("notifications");
  });

  it("discover continues on partial failures for non-IAM services", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    mockListServiceAccounts.mockResolvedValueOnce([[]]);
    mockListSecrets.mockRejectedValueOnce(new Error("API disabled"));
    mockListServices.mockRejectedValueOnce(new Error("API disabled"));
    mockListTopics.mockResolvedValueOnce([
      [{ name: "projects/my-project/topics/ok-topic" }],
    ]);

    const discovery = await plugin.discover({});

    // Should still have partial results
    const topics = discovery.resources.filter((r) => r.type === "pubsub-topic");
    expect(topics).toHaveLength(1);
    expect(topics[0].id).toBe("ok-topic");
  });

  it("discover throws on IAM PermissionDenied", async () => {
    await plugin.initialize({ credentials: { projectId: "my-project" } });

    const permError = new Error("Permission denied");
    (permError as Error & { code: number }).code = 7;
    mockListServiceAccounts.mockRejectedValueOnce(permError);

    await expect(
      plugin.discover({}),
    ).rejects.toThrow("Access denied while discovering GCP IAM resources");
  });

  // ── destroy() ─────────────────────────────────────────────────

  it("destroy() cleans up all clients", async () => {
    await plugin.initialize({});
    await plugin.destroy();

    expect(mockCloseIAM).toHaveBeenCalled();
    expect(mockCloseSecretManager).toHaveBeenCalled();
    expect(mockCloseCloudRun).toHaveBeenCalled();
    expect(mockClosePubSub).toHaveBeenCalled();

    // After destroy, execute should throw
    await expect(
      plugin.execute("create-service-account-key", {
        serviceAccountEmail: "test@example.com",
      }),
    ).rejects.toThrow("not initialized");
  });

  // ── Missing params ────────────────────────────────────────────

  it("throws on missing required param for SA key", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("create-service-account-key", {}),
    ).rejects.toThrow("Missing required parameter: serviceAccountEmail");
  });

  it("throws on missing required param for create-secret", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("create-secret", { projectId: "my-project" }),
    ).rejects.toThrow("Missing required parameter: secretId");
  });

  it("throws on missing required param for deploy-service", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("deploy-service", {
        serviceName: "svc",
        projectId: "proj",
        region: "us-central1",
      }),
    ).rejects.toThrow("Missing required parameter: image");
  });

  it("throws on missing required param for create-topic", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("create-topic", { projectId: "my-project" }),
    ).rejects.toThrow("Missing required parameter: topicName");
  });

  it("throws on missing required param for publish-message", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("publish-message", {
        topicName: "t",
        projectId: "p",
      }),
    ).rejects.toThrow("Missing required parameter: message");
  });
});
