import { describe, it, expect, vi, beforeEach } from "vitest";
import { KubernetesPlugin } from "./plugin.js";
import { SecretBox } from "@rot-balance/core";

// ── Mock @kubernetes/client-node ────────────────────────────────────

// All mock functions must be created INSIDE the vi.mock factory
// because vi.mock is hoisted to the top of the file.

const mockCreateNamespacedSecret = vi.fn();
const mockReadNamespacedSecret = vi.fn();
const mockReplaceNamespacedSecret = vi.fn();
const mockDeleteNamespacedSecret = vi.fn();
const mockListNamespace = vi.fn();
const mockListNamespacedSecret = vi.fn();
const mockPatchNamespacedDeployment = vi.fn();
const mockCreateNamespacedConfigMap = vi.fn();
const mockReadNamespacedConfigMap = vi.fn();
const mockReplaceNamespacedConfigMap = vi.fn();
const mockDeleteNamespacedConfigMap = vi.fn();
const mockReadNamespacedDeployment = vi.fn();
const mockReadNamespacedPodLog = vi.fn();
const mockDeleteNamespacedPod = vi.fn();
const mockCreateNamespace = vi.fn();
const mockDeleteNamespace = vi.fn();
const mockReadNamespacedPod = vi.fn();
const mockPatchNamespacedPod = vi.fn();
const mockReadNamespacedService = vi.fn();
const mockPatchNamespacedService = vi.fn();

const coreApi = {
  createNamespacedSecret: mockCreateNamespacedSecret,
  readNamespacedSecret: mockReadNamespacedSecret,
  replaceNamespacedSecret: mockReplaceNamespacedSecret,
  deleteNamespacedSecret: mockDeleteNamespacedSecret,
  listNamespace: mockListNamespace,
  listNamespacedSecret: mockListNamespacedSecret,
  createNamespacedConfigMap: mockCreateNamespacedConfigMap,
  readNamespacedConfigMap: mockReadNamespacedConfigMap,
  replaceNamespacedConfigMap: mockReplaceNamespacedConfigMap,
  deleteNamespacedConfigMap: mockDeleteNamespacedConfigMap,
  readNamespacedPodLog: mockReadNamespacedPodLog,
  deleteNamespacedPod: mockDeleteNamespacedPod,
  createNamespace: mockCreateNamespace,
  deleteNamespace: mockDeleteNamespace,
  readNamespacedPod: mockReadNamespacedPod,
  patchNamespacedPod: mockPatchNamespacedPod,
  readNamespacedService: mockReadNamespacedService,
  patchNamespacedService: mockPatchNamespacedService,
};

const appsApi = {
  patchNamespacedDeployment: mockPatchNamespacedDeployment,
  readNamespacedDeployment: mockReadNamespacedDeployment,
};

vi.mock("@kubernetes/client-node", () => {
  const CoreV1Api = class {};
  const AppsV1Api = class {};

  return {
    KubeConfig: vi.fn().mockImplementation(() => ({
      loadFromDefault: vi.fn(),
      loadFromString: vi.fn(),
      makeApiClient: vi.fn().mockImplementation((ApiClass: unknown) => {
        if (ApiClass === CoreV1Api) return coreApi;
        if (ApiClass === AppsV1Api) return appsApi;
        return {};
      }),
    })),
    CoreV1Api,
    AppsV1Api,
  };
});

// ── Tests ─────────────────────────────────────────────────────────

describe("KubernetesPlugin", () => {
  let plugin: KubernetesPlugin;

  beforeEach(() => {
    vi.clearAllMocks();
    plugin = new KubernetesPlugin();
  });

  // ── Metadata ────────────────────────────────────────────────────

  it("has correct name, version, and actions", () => {
    expect(plugin.name).toBe("kubernetes");
    expect(plugin.version).toBe("0.1.0");
    expect(Object.keys(plugin.actions)).toEqual([
      "create-secret",
      "update-secret",
      "delete-secret",
      "rollout-restart",
      "create-configmap",
      "update-configmap",
      "delete-configmap",
      "scale-deployment",
      "get-pod-logs",
      "create-namespace",
      "apply-label",
      "delete-pod",
    ]);
  });

  it("marks delete-secret as not reversible", () => {
    expect(plugin.actions["delete-secret"].reversible).toBe(false);
  });

  it("marks rollout-restart as not reversible", () => {
    expect(plugin.actions["rollout-restart"].reversible).toBe(false);
  });

  it("marks create-secret as reversible", () => {
    expect(plugin.actions["create-secret"].reversible).toBe(true);
  });

  it("marks update-secret as reversible", () => {
    expect(plugin.actions["update-secret"].reversible).toBe(true);
  });

  // ── initialize() ───────────────────────────────────────────────

  it("initialize() loads default kubeconfig", async () => {
    await plugin.initialize({});

    // Should not throw when executing
    mockCreateNamespacedSecret.mockResolvedValueOnce({
      metadata: { name: "my-secret", namespace: "default", uid: "uid-1" },
    });

    const result = await plugin.execute("create-secret", {
      namespace: "default",
      name: "my-secret",
      data: { key: "value" },
    });
    expect(result.success).toBe(true);
  });

  it("initialize() loads kubeconfig from string", async () => {
    await plugin.initialize({
      credentials: { kubeconfig: "apiVersion: v1\nkind: Config\nclusters: []" },
    });

    mockCreateNamespacedSecret.mockResolvedValueOnce({
      metadata: { name: "my-secret", namespace: "default", uid: "uid-1" },
    });

    const result = await plugin.execute("create-secret", {
      namespace: "default",
      name: "my-secret",
      data: { key: "value" },
    });
    expect(result.success).toBe(true);
  });

  it("throws if not initialized", async () => {
    await expect(
      plugin.execute("create-secret", {
        namespace: "default",
        name: "test",
        data: { key: "val" },
      }),
    ).rejects.toThrow("not initialized");
  });

  // ── create-secret ─────────────────────────────────────────────

  it("create-secret creates a k8s secret with base64-encoded data", async () => {
    await plugin.initialize({});

    mockCreateNamespacedSecret.mockResolvedValueOnce({
      metadata: { name: "db-creds", namespace: "production", uid: "uid-abc" },
    });

    const result = await plugin.execute("create-secret", {
      namespace: "production",
      name: "db-creds",
      data: { username: "admin", password: "s3cret" },
    });

    expect(result.success).toBe(true);
    expect(result.data.name).toBe("db-creds");
    expect(result.data.namespace).toBe("production");
    expect(result.data.uid).toBe("uid-abc");
    expect(result.rollbackData?.name).toBe("db-creds");
    expect(result.rollbackData?.namespace).toBe("production");

    // Verify base64 encoding was applied
    expect(mockCreateNamespacedSecret).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          data: {
            username: Buffer.from("admin").toString("base64"),
            password: Buffer.from("s3cret").toString("base64"),
          },
        }),
      }),
    );
  });

  // ── update-secret ─────────────────────────────────────────────

  it("update-secret stores previous data in SecretBox for rollback", async () => {
    await plugin.initialize({});

    mockReadNamespacedSecret.mockResolvedValueOnce({
      metadata: { name: "db-creds", namespace: "production", resourceVersion: "rv-1" },
      type: "Opaque",
      data: {
        username: Buffer.from("old-admin").toString("base64"),
        password: Buffer.from("old-pass").toString("base64"),
      },
    });
    mockReplaceNamespacedSecret.mockResolvedValueOnce({});

    const result = await plugin.execute("update-secret", {
      namespace: "production",
      name: "db-creds",
      data: { username: "new-admin", password: "new-pass" },
    });

    expect(result.success).toBe(true);
    expect(result.data.updated).toBe(true);
    // Previous data is wrapped in SecretBox
    expect(SecretBox.isSecretBox(result.rollbackData?.previousData)).toBe(true);
  });

  // ── delete-secret ─────────────────────────────────────────────

  it("delete-secret deletes the secret", async () => {
    await plugin.initialize({});
    mockDeleteNamespacedSecret.mockResolvedValueOnce({});

    const result = await plugin.execute("delete-secret", {
      namespace: "production",
      name: "old-creds",
    });

    expect(result.success).toBe(true);
    expect(result.data.deleted).toBe(true);
    expect(mockDeleteNamespacedSecret).toHaveBeenCalledWith({
      name: "old-creds",
      namespace: "production",
    });
  });

  // ── rollout-restart ───────────────────────────────────────────

  it("rollout-restart patches the deployment", async () => {
    await plugin.initialize({});
    mockPatchNamespacedDeployment.mockResolvedValueOnce({});

    const result = await plugin.execute("rollout-restart", {
      namespace: "production",
      deploymentName: "my-app",
    });

    expect(result.success).toBe(true);
    expect(result.data.restarted).toBe(true);
    expect(result.data.deploymentName).toBe("my-app");
    expect(mockPatchNamespacedDeployment).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "my-app",
        namespace: "production",
        body: expect.objectContaining({
          spec: expect.objectContaining({
            template: expect.objectContaining({
              metadata: expect.objectContaining({
                annotations: expect.objectContaining({
                  "kubectl.kubernetes.io/restartedAt": expect.any(String),
                }),
              }),
            }),
          }),
        }),
      }),
    );
  });

  // ── create-configmap ───────────────────────────────────────────

  it("create-configmap creates a k8s configmap", async () => {
    await plugin.initialize({});

    mockCreateNamespacedConfigMap.mockResolvedValueOnce({
      metadata: { name: "app-config", namespace: "default", uid: "uid-cm-1" },
    });

    const result = await plugin.execute("create-configmap", {
      namespace: "default",
      name: "app-config",
      data: { LOG_LEVEL: "debug", PORT: "8080" },
    });

    expect(result.success).toBe(true);
    expect(result.data.name).toBe("app-config");
    expect(result.data.namespace).toBe("default");
    expect(result.data.uid).toBe("uid-cm-1");
    expect(result.rollbackData?.name).toBe("app-config");
    expect(result.rollbackData?.namespace).toBe("default");

    expect(mockCreateNamespacedConfigMap).toHaveBeenCalledWith(
      expect.objectContaining({
        namespace: "default",
        body: expect.objectContaining({
          kind: "ConfigMap",
          data: { LOG_LEVEL: "debug", PORT: "8080" },
        }),
      }),
    );
  });

  it("create-configmap throws on missing data", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("create-configmap", {
        namespace: "default",
        name: "test",
      }),
    ).rejects.toThrow("Missing required parameter: data");
  });

  // ── update-configmap ─────────────────────────────────────────

  it("update-configmap stores previous data for rollback", async () => {
    await plugin.initialize({});

    mockReadNamespacedConfigMap.mockResolvedValueOnce({
      metadata: { name: "app-config", namespace: "default", resourceVersion: "rv-1" },
      data: { LOG_LEVEL: "info", PORT: "3000" },
    });
    mockReplaceNamespacedConfigMap.mockResolvedValueOnce({});

    const result = await plugin.execute("update-configmap", {
      namespace: "default",
      name: "app-config",
      data: { LOG_LEVEL: "debug", PORT: "8080" },
    });

    expect(result.success).toBe(true);
    expect(result.data.updated).toBe(true);
    expect(result.rollbackData?.previousData).toBe(
      JSON.stringify({ LOG_LEVEL: "info", PORT: "3000" }),
    );
  });

  // ── delete-configmap ─────────────────────────────────────────

  it("delete-configmap deletes the configmap", async () => {
    await plugin.initialize({});
    mockDeleteNamespacedConfigMap.mockResolvedValueOnce({});

    const result = await plugin.execute("delete-configmap", {
      namespace: "default",
      name: "old-config",
    });

    expect(result.success).toBe(true);
    expect(result.data.deleted).toBe(true);
    expect(mockDeleteNamespacedConfigMap).toHaveBeenCalledWith({
      name: "old-config",
      namespace: "default",
    });
  });

  // ── scale-deployment ─────────────────────────────────────────

  it("scale-deployment scales replicas and records previous count", async () => {
    await plugin.initialize({});

    mockReadNamespacedDeployment.mockResolvedValueOnce({
      spec: { replicas: 3 },
    });
    mockPatchNamespacedDeployment.mockResolvedValueOnce({});

    const result = await plugin.execute("scale-deployment", {
      namespace: "production",
      name: "web-app",
      replicas: 5,
    });

    expect(result.success).toBe(true);
    expect(result.data.replicas).toBe(5);
    expect(result.data.previousReplicas).toBe(3);
    expect(result.rollbackData?.previousReplicas).toBe(3);

    expect(mockPatchNamespacedDeployment).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "web-app",
        namespace: "production",
        body: { spec: { replicas: 5 } },
      }),
    );
  });

  it("scale-deployment throws on missing replicas", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("scale-deployment", {
        namespace: "default",
        name: "web-app",
      }),
    ).rejects.toThrow("Missing required parameter: replicas");
  });

  // ── get-pod-logs ─────────────────────────────────────────────

  it("get-pod-logs retrieves logs from a pod", async () => {
    await plugin.initialize({});

    mockReadNamespacedPodLog.mockResolvedValueOnce(
      "2024-01-01 INFO Starting app\n2024-01-01 INFO Listening on :8080",
    );

    const result = await plugin.execute("get-pod-logs", {
      namespace: "default",
      name: "web-app-abc123",
    });

    expect(result.success).toBe(true);
    expect(result.data.logs).toContain("Starting app");
    expect(mockReadNamespacedPodLog).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "web-app-abc123",
        namespace: "default",
      }),
    );
  });

  it("get-pod-logs passes optional container and tailLines", async () => {
    await plugin.initialize({});

    mockReadNamespacedPodLog.mockResolvedValueOnce("log line");

    await plugin.execute("get-pod-logs", {
      namespace: "default",
      name: "web-app-abc123",
      container: "sidecar",
      tailLines: 100,
    });

    expect(mockReadNamespacedPodLog).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "web-app-abc123",
        namespace: "default",
        container: "sidecar",
        tailLines: 100,
      }),
    );
  });

  // ── create-namespace ─────────────────────────────────────────

  it("create-namespace creates a namespace", async () => {
    await plugin.initialize({});

    mockCreateNamespace.mockResolvedValueOnce({
      metadata: { name: "staging", uid: "ns-uid-new" },
    });

    const result = await plugin.execute("create-namespace", {
      name: "staging",
    });

    expect(result.success).toBe(true);
    expect(result.data.name).toBe("staging");
    expect(result.data.uid).toBe("ns-uid-new");
    expect(result.rollbackData?.name).toBe("staging");
  });

  it("create-namespace passes optional labels", async () => {
    await plugin.initialize({});

    mockCreateNamespace.mockResolvedValueOnce({
      metadata: { name: "staging", uid: "ns-uid-new" },
    });

    await plugin.execute("create-namespace", {
      name: "staging",
      labels: { env: "staging", team: "platform" },
    });

    expect(mockCreateNamespace).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          metadata: expect.objectContaining({
            name: "staging",
            labels: { env: "staging", team: "platform" },
          }),
        }),
      }),
    );
  });

  // ── apply-label ──────────────────────────────────────────────

  it("apply-label labels a pod", async () => {
    await plugin.initialize({});

    mockReadNamespacedPod.mockResolvedValueOnce({
      metadata: { labels: { app: "web" } },
    });
    mockPatchNamespacedPod.mockResolvedValueOnce({});

    const result = await plugin.execute("apply-label", {
      namespace: "default",
      resourceType: "pod",
      name: "web-abc123",
      labels: { version: "v2", app: "web-new" },
    });

    expect(result.success).toBe(true);
    expect(result.data.applied).toBe(true);
    expect(result.data.resourceType).toBe("pod");
    // Previous labels: app existed as "web", version was null (new)
    expect(result.rollbackData?.previousLabels).toEqual({
      version: null,
      app: "web",
    });
  });

  it("apply-label labels a deployment", async () => {
    await plugin.initialize({});

    mockReadNamespacedDeployment.mockResolvedValueOnce({
      metadata: { labels: {} },
    });
    mockPatchNamespacedDeployment.mockResolvedValueOnce({});

    const result = await plugin.execute("apply-label", {
      namespace: "default",
      resourceType: "deployment",
      name: "my-deploy",
      labels: { team: "platform" },
    });

    expect(result.success).toBe(true);
    expect(result.data.applied).toBe(true);
  });

  it("apply-label labels a service", async () => {
    await plugin.initialize({});

    mockReadNamespacedService.mockResolvedValueOnce({
      metadata: { labels: { tier: "frontend" } },
    });
    mockPatchNamespacedService.mockResolvedValueOnce({});

    const result = await plugin.execute("apply-label", {
      namespace: "default",
      resourceType: "service",
      name: "web-svc",
      labels: { tier: "backend" },
    });

    expect(result.success).toBe(true);
    expect(result.data.applied).toBe(true);
    expect(result.rollbackData?.previousLabels).toEqual({ tier: "frontend" });
  });

  it("apply-label rejects invalid resourceType", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("apply-label", {
        namespace: "default",
        resourceType: "statefulset",
        name: "test",
        labels: { app: "test" },
      }),
    ).rejects.toThrow("Invalid resourceType: statefulset");
  });

  it("apply-label throws on missing labels", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("apply-label", {
        namespace: "default",
        resourceType: "pod",
        name: "test",
      }),
    ).rejects.toThrow("Missing required parameter: labels");
  });

  // ── delete-pod ───────────────────────────────────────────────

  it("delete-pod deletes the pod", async () => {
    await plugin.initialize({});
    mockDeleteNamespacedPod.mockResolvedValueOnce({});

    const result = await plugin.execute("delete-pod", {
      namespace: "default",
      name: "web-app-abc123",
    });

    expect(result.success).toBe(true);
    expect(result.data.deleted).toBe(true);
    expect(mockDeleteNamespacedPod).toHaveBeenCalledWith({
      name: "web-app-abc123",
      namespace: "default",
    });
  });

  // ── Metadata: reversibility of new actions ───────────────────

  it("marks create-configmap as reversible", () => {
    expect(plugin.actions["create-configmap"].reversible).toBe(true);
  });

  it("marks update-configmap as reversible", () => {
    expect(plugin.actions["update-configmap"].reversible).toBe(true);
  });

  it("marks delete-configmap as not reversible", () => {
    expect(plugin.actions["delete-configmap"].reversible).toBe(false);
  });

  it("marks scale-deployment as reversible", () => {
    expect(plugin.actions["scale-deployment"].reversible).toBe(true);
  });

  it("marks get-pod-logs as not reversible", () => {
    expect(plugin.actions["get-pod-logs"].reversible).toBe(false);
  });

  it("marks create-namespace as reversible", () => {
    expect(plugin.actions["create-namespace"].reversible).toBe(true);
  });

  it("marks apply-label as reversible", () => {
    expect(plugin.actions["apply-label"].reversible).toBe(true);
  });

  it("marks delete-pod as not reversible", () => {
    expect(plugin.actions["delete-pod"].reversible).toBe(false);
  });

  // ── Rollback: create-secret ───────────────────────────────────

  it("rollback for create-secret deletes the secret", async () => {
    await plugin.initialize({});

    const executeResult = {
      success: true,
      data: { name: "db-creds", namespace: "production" },
      rollbackData: { name: "db-creds", namespace: "production" },
    };

    const undoFn = await plugin.rollback(
      "create-secret",
      { namespace: "production", name: "db-creds", data: {} },
      executeResult,
    );

    mockDeleteNamespacedSecret.mockResolvedValueOnce({});
    await undoFn();

    expect(mockDeleteNamespacedSecret).toHaveBeenCalledWith({
      name: "db-creds",
      namespace: "production",
    });
  });

  // ── Rollback: update-secret ───────────────────────────────────

  it("rollback for update-secret restores previous data", async () => {
    await plugin.initialize({});

    const previousData = new SecretBox(
      JSON.stringify({ username: "b2xkLWFkbWlu", password: "b2xkLXBhc3M=" }),
    );

    const executeResult = {
      success: true,
      data: { name: "db-creds", namespace: "production", updated: true },
      rollbackData: {
        name: "db-creds",
        namespace: "production",
        previousData: previousData as unknown as string,
        previousType: "Opaque",
      },
    };

    const undoFn = await plugin.rollback(
      "update-secret",
      { namespace: "production", name: "db-creds", data: {} },
      executeResult,
    );

    mockReadNamespacedSecret.mockResolvedValueOnce({
      metadata: { resourceVersion: "rv-2" },
    });
    mockReplaceNamespacedSecret.mockResolvedValueOnce({});
    await undoFn();

    expect(mockReplaceNamespacedSecret).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "db-creds",
        namespace: "production",
        body: expect.objectContaining({
          type: "Opaque",
        }),
      }),
    );
  });

  // ── Rollback: non-reversible actions throw ────────────────────

  it("rollback for delete-secret throws (not reversible)", async () => {
    await plugin.initialize({});

    await expect(
      plugin.rollback(
        "delete-secret",
        { namespace: "default", name: "test" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for rollout-restart throws (not reversible)", async () => {
    await plugin.initialize({});

    await expect(
      plugin.rollback(
        "rollout-restart",
        { namespace: "default", deploymentName: "app" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  // ── Rollback: create-configmap ─────────────────────────────────

  it("rollback for create-configmap deletes the configmap", async () => {
    await plugin.initialize({});

    const executeResult = {
      success: true,
      data: { name: "app-config", namespace: "default" },
      rollbackData: { name: "app-config", namespace: "default" },
    };

    const undoFn = await plugin.rollback(
      "create-configmap",
      { namespace: "default", name: "app-config", data: {} },
      executeResult,
    );

    mockDeleteNamespacedConfigMap.mockResolvedValueOnce({});
    await undoFn();

    expect(mockDeleteNamespacedConfigMap).toHaveBeenCalledWith({
      name: "app-config",
      namespace: "default",
    });
  });

  // ── Rollback: update-configmap ─────────────────────────────────

  it("rollback for update-configmap restores previous data", async () => {
    await plugin.initialize({});

    const executeResult = {
      success: true,
      data: { name: "app-config", namespace: "default", updated: true },
      rollbackData: {
        name: "app-config",
        namespace: "default",
        previousData: JSON.stringify({ LOG_LEVEL: "info", PORT: "3000" }),
      },
    };

    const undoFn = await plugin.rollback(
      "update-configmap",
      { namespace: "default", name: "app-config", data: {} },
      executeResult,
    );

    mockReadNamespacedConfigMap.mockResolvedValueOnce({
      metadata: { resourceVersion: "rv-2" },
    });
    mockReplaceNamespacedConfigMap.mockResolvedValueOnce({});
    await undoFn();

    expect(mockReplaceNamespacedConfigMap).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "app-config",
        namespace: "default",
        body: expect.objectContaining({
          data: { LOG_LEVEL: "info", PORT: "3000" },
        }),
      }),
    );
  });

  // ── Rollback: scale-deployment ─────────────────────────────────

  it("rollback for scale-deployment restores previous replica count", async () => {
    await plugin.initialize({});

    const executeResult = {
      success: true,
      data: { name: "web-app", namespace: "production", replicas: 5, previousReplicas: 3 },
      rollbackData: {
        name: "web-app",
        namespace: "production",
        previousReplicas: 3,
      },
    };

    const undoFn = await plugin.rollback(
      "scale-deployment",
      { namespace: "production", name: "web-app", replicas: 5 },
      executeResult,
    );

    mockPatchNamespacedDeployment.mockResolvedValueOnce({});
    await undoFn();

    expect(mockPatchNamespacedDeployment).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "web-app",
        namespace: "production",
        body: { spec: { replicas: 3 } },
      }),
    );
  });

  // ── Rollback: create-namespace ─────────────────────────────────

  it("rollback for create-namespace deletes the namespace", async () => {
    await plugin.initialize({});

    const executeResult = {
      success: true,
      data: { name: "staging", uid: "ns-uid" },
      rollbackData: { name: "staging" },
    };

    const undoFn = await plugin.rollback(
      "create-namespace",
      { name: "staging" },
      executeResult,
    );

    mockDeleteNamespace.mockResolvedValueOnce({});
    await undoFn();

    expect(mockDeleteNamespace).toHaveBeenCalledWith({ name: "staging" });
  });

  // ── Rollback: apply-label ──────────────────────────────────────

  it("rollback for apply-label restores previous label values on a pod", async () => {
    await plugin.initialize({});

    const executeResult = {
      success: true,
      data: { name: "web-abc123", namespace: "default", resourceType: "pod", applied: true },
      rollbackData: {
        name: "web-abc123",
        namespace: "default",
        resourceType: "pod",
        previousLabels: { version: null, app: "web" },
      },
    };

    const undoFn = await plugin.rollback(
      "apply-label",
      { namespace: "default", resourceType: "pod", name: "web-abc123", labels: { version: "v2", app: "web-new" } },
      executeResult,
    );

    mockPatchNamespacedPod.mockResolvedValueOnce({});
    await undoFn();

    expect(mockPatchNamespacedPod).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "web-abc123",
        namespace: "default",
        body: { metadata: { labels: { version: null, app: "web" } } },
      }),
    );
  });

  // ── Rollback: non-reversible new actions throw ────────────────

  it("rollback for delete-configmap throws (not reversible)", async () => {
    await plugin.initialize({});

    await expect(
      plugin.rollback(
        "delete-configmap",
        { namespace: "default", name: "test" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for get-pod-logs throws (read-only)", async () => {
    await plugin.initialize({});

    await expect(
      plugin.rollback(
        "get-pod-logs",
        { namespace: "default", name: "pod-1" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("read-only");
  });

  it("rollback for delete-pod throws (not reversible)", async () => {
    await plugin.initialize({});

    await expect(
      plugin.rollback(
        "delete-pod",
        { namespace: "default", name: "pod-1" },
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

  it("handles 401 error gracefully", async () => {
    await plugin.initialize({});

    const authError = new Error("Unauthorized");
    (authError as Error & { statusCode: number }).statusCode = 401;

    mockCreateNamespacedSecret.mockRejectedValueOnce(authError);

    const result = await plugin.execute("create-secret", {
      namespace: "default",
      name: "test",
      data: { key: "val" },
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Unauthorized");
  });

  it("handles 403 error gracefully", async () => {
    await plugin.initialize({});

    const forbiddenError = new Error("Forbidden");
    (forbiddenError as Error & { statusCode: number }).statusCode = 403;

    mockDeleteNamespacedSecret.mockRejectedValueOnce(forbiddenError);

    const result = await plugin.execute("delete-secret", {
      namespace: "default",
      name: "test",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Forbidden");
  });

  it("handles 404 error gracefully", async () => {
    await plugin.initialize({});

    const notFoundError = new Error("Not Found");
    (notFoundError as Error & { statusCode: number }).statusCode = 404;

    mockReadNamespacedSecret.mockRejectedValueOnce(notFoundError);

    const result = await plugin.execute("update-secret", {
      namespace: "default",
      name: "nonexistent",
      data: { key: "val" },
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("NotFound");
  });

  it("handles 409 Conflict error gracefully", async () => {
    await plugin.initialize({});

    const conflictError = new Error("Conflict");
    (conflictError as Error & { statusCode: number }).statusCode = 409;

    mockCreateNamespacedSecret.mockRejectedValueOnce(conflictError);

    const result = await plugin.execute("create-secret", {
      namespace: "default",
      name: "existing",
      data: { key: "val" },
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("Conflict");
  });

  // ── discover() ────────────────────────────────────────────────

  it("discover lists namespaces and secrets (names only)", async () => {
    await plugin.initialize({});

    mockListNamespace.mockResolvedValueOnce({
      items: [
        {
          metadata: { name: "default", uid: "ns-uid-1", creationTimestamp: new Date("2024-01-01") },
          status: { phase: "Active" },
        },
        {
          metadata: { name: "production", uid: "ns-uid-2", creationTimestamp: new Date("2024-02-01") },
          status: { phase: "Active" },
        },
      ],
    });

    // Secrets in default namespace
    mockListNamespacedSecret.mockResolvedValueOnce({
      items: [
        {
          metadata: { name: "default-token", uid: "sec-uid-1", creationTimestamp: new Date("2024-01-01") },
          type: "kubernetes.io/service-account-token",
          data: { token: "dG9rZW4=", "ca.crt": "Y2VydA==" },
        },
      ],
    });

    // Secrets in production namespace
    mockListNamespacedSecret.mockResolvedValueOnce({
      items: [
        {
          metadata: { name: "db-creds", uid: "sec-uid-2", creationTimestamp: new Date("2024-03-01") },
          type: "Opaque",
          data: { username: "YWRtaW4=", password: "cGFzcw==" },
        },
      ],
    });

    const discovery = await plugin.discover({});

    expect(discovery.provider).toBe("kubernetes");
    expect(discovery.scannedAt).toBeInstanceOf(Date);
    expect(discovery.resources).toHaveLength(4); // 2 namespaces + 2 secrets

    const namespaces = discovery.resources.filter(
      (r) => r.type === "namespace",
    );
    expect(namespaces).toHaveLength(2);
    expect(namespaces[0].name).toBe("default");

    const secrets = discovery.resources.filter((r) => r.type === "secret");
    expect(secrets).toHaveLength(2);
    // Secrets show only key names, never data values
    expect(secrets[0].metadata.keys).toBe("token,ca.crt");
    expect(secrets[1].metadata.keys).toBe("username,password");

    // Ensure no actual secret data in the discovery result
    const serialized = JSON.stringify(discovery);
    expect(serialized).not.toContain("dG9rZW4=");
    expect(serialized).not.toContain("YWRtaW4=");
    expect(serialized).not.toContain("cGFzcw==");
  });

  // ── destroy() ─────────────────────────────────────────────────

  it("destroy() cleans up clients", async () => {
    await plugin.initialize({});
    await plugin.destroy();

    await expect(
      plugin.execute("create-secret", {
        namespace: "default",
        name: "test",
        data: { key: "val" },
      }),
    ).rejects.toThrow("not initialized");
  });

  // ── Missing params ────────────────────────────────────────────

  it("throws on missing required param", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("create-secret", { namespace: "default" }),
    ).rejects.toThrow("Missing required parameter: name");
  });

  it("throws on missing data param", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("create-secret", {
        namespace: "default",
        name: "test",
      }),
    ).rejects.toThrow("Missing required parameter: data");
  });
});
