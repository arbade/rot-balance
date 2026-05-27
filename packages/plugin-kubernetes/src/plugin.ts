import * as k8s from "@kubernetes/client-node";
import { SecretBox } from "@rot-balance/core";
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

const ACTION_CREATE_SECRET: ActionDefinition = {
  name: "create-secret",
  description: "Create a Kubernetes Secret",
  inputSchema: {
    type: "object",
    properties: {
      namespace: { type: "string", description: "Namespace" },
      name: { type: "string", description: "Secret name" },
      data: {
        type: "object",
        description: "Key-value pairs of secret data (will be base64-encoded)",
      },
      type: { type: "string", description: "Secret type (default: Opaque)" },
    },
    required: ["namespace", "name", "data"],
  },
  outputSchema: {
    type: "object",
    properties: {
      name: { type: "string" },
      namespace: { type: "string" },
      uid: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_UPDATE_SECRET: ActionDefinition = {
  name: "update-secret",
  description: "Update an existing Kubernetes Secret",
  inputSchema: {
    type: "object",
    properties: {
      namespace: { type: "string", description: "Namespace" },
      name: { type: "string", description: "Secret name" },
      data: {
        type: "object",
        description: "Key-value pairs of secret data (will be base64-encoded)",
      },
    },
    required: ["namespace", "name", "data"],
  },
  outputSchema: {
    type: "object",
    properties: {
      name: { type: "string" },
      namespace: { type: "string" },
      updated: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_DELETE_SECRET: ActionDefinition = {
  name: "delete-secret",
  description: "Permanently delete a Kubernetes Secret",
  inputSchema: {
    type: "object",
    properties: {
      namespace: { type: "string", description: "Namespace" },
      name: { type: "string", description: "Secret name" },
    },
    required: ["namespace", "name"],
  },
  outputSchema: {
    type: "object",
    properties: {
      name: { type: "string" },
      namespace: { type: "string" },
      deleted: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

const ACTION_ROLLOUT_RESTART: ActionDefinition = {
  name: "rollout-restart",
  description: "Trigger a rolling restart of a Deployment",
  inputSchema: {
    type: "object",
    properties: {
      namespace: { type: "string", description: "Namespace" },
      deploymentName: { type: "string", description: "Deployment name" },
    },
    required: ["namespace", "deploymentName"],
  },
  outputSchema: {
    type: "object",
    properties: {
      deploymentName: { type: "string" },
      namespace: { type: "string" },
      restarted: { type: "boolean" },
    },
  },
  idempotent: false,
  reversible: false,
  dryRunSupported: false,
};

const ACTION_CREATE_CONFIGMAP: ActionDefinition = {
  name: "create-configmap",
  description: "Create a Kubernetes ConfigMap",
  inputSchema: {
    type: "object",
    properties: {
      namespace: { type: "string", description: "Namespace" },
      name: { type: "string", description: "ConfigMap name" },
      data: {
        type: "object",
        description: "Key-value pairs of config data",
      },
    },
    required: ["namespace", "name", "data"],
  },
  outputSchema: {
    type: "object",
    properties: {
      name: { type: "string" },
      namespace: { type: "string" },
      uid: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_UPDATE_CONFIGMAP: ActionDefinition = {
  name: "update-configmap",
  description: "Update an existing Kubernetes ConfigMap's data",
  inputSchema: {
    type: "object",
    properties: {
      namespace: { type: "string", description: "Namespace" },
      name: { type: "string", description: "ConfigMap name" },
      data: {
        type: "object",
        description: "Key-value pairs of config data",
      },
    },
    required: ["namespace", "name", "data"],
  },
  outputSchema: {
    type: "object",
    properties: {
      name: { type: "string" },
      namespace: { type: "string" },
      updated: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_DELETE_CONFIGMAP: ActionDefinition = {
  name: "delete-configmap",
  description: "Permanently delete a Kubernetes ConfigMap",
  inputSchema: {
    type: "object",
    properties: {
      namespace: { type: "string", description: "Namespace" },
      name: { type: "string", description: "ConfigMap name" },
    },
    required: ["namespace", "name"],
  },
  outputSchema: {
    type: "object",
    properties: {
      name: { type: "string" },
      namespace: { type: "string" },
      deleted: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

const ACTION_SCALE_DEPLOYMENT: ActionDefinition = {
  name: "scale-deployment",
  description: "Scale a deployment's replicas",
  inputSchema: {
    type: "object",
    properties: {
      namespace: { type: "string", description: "Namespace" },
      name: { type: "string", description: "Deployment name" },
      replicas: { type: "number", description: "Desired replica count" },
    },
    required: ["namespace", "name", "replicas"],
  },
  outputSchema: {
    type: "object",
    properties: {
      name: { type: "string" },
      namespace: { type: "string" },
      replicas: { type: "number" },
      previousReplicas: { type: "number" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_GET_POD_LOGS: ActionDefinition = {
  name: "get-pod-logs",
  description: "Get logs from a pod",
  inputSchema: {
    type: "object",
    properties: {
      namespace: { type: "string", description: "Namespace" },
      name: { type: "string", description: "Pod name" },
      container: { type: "string", description: "Container name (optional)" },
      tailLines: { type: "number", description: "Number of lines from the end (optional)" },
    },
    required: ["namespace", "name"],
  },
  outputSchema: {
    type: "object",
    properties: {
      name: { type: "string" },
      namespace: { type: "string" },
      logs: { type: "string" },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

const ACTION_CREATE_NAMESPACE: ActionDefinition = {
  name: "create-namespace",
  description: "Create a Kubernetes namespace",
  inputSchema: {
    type: "object",
    properties: {
      name: { type: "string", description: "Namespace name" },
      labels: {
        type: "object",
        description: "Optional labels for the namespace",
      },
    },
    required: ["name"],
  },
  outputSchema: {
    type: "object",
    properties: {
      name: { type: "string" },
      uid: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_APPLY_LABEL: ActionDefinition = {
  name: "apply-label",
  description: "Add or update labels on a Kubernetes resource",
  inputSchema: {
    type: "object",
    properties: {
      namespace: { type: "string", description: "Namespace" },
      resourceType: {
        type: "string",
        enum: ["pod", "deployment", "service"],
        description: "Type of resource to label",
      },
      name: { type: "string", description: "Resource name" },
      labels: {
        type: "object",
        description: "Key-value pairs of labels to apply",
      },
    },
    required: ["namespace", "resourceType", "name", "labels"],
  },
  outputSchema: {
    type: "object",
    properties: {
      name: { type: "string" },
      namespace: { type: "string" },
      resourceType: { type: "string" },
      applied: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_DELETE_POD: ActionDefinition = {
  name: "delete-pod",
  description: "Delete a pod (useful for restart; pod will be recreated by controller)",
  inputSchema: {
    type: "object",
    properties: {
      namespace: { type: "string", description: "Namespace" },
      name: { type: "string", description: "Pod name" },
    },
    required: ["namespace", "name"],
  },
  outputSchema: {
    type: "object",
    properties: {
      name: { type: "string" },
      namespace: { type: "string" },
      deleted: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

// ── Plugin ─────────────────────────────────────────────────────────

export class KubernetesPlugin implements Plugin {
  readonly name = "kubernetes";
  readonly version = "0.1.0";
  readonly description =
    "Kubernetes plugin — manage secrets, configmaps, deployments, pods, and namespaces with transactional rollback";

  readonly actions: Record<string, ActionDefinition> = {
    "create-secret": ACTION_CREATE_SECRET,
    "update-secret": ACTION_UPDATE_SECRET,
    "delete-secret": ACTION_DELETE_SECRET,
    "rollout-restart": ACTION_ROLLOUT_RESTART,
    "create-configmap": ACTION_CREATE_CONFIGMAP,
    "update-configmap": ACTION_UPDATE_CONFIGMAP,
    "delete-configmap": ACTION_DELETE_CONFIGMAP,
    "scale-deployment": ACTION_SCALE_DEPLOYMENT,
    "get-pod-logs": ACTION_GET_POD_LOGS,
    "create-namespace": ACTION_CREATE_NAMESPACE,
    "apply-label": ACTION_APPLY_LABEL,
    "delete-pod": ACTION_DELETE_POD,
  };

  private kubeConfig: k8s.KubeConfig | null = null;
  private coreApi: k8s.CoreV1Api | null = null;
  private appsApi: k8s.AppsV1Api | null = null;

  // ── Lifecycle ──────────────────────────────────────────────────────

  async initialize(config: PluginConfig): Promise<void> {
    this.kubeConfig = new k8s.KubeConfig();

    if (config.credentials?.kubeconfig) {
      this.kubeConfig.loadFromString(config.credentials.kubeconfig);
    } else {
      this.kubeConfig.loadFromDefault();
    }

    this.coreApi = this.kubeConfig.makeApiClient(k8s.CoreV1Api);
    this.appsApi = this.kubeConfig.makeApiClient(k8s.AppsV1Api);
  }

  async destroy(): Promise<void> {
    this.kubeConfig = null;
    this.coreApi = null;
    this.appsApi = null;
  }

  // ── Execute ────────────────────────────────────────────────────────

  async execute(
    action: string,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    this.ensureInitialized();

    switch (action) {
      case "create-secret":
        return this.createSecret(params);
      case "update-secret":
        return this.updateSecret(params);
      case "delete-secret":
        return this.deleteSecret(params);
      case "rollout-restart":
        return this.rolloutRestart(params);
      case "create-configmap":
        return this.createConfigMap(params);
      case "update-configmap":
        return this.updateConfigMap(params);
      case "delete-configmap":
        return this.deleteConfigMap(params);
      case "scale-deployment":
        return this.scaleDeployment(params);
      case "get-pod-logs":
        return this.getPodLogs(params);
      case "create-namespace":
        return this.createNamespace(params);
      case "apply-label":
        return this.applyLabel(params);
      case "delete-pod":
        return this.deletePod(params);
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
      case "create-secret":
        return this.rollbackCreateSecret(result);
      case "update-secret":
        return this.rollbackUpdateSecret(result);
      case "delete-secret":
        throw new Error(
          "Action 'delete-secret' is not reversible — cannot rollback a permanent deletion",
        );
      case "rollout-restart":
        throw new Error(
          "Action 'rollout-restart' is not reversible — cannot undo a rolling restart",
        );
      case "create-configmap":
        return this.rollbackCreateConfigMap(result);
      case "update-configmap":
        return this.rollbackUpdateConfigMap(result);
      case "delete-configmap":
        throw new Error(
          "Action 'delete-configmap' is not reversible — cannot rollback a permanent deletion",
        );
      case "scale-deployment":
        return this.rollbackScaleDeployment(result);
      case "get-pod-logs":
        throw new Error(
          "Action 'get-pod-logs' is read-only — nothing to rollback",
        );
      case "create-namespace":
        return this.rollbackCreateNamespace(result);
      case "apply-label":
        return this.rollbackApplyLabel(result);
      case "delete-pod":
        throw new Error(
          "Action 'delete-pod' is not reversible — pod will be recreated by controller",
        );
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
      // List namespaces
      const namespacesResponse = await this.coreApi!.listNamespace();
      const namespaces = namespacesResponse.items ?? [];

      for (const ns of namespaces) {
        const nsName = ns.metadata?.name ?? "unknown";

        resources.push({
          id: ns.metadata?.uid ?? nsName,
          type: "namespace",
          name: nsName,
          metadata: {
            status: ns.status?.phase ?? "",
            creationTimestamp: ns.metadata?.creationTimestamp?.toISOString() ?? "",
          },
        });

        // List secrets in this namespace — names only, never secret data
        try {
          const secretsResponse = await this.coreApi!.listNamespacedSecret({
            namespace: nsName,
          });
          const secrets = secretsResponse.items ?? [];

          for (const secret of secrets) {
            const secretName = secret.metadata?.name ?? "unknown";
            resources.push({
              id: secret.metadata?.uid ?? `${nsName}/${secretName}`,
              type: "secret",
              name: `${nsName}/${secretName}`,
              metadata: {
                namespace: nsName,
                type: secret.type ?? "Opaque",
                creationTimestamp: secret.metadata?.creationTimestamp?.toISOString() ?? "",
                // Never include secret data — only key names
                keys: Object.keys(secret.data ?? {}).join(","),
              },
            });
          }
        } catch {
          // If we can't list secrets in a namespace, continue with others
        }
      }
    } catch (err) {
      const error = err as Error & { statusCode?: number };
      if (error.statusCode === 401 || error.statusCode === 403) {
        throw new Error(
          `Access denied while discovering Kubernetes resources: ${error.message}`,
        );
      }
      // For other errors, return partial results
    }

    return {
      provider: "kubernetes",
      resources,
      scannedAt: new Date(),
    };
  }

  // ── Private action implementations ─────────────────────────────────

  private async createSecret(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const namespace = this.requireString(params, "namespace");
    const name = this.requireString(params, "name");
    const data = params.data as Record<string, string>;
    const type = typeof params.type === "string" ? params.type : "Opaque";

    if (!data || typeof data !== "object") {
      throw new Error("Missing required parameter: data");
    }

    try {
      // Base64-encode the data values
      const encodedData: Record<string, string> = {};
      for (const [key, value] of Object.entries(data)) {
        encodedData[key] = Buffer.from(String(value)).toString("base64");
      }

      const response = await this.coreApi!.createNamespacedSecret({
        namespace,
        body: {
          apiVersion: "v1",
          kind: "Secret",
          metadata: { name, namespace },
          type,
          data: encodedData,
        },
      });

      return {
        success: true,
        data: {
          name: response.metadata?.name ?? name,
          namespace: response.metadata?.namespace ?? namespace,
          uid: response.metadata?.uid ?? "",
        },
        rollbackData: {
          name,
          namespace,
        },
        metadata: { action: "create-secret" },
      };
    } catch (err) {
      return this.errorResult(err, "create-secret");
    }
  }

  private async updateSecret(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const namespace = this.requireString(params, "namespace");
    const name = this.requireString(params, "name");
    const data = params.data as Record<string, string>;

    if (!data || typeof data !== "object") {
      throw new Error("Missing required parameter: data");
    }

    try {
      // Fetch current secret for rollback — wrap in SecretBox
      const currentSecret = await this.coreApi!.readNamespacedSecret({
        name,
        namespace,
      });

      const previousData = new SecretBox(
        JSON.stringify(currentSecret.data ?? {}),
      );

      // Base64-encode the new data values
      const encodedData: Record<string, string> = {};
      for (const [key, value] of Object.entries(data)) {
        encodedData[key] = Buffer.from(String(value)).toString("base64");
      }

      await this.coreApi!.replaceNamespacedSecret({
        name,
        namespace,
        body: {
          apiVersion: "v1",
          kind: "Secret",
          metadata: {
            name,
            namespace,
            resourceVersion: currentSecret.metadata?.resourceVersion,
          },
          type: currentSecret.type ?? "Opaque",
          data: encodedData,
        },
      });

      return {
        success: true,
        data: {
          name,
          namespace,
          updated: true,
        },
        rollbackData: {
          name,
          namespace,
          previousData: previousData as unknown as string,
          previousType: currentSecret.type ?? "Opaque",
        },
        metadata: { action: "update-secret" },
      };
    } catch (err) {
      return this.errorResult(err, "update-secret");
    }
  }

  private async deleteSecret(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const namespace = this.requireString(params, "namespace");
    const name = this.requireString(params, "name");

    try {
      await this.coreApi!.deleteNamespacedSecret({ name, namespace });

      return {
        success: true,
        data: {
          name,
          namespace,
          deleted: true,
        },
      };
    } catch (err) {
      return this.errorResult(err, "delete-secret");
    }
  }

  private async rolloutRestart(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const namespace = this.requireString(params, "namespace");
    const deploymentName = this.requireString(params, "deploymentName");

    try {
      // Patch the deployment to trigger a rolling restart by updating an annotation
      const patch = {
        spec: {
          template: {
            metadata: {
              annotations: {
                "kubectl.kubernetes.io/restartedAt": new Date().toISOString(),
              },
            },
          },
        },
      };

      await this.appsApi!.patchNamespacedDeployment({
        name: deploymentName,
        namespace,
        body: patch,
      });

      return {
        success: true,
        data: {
          deploymentName,
          namespace,
          restarted: true,
        },
      };
    } catch (err) {
      return this.errorResult(err, "rollout-restart");
    }
  }

  // ── ConfigMap actions ───────────────────────────────────────────────

  private async createConfigMap(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const namespace = this.requireString(params, "namespace");
    const name = this.requireString(params, "name");
    const data = params.data as Record<string, string>;

    if (!data || typeof data !== "object") {
      throw new Error("Missing required parameter: data");
    }

    try {
      const response = await this.coreApi!.createNamespacedConfigMap({
        namespace,
        body: {
          apiVersion: "v1",
          kind: "ConfigMap",
          metadata: { name, namespace },
          data,
        },
      });

      return {
        success: true,
        data: {
          name: response.metadata?.name ?? name,
          namespace: response.metadata?.namespace ?? namespace,
          uid: response.metadata?.uid ?? "",
        },
        rollbackData: {
          name,
          namespace,
        },
        metadata: { action: "create-configmap" },
      };
    } catch (err) {
      return this.errorResult(err, "create-configmap");
    }
  }

  private async updateConfigMap(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const namespace = this.requireString(params, "namespace");
    const name = this.requireString(params, "name");
    const data = params.data as Record<string, string>;

    if (!data || typeof data !== "object") {
      throw new Error("Missing required parameter: data");
    }

    try {
      // Fetch current configmap for rollback
      const currentConfigMap = await this.coreApi!.readNamespacedConfigMap({
        name,
        namespace,
      });

      const previousData = JSON.stringify(currentConfigMap.data ?? {});

      await this.coreApi!.replaceNamespacedConfigMap({
        name,
        namespace,
        body: {
          apiVersion: "v1",
          kind: "ConfigMap",
          metadata: {
            name,
            namespace,
            resourceVersion: currentConfigMap.metadata?.resourceVersion,
          },
          data,
        },
      });

      return {
        success: true,
        data: {
          name,
          namespace,
          updated: true,
        },
        rollbackData: {
          name,
          namespace,
          previousData,
        },
        metadata: { action: "update-configmap" },
      };
    } catch (err) {
      return this.errorResult(err, "update-configmap");
    }
  }

  private async deleteConfigMap(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const namespace = this.requireString(params, "namespace");
    const name = this.requireString(params, "name");

    try {
      await this.coreApi!.deleteNamespacedConfigMap({ name, namespace });

      return {
        success: true,
        data: {
          name,
          namespace,
          deleted: true,
        },
      };
    } catch (err) {
      return this.errorResult(err, "delete-configmap");
    }
  }

  // ── Deployment / Pod actions ──────────────────────────────────────

  private async scaleDeployment(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const namespace = this.requireString(params, "namespace");
    const name = this.requireString(params, "name");
    const replicas = params.replicas;

    if (typeof replicas !== "number") {
      throw new Error("Missing required parameter: replicas");
    }

    try {
      // Read current deployment to get the previous replica count
      const current = await this.appsApi!.readNamespacedDeployment({
        name,
        namespace,
      });

      const previousReplicas = current.spec?.replicas ?? 1;

      await this.appsApi!.patchNamespacedDeployment({
        name,
        namespace,
        body: {
          spec: {
            replicas,
          },
        },
      });

      return {
        success: true,
        data: {
          name,
          namespace,
          replicas,
          previousReplicas,
        },
        rollbackData: {
          name,
          namespace,
          previousReplicas,
        },
        metadata: { action: "scale-deployment" },
      };
    } catch (err) {
      return this.errorResult(err, "scale-deployment");
    }
  }

  private async getPodLogs(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const namespace = this.requireString(params, "namespace");
    const name = this.requireString(params, "name");
    const container = typeof params.container === "string" ? params.container : undefined;
    const tailLines = typeof params.tailLines === "number" ? params.tailLines : undefined;

    try {
      const response = await this.coreApi!.readNamespacedPodLog({
        name,
        namespace,
        container,
        tailLines,
      });

      return {
        success: true,
        data: {
          name,
          namespace,
          logs: typeof response === "string" ? response : String(response),
        },
      };
    } catch (err) {
      return this.errorResult(err, "get-pod-logs");
    }
  }

  private async deletePod(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const namespace = this.requireString(params, "namespace");
    const name = this.requireString(params, "name");

    try {
      await this.coreApi!.deleteNamespacedPod({ name, namespace });

      return {
        success: true,
        data: {
          name,
          namespace,
          deleted: true,
        },
      };
    } catch (err) {
      return this.errorResult(err, "delete-pod");
    }
  }

  // ── Namespace actions ─────────────────────────────────────────────

  private async createNamespace(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const name = this.requireString(params, "name");
    const labels = params.labels as Record<string, string> | undefined;

    try {
      const metadata: Record<string, unknown> = { name };
      if (labels && typeof labels === "object") {
        metadata.labels = labels;
      }

      const response = await this.coreApi!.createNamespace({
        body: {
          apiVersion: "v1",
          kind: "Namespace",
          metadata,
        },
      });

      return {
        success: true,
        data: {
          name: response.metadata?.name ?? name,
          uid: response.metadata?.uid ?? "",
        },
        rollbackData: {
          name,
        },
        metadata: { action: "create-namespace" },
      };
    } catch (err) {
      return this.errorResult(err, "create-namespace");
    }
  }

  // ── Label actions ─────────────────────────────────────────────────

  private async applyLabel(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const namespace = this.requireString(params, "namespace");
    const resourceType = this.requireString(params, "resourceType");
    const name = this.requireString(params, "name");
    const labels = params.labels as Record<string, string>;

    if (!labels || typeof labels !== "object") {
      throw new Error("Missing required parameter: labels");
    }

    const validTypes = ["pod", "deployment", "service"];
    if (!validTypes.includes(resourceType)) {
      throw new Error(
        `Invalid resourceType: ${resourceType}. Must be one of: ${validTypes.join(", ")}`,
      );
    }

    try {
      const patch = {
        metadata: {
          labels,
        },
      };

      // Store previous label values for rollback
      let previousLabels: Record<string, string | null> = {};

      switch (resourceType) {
        case "pod": {
          const current = await this.coreApi!.readNamespacedPod({ name, namespace });
          const currentLabels = current.metadata?.labels ?? {};
          for (const key of Object.keys(labels)) {
            previousLabels[key] = currentLabels[key] ?? null;
          }
          await this.coreApi!.patchNamespacedPod({ name, namespace, body: patch });
          break;
        }
        case "deployment": {
          const current = await this.appsApi!.readNamespacedDeployment({ name, namespace });
          const currentLabels = current.metadata?.labels ?? {};
          for (const key of Object.keys(labels)) {
            previousLabels[key] = currentLabels[key] ?? null;
          }
          await this.appsApi!.patchNamespacedDeployment({ name, namespace, body: patch });
          break;
        }
        case "service": {
          const current = await this.coreApi!.readNamespacedService({ name, namespace });
          const currentLabels = current.metadata?.labels ?? {};
          for (const key of Object.keys(labels)) {
            previousLabels[key] = currentLabels[key] ?? null;
          }
          await this.coreApi!.patchNamespacedService({ name, namespace, body: patch });
          break;
        }
      }

      return {
        success: true,
        data: {
          name,
          namespace,
          resourceType,
          applied: true,
        },
        rollbackData: {
          name,
          namespace,
          resourceType,
          previousLabels,
        },
        metadata: { action: "apply-label" },
      };
    } catch (err) {
      return this.errorResult(err, "apply-label");
    }
  }

  // ── Rollback implementations ───────────────────────────────────────

  private async rollbackCreateSecret(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const name = result.rollbackData?.name as string;
    const namespace = result.rollbackData?.namespace as string;

    if (!name || !namespace) {
      throw new Error(
        "Cannot rollback create-secret: missing rollbackData (name or namespace)",
      );
    }

    const coreApi = this.coreApi!;

    return async () => {
      await coreApi.deleteNamespacedSecret({ name, namespace });
    };
  }

  private async rollbackUpdateSecret(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const name = result.rollbackData?.name as string;
    const namespace = result.rollbackData?.namespace as string;
    const previousDataBox = result.rollbackData?.previousData;
    const previousType = (result.rollbackData?.previousType as string) ?? "Opaque";

    if (!name || !namespace || !previousDataBox) {
      throw new Error(
        "Cannot rollback update-secret: missing rollbackData (name, namespace, or previousData)",
      );
    }

    const coreApi = this.coreApi!;

    return async () => {
      // Unwrap the SecretBox to restore the original data
      const previousData =
        previousDataBox instanceof SecretBox
          ? JSON.parse(previousDataBox.unwrap())
          : JSON.parse(String(previousDataBox));

      // Read current to get resourceVersion
      const current = await coreApi.readNamespacedSecret({
        name,
        namespace,
      });

      await coreApi.replaceNamespacedSecret({
        name,
        namespace,
        body: {
          apiVersion: "v1",
          kind: "Secret",
          metadata: {
            name,
            namespace,
            resourceVersion: current.metadata?.resourceVersion,
          },
          type: previousType,
          data: previousData,
        },
      });
    };
  }

  // ── Rollback: ConfigMap ─────────────────────────────────────────────

  private async rollbackCreateConfigMap(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const name = result.rollbackData?.name as string;
    const namespace = result.rollbackData?.namespace as string;

    if (!name || !namespace) {
      throw new Error(
        "Cannot rollback create-configmap: missing rollbackData (name or namespace)",
      );
    }

    const coreApi = this.coreApi!;

    return async () => {
      await coreApi.deleteNamespacedConfigMap({ name, namespace });
    };
  }

  private async rollbackUpdateConfigMap(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const name = result.rollbackData?.name as string;
    const namespace = result.rollbackData?.namespace as string;
    const previousDataStr = result.rollbackData?.previousData as string;

    if (!name || !namespace || previousDataStr === undefined) {
      throw new Error(
        "Cannot rollback update-configmap: missing rollbackData (name, namespace, or previousData)",
      );
    }

    const coreApi = this.coreApi!;

    return async () => {
      const previousData = JSON.parse(previousDataStr);

      // Read current to get resourceVersion
      const current = await coreApi.readNamespacedConfigMap({
        name,
        namespace,
      });

      await coreApi.replaceNamespacedConfigMap({
        name,
        namespace,
        body: {
          apiVersion: "v1",
          kind: "ConfigMap",
          metadata: {
            name,
            namespace,
            resourceVersion: current.metadata?.resourceVersion,
          },
          data: previousData,
        },
      });
    };
  }

  // ── Rollback: Scale Deployment ────────────────────────────────────

  private async rollbackScaleDeployment(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const name = result.rollbackData?.name as string;
    const namespace = result.rollbackData?.namespace as string;
    const previousReplicas = result.rollbackData?.previousReplicas as number;

    if (!name || !namespace || previousReplicas === undefined) {
      throw new Error(
        "Cannot rollback scale-deployment: missing rollbackData (name, namespace, or previousReplicas)",
      );
    }

    const appsApi = this.appsApi!;

    return async () => {
      await appsApi.patchNamespacedDeployment({
        name,
        namespace,
        body: {
          spec: {
            replicas: previousReplicas,
          },
        },
      });
    };
  }

  // ── Rollback: Create Namespace ────────────────────────────────────

  private async rollbackCreateNamespace(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const name = result.rollbackData?.name as string;

    if (!name) {
      throw new Error(
        "Cannot rollback create-namespace: missing rollbackData (name)",
      );
    }

    const coreApi = this.coreApi!;

    return async () => {
      await coreApi.deleteNamespace({ name });
    };
  }

  // ── Rollback: Apply Label ─────────────────────────────────────────

  private async rollbackApplyLabel(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const name = result.rollbackData?.name as string;
    const namespace = result.rollbackData?.namespace as string;
    const resourceType = result.rollbackData?.resourceType as string;
    const previousLabels = result.rollbackData?.previousLabels as Record<string, string | null>;

    if (!name || !namespace || !resourceType || !previousLabels) {
      throw new Error(
        "Cannot rollback apply-label: missing rollbackData (name, namespace, resourceType, or previousLabels)",
      );
    }

    const coreApi = this.coreApi!;
    const appsApi = this.appsApi!;

    return async () => {
      // Build the patch: restore previous values, or remove labels that didn't exist before
      const labelPatch: Record<string, string | null> = {};
      for (const [key, value] of Object.entries(previousLabels)) {
        labelPatch[key] = value; // null means remove the label
      }

      const patch = {
        metadata: {
          labels: labelPatch,
        },
      };

      switch (resourceType) {
        case "pod":
          await coreApi.patchNamespacedPod({ name, namespace, body: patch });
          break;
        case "deployment":
          await appsApi.patchNamespacedDeployment({ name, namespace, body: patch });
          break;
        case "service":
          await coreApi.patchNamespacedService({ name, namespace, body: patch });
          break;
      }
    };
  }

  // ── Helpers ────────────────────────────────────────────────────────

  private ensureInitialized(): void {
    if (!this.coreApi || !this.appsApi) {
      throw new Error(
        "KubernetesPlugin is not initialized. Call initialize() before using the plugin.",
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

  private errorResult(err: unknown, action: string): ActionResult {
    const error = err as Error & { statusCode?: number; body?: { message?: string } };
    const message = error.body?.message ?? error.message ?? String(err);
    const statusCode = error.statusCode;

    if (statusCode === 401) {
      return {
        success: false,
        data: {
          error: "Unauthorized",
          message: `Authentication failed while executing ${action}: ${message}`,
        },
      };
    }

    if (statusCode === 403) {
      return {
        success: false,
        data: {
          error: "Forbidden",
          message: `Insufficient permissions for ${action}: ${message}`,
        },
      };
    }

    if (statusCode === 404) {
      return {
        success: false,
        data: {
          error: "NotFound",
          message: `Resource not found while executing ${action}: ${message}`,
        },
      };
    }

    if (statusCode === 409) {
      return {
        success: false,
        data: {
          error: "Conflict",
          message: `Resource conflict while executing ${action}: ${message}`,
        },
      };
    }

    return {
      success: false,
      data: {
        error: "KubernetesError",
        message: `Error executing ${action}: ${message}`,
      },
    };
  }
}
