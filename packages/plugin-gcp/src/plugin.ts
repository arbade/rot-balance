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

// ── IAM Admin client interface ─────────────────────────────────────

interface ServiceAccountKey {
  name?: string;
  privateKeyData?: string;
  validAfterTime?: string;
  validBeforeTime?: string;
  keyAlgorithm?: string;
  keyOrigin?: string;
  keyType?: string;
  disabled?: boolean;
}

interface ServiceAccount {
  email?: string;
  uniqueId?: string;
  displayName?: string;
  disabled?: boolean;
}

export interface IAMAdminClient {
  createServiceAccountKey(params: { name: string }): Promise<[ServiceAccountKey]>;
  disableServiceAccountKey(params: { name: string }): Promise<[Record<string, unknown>]>;
  enableServiceAccountKey(params: { name: string }): Promise<[Record<string, unknown>]>;
  deleteServiceAccountKey(params: { name: string }): Promise<[Record<string, unknown>]>;
  listServiceAccounts(params: { name: string }): Promise<[ServiceAccount[]]>;
  listServiceAccountKeys(params: { name: string }): Promise<[ServiceAccountKey[]]>;
  getIamPolicy(params: { resource: string }): Promise<[IAMPolicy]>;
  setIamPolicy(params: { resource: string; policy: IAMPolicy }): Promise<[IAMPolicy]>;
  close(): Promise<void>;
}

// ── Secret Manager client interface ────────────────────────────────

interface SecretResource {
  name?: string;
  createTime?: string;
  replication?: Record<string, unknown>;
}

interface SecretVersion {
  name?: string;
  payload?: { data?: string };
}

export interface SecretManagerClient {
  createSecret(params: {
    parent: string;
    secretId: string;
    secret: Record<string, unknown>;
  }): Promise<[SecretResource]>;
  addSecretVersion(params: {
    parent: string;
    payload: { data: string };
  }): Promise<[SecretVersion]>;
  accessSecretVersion(params: { name: string }): Promise<[SecretVersion]>;
  deleteSecret(params: { name: string }): Promise<[Record<string, unknown>]>;
  listSecrets(params: { parent: string }): Promise<[SecretResource[]]>;
  close(): Promise<void>;
}

// ── Cloud Run client interface ─────────────────────────────────────

interface CloudRunService {
  name?: string;
  uid?: string;
  generation?: string;
  uri?: string;
  template?: {
    containers?: Array<{ image?: string }>;
    revision?: string;
  };
  latestReadyRevision?: string;
  conditions?: Array<{ type?: string; state?: string }>;
}

export interface CloudRunClient {
  getService(params: { name: string }): Promise<[CloudRunService]>;
  createService(params: {
    parent: string;
    serviceId: string;
    service: Record<string, unknown>;
  }): Promise<[CloudRunService]>;
  updateService(params: {
    name: string;
    service: Record<string, unknown>;
  }): Promise<[CloudRunService]>;
  deleteService(params: { name: string }): Promise<[Record<string, unknown>]>;
  listServices(params: { parent: string }): Promise<[CloudRunService[]]>;
  close(): Promise<void>;
}

// ── Pub/Sub client interface ───────────────────────────────────────

interface PubSubTopic {
  name?: string;
}

interface PublishResponse {
  messageIds?: string[];
}

export interface PubSubClient {
  createTopic(params: { name: string }): Promise<[PubSubTopic]>;
  deleteTopic(params: { topic: string }): Promise<[Record<string, unknown>]>;
  publish(params: {
    topic: string;
    messages: Array<{ data: string }>;
  }): Promise<[PublishResponse]>;
  listTopics(params: { project: string }): Promise<[PubSubTopic[]]>;
  close(): Promise<void>;
}

// ── IAM Policy type ────────────────────────────────────────────────

interface IAMPolicyBinding {
  role: string;
  members: string[];
  condition?: Record<string, unknown>;
}

interface IAMPolicy {
  version?: number;
  bindings?: IAMPolicyBinding[];
  etag?: string;
}

// ── REST client factories ─────────────────────────────────────────

const IAM_BASE_URL = "https://iam.googleapis.com/v1";
const SECRET_MANAGER_BASE_URL = "https://secretmanager.googleapis.com/v1";
const CLOUD_RUN_BASE_URL = "https://run.googleapis.com/v2";
const PUBSUB_BASE_URL = "https://pubsub.googleapis.com/v1";

function createRestRequest(accessToken?: string) {
  return async function request(method: string, url: string, body?: unknown): Promise<unknown> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const response = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const errorBody = await response.text();
      const error = new Error(
        `GCP API error (${response.status}): ${errorBody}`,
      ) as Error & { code?: number };
      if (response.status === 403) error.code = 7;
      if (response.status === 401) error.code = 16;
      if (response.status === 404) error.code = 5;
      if (response.status === 409) error.code = 6;
      throw error;
    }

    const text = await response.text();
    return text ? JSON.parse(text) : {};
  };
}

function createIAMRestClient(options: {
  accessToken?: string;
}): IAMAdminClient {
  const request = createRestRequest(options.accessToken);

  return {
    async createServiceAccountKey(params) {
      const result = await request("POST", `${IAM_BASE_URL}/${params.name}/keys`);
      return [result as ServiceAccountKey];
    },
    async disableServiceAccountKey(params) {
      const result = await request("POST", `${IAM_BASE_URL}/${params.name}:disable`);
      return [result as Record<string, unknown>];
    },
    async enableServiceAccountKey(params) {
      const result = await request("POST", `${IAM_BASE_URL}/${params.name}:enable`);
      return [result as Record<string, unknown>];
    },
    async deleteServiceAccountKey(params) {
      const result = await request("DELETE", `${IAM_BASE_URL}/${params.name}`);
      return [result as Record<string, unknown>];
    },
    async listServiceAccounts(params) {
      const result = (await request("GET", `${IAM_BASE_URL}/${params.name}/serviceAccounts`)) as {
        accounts?: ServiceAccount[];
      };
      return [result.accounts ?? []];
    },
    async listServiceAccountKeys(params) {
      const result = (await request("GET", `${IAM_BASE_URL}/${params.name}/keys`)) as {
        keys?: ServiceAccountKey[];
      };
      return [result.keys ?? []];
    },
    async getIamPolicy(params) {
      const result = await request("POST", `${IAM_BASE_URL}/${params.resource}:getIamPolicy`);
      return [result as IAMPolicy];
    },
    async setIamPolicy(params) {
      const result = await request("POST", `${IAM_BASE_URL}/${params.resource}:setIamPolicy`, {
        policy: params.policy,
      });
      return [result as IAMPolicy];
    },
    async close() {
      // No persistent connections with fetch
    },
  };
}

function createSecretManagerRestClient(options: {
  accessToken?: string;
}): SecretManagerClient {
  const request = createRestRequest(options.accessToken);

  return {
    async createSecret(params) {
      const url = `${SECRET_MANAGER_BASE_URL}/${params.parent}/secrets?secretId=${encodeURIComponent(params.secretId)}`;
      const result = await request("POST", url, params.secret);
      return [result as SecretResource];
    },
    async addSecretVersion(params) {
      const url = `${SECRET_MANAGER_BASE_URL}/${params.parent}:addVersion`;
      const result = await request("POST", url, { payload: params.payload });
      return [result as SecretVersion];
    },
    async accessSecretVersion(params) {
      const url = `${SECRET_MANAGER_BASE_URL}/${params.name}:access`;
      const result = await request("GET", url);
      return [result as SecretVersion];
    },
    async deleteSecret(params) {
      const url = `${SECRET_MANAGER_BASE_URL}/${params.name}`;
      const result = await request("DELETE", url);
      return [result as Record<string, unknown>];
    },
    async listSecrets(params) {
      const url = `${SECRET_MANAGER_BASE_URL}/${params.parent}/secrets`;
      const result = (await request("GET", url)) as { secrets?: SecretResource[] };
      return [result.secrets ?? []];
    },
    async close() {},
  };
}

function createCloudRunRestClient(options: {
  accessToken?: string;
}): CloudRunClient {
  const request = createRestRequest(options.accessToken);

  return {
    async getService(params) {
      const url = `${CLOUD_RUN_BASE_URL}/${params.name}`;
      const result = await request("GET", url);
      return [result as CloudRunService];
    },
    async createService(params) {
      const url = `${CLOUD_RUN_BASE_URL}/${params.parent}/services?serviceId=${encodeURIComponent(params.serviceId)}`;
      const result = await request("POST", url, params.service);
      return [result as CloudRunService];
    },
    async updateService(params) {
      const url = `${CLOUD_RUN_BASE_URL}/${params.name}`;
      const result = await request("PATCH", url, params.service);
      return [result as CloudRunService];
    },
    async deleteService(params) {
      const url = `${CLOUD_RUN_BASE_URL}/${params.name}`;
      const result = await request("DELETE", url);
      return [result as Record<string, unknown>];
    },
    async listServices(params) {
      const url = `${CLOUD_RUN_BASE_URL}/${params.parent}/services`;
      const result = (await request("GET", url)) as { services?: CloudRunService[] };
      return [result.services ?? []];
    },
    async close() {},
  };
}

function createPubSubRestClient(options: {
  accessToken?: string;
}): PubSubClient {
  const request = createRestRequest(options.accessToken);

  return {
    async createTopic(params) {
      const url = `${PUBSUB_BASE_URL}/${params.name}`;
      const result = await request("PUT", url);
      return [result as PubSubTopic];
    },
    async deleteTopic(params) {
      const url = `${PUBSUB_BASE_URL}/${params.topic}`;
      const result = await request("DELETE", url);
      return [result as Record<string, unknown>];
    },
    async publish(params) {
      const url = `${PUBSUB_BASE_URL}/${params.topic}:publish`;
      const result = await request("POST", url, { messages: params.messages });
      return [result as PublishResponse];
    },
    async listTopics(params) {
      const url = `${PUBSUB_BASE_URL}/${params.project}/topics`;
      const result = (await request("GET", url)) as { topics?: PubSubTopic[] };
      return [result.topics ?? []];
    },
    async close() {},
  };
}

// ── Action definitions ─────────────────────────────────────────────

const ACTION_CREATE_SA_KEY: ActionDefinition = {
  name: "create-service-account-key",
  description: "Create a new key for a GCP service account",
  inputSchema: {
    type: "object",
    properties: {
      serviceAccountEmail: {
        type: "string",
        description: "Service account email (e.g. sa@project.iam.gserviceaccount.com)",
      },
    },
    required: ["serviceAccountEmail"],
  },
  outputSchema: {
    type: "object",
    properties: {
      keyId: { type: "string", description: "The key ID" },
      privateKeyData: {
        type: "string",
        description: "Wrapped in SecretBox — never logged or serialized",
      },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_DISABLE_SA_KEY: ActionDefinition = {
  name: "disable-service-account-key",
  description: "Disable a service account key",
  inputSchema: {
    type: "object",
    properties: {
      keyName: {
        type: "string",
        description: "Full resource name of the key",
      },
    },
    required: ["keyName"],
  },
  outputSchema: {
    type: "object",
    properties: {
      keyName: { type: "string" },
      disabled: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_ENABLE_SA_KEY: ActionDefinition = {
  name: "enable-service-account-key",
  description: "Enable a previously disabled service account key",
  inputSchema: {
    type: "object",
    properties: {
      keyName: {
        type: "string",
        description: "Full resource name of the key",
      },
    },
    required: ["keyName"],
  },
  outputSchema: {
    type: "object",
    properties: {
      keyName: { type: "string" },
      enabled: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_DELETE_SA_KEY: ActionDefinition = {
  name: "delete-service-account-key",
  description: "Permanently delete a service account key",
  inputSchema: {
    type: "object",
    properties: {
      keyName: {
        type: "string",
        description: "Full resource name of the key",
      },
    },
    required: ["keyName"],
  },
  outputSchema: {
    type: "object",
    properties: {
      keyName: { type: "string" },
      deleted: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

const ACTION_SET_IAM_POLICY: ActionDefinition = {
  name: "set-iam-policy",
  description: "Set IAM policy for a GCP resource",
  inputSchema: {
    type: "object",
    properties: {
      resource: {
        type: "string",
        description: "Full resource name (e.g. projects/my-project/serviceAccounts/sa@proj.iam.gserviceaccount.com)",
      },
      policy: {
        type: "object",
        description: "IAM policy object with bindings array",
        properties: {
          bindings: {
            type: "array",
            items: {
              type: "object",
              properties: {
                role: { type: "string" },
                members: { type: "array", items: { type: "string" } },
              },
            },
          },
        },
      },
    },
    required: ["resource", "policy"],
  },
  outputSchema: {
    type: "object",
    properties: {
      resource: { type: "string" },
      policy: { type: "object" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

// ── Secret Manager action definitions ──────────────────────────────

const ACTION_CREATE_SECRET: ActionDefinition = {
  name: "create-secret",
  description: "Create a new secret in GCP Secret Manager",
  inputSchema: {
    type: "object",
    properties: {
      secretId: {
        type: "string",
        description: "The secret ID (e.g. my-api-key)",
      },
      projectId: {
        type: "string",
        description: "GCP project ID",
      },
      secretData: {
        type: "string",
        description: "Optional initial secret value to store as first version",
      },
    },
    required: ["secretId", "projectId"],
  },
  outputSchema: {
    type: "object",
    properties: {
      secretName: { type: "string" },
      versionName: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_GET_SECRET_VERSION: ActionDefinition = {
  name: "get-secret-version",
  description: "Get a secret version payload from GCP Secret Manager",
  inputSchema: {
    type: "object",
    properties: {
      secretName: {
        type: "string",
        description: "Full resource name (e.g. projects/my-project/secrets/my-secret/versions/latest)",
      },
    },
    required: ["secretName"],
  },
  outputSchema: {
    type: "object",
    properties: {
      secretName: { type: "string" },
      payload: {
        type: "string",
        description: "Secret payload wrapped in SecretBox — never logged or serialized",
      },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

const ACTION_DELETE_SECRET: ActionDefinition = {
  name: "delete-secret",
  description: "Permanently delete a secret from GCP Secret Manager (irreversible)",
  inputSchema: {
    type: "object",
    properties: {
      secretName: {
        type: "string",
        description: "Full resource name (e.g. projects/my-project/secrets/my-secret)",
      },
    },
    required: ["secretName"],
  },
  outputSchema: {
    type: "object",
    properties: {
      secretName: { type: "string" },
      deleted: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

// ── Cloud Run action definitions ───────────────────────────────────

const ACTION_DEPLOY_SERVICE: ActionDefinition = {
  name: "deploy-service",
  description: "Deploy or update a Cloud Run service",
  inputSchema: {
    type: "object",
    properties: {
      serviceName: {
        type: "string",
        description: "Cloud Run service name",
      },
      projectId: {
        type: "string",
        description: "GCP project ID",
      },
      region: {
        type: "string",
        description: "GCP region (e.g. us-central1)",
      },
      image: {
        type: "string",
        description: "Container image URL (e.g. gcr.io/my-project/my-service:latest)",
      },
    },
    required: ["serviceName", "projectId", "region", "image"],
  },
  outputSchema: {
    type: "object",
    properties: {
      serviceName: { type: "string" },
      uri: { type: "string" },
      latestRevision: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_GET_SERVICE: ActionDefinition = {
  name: "get-service",
  description: "Get Cloud Run service information (read-only)",
  inputSchema: {
    type: "object",
    properties: {
      serviceName: {
        type: "string",
        description: "Cloud Run service name",
      },
      projectId: {
        type: "string",
        description: "GCP project ID",
      },
      region: {
        type: "string",
        description: "GCP region (e.g. us-central1)",
      },
    },
    required: ["serviceName", "projectId", "region"],
  },
  outputSchema: {
    type: "object",
    properties: {
      serviceName: { type: "string" },
      uri: { type: "string" },
      latestRevision: { type: "string" },
      image: { type: "string" },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

// ── Pub/Sub action definitions ─────────────────────────────────────

const ACTION_CREATE_TOPIC: ActionDefinition = {
  name: "create-topic",
  description: "Create a Pub/Sub topic",
  inputSchema: {
    type: "object",
    properties: {
      topicName: {
        type: "string",
        description: "Topic name (e.g. my-topic)",
      },
      projectId: {
        type: "string",
        description: "GCP project ID",
      },
    },
    required: ["topicName", "projectId"],
  },
  outputSchema: {
    type: "object",
    properties: {
      topicName: { type: "string" },
      fullName: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_PUBLISH_MESSAGE: ActionDefinition = {
  name: "publish-message",
  description: "Publish a message to a Pub/Sub topic (irreversible)",
  inputSchema: {
    type: "object",
    properties: {
      topicName: {
        type: "string",
        description: "Topic name (e.g. my-topic)",
      },
      projectId: {
        type: "string",
        description: "GCP project ID",
      },
      message: {
        type: "string",
        description: "Message data to publish (will be base64-encoded)",
      },
    },
    required: ["topicName", "projectId", "message"],
  },
  outputSchema: {
    type: "object",
    properties: {
      messageId: { type: "string" },
      topicName: { type: "string" },
    },
  },
  idempotent: false,
  reversible: false,
  dryRunSupported: false,
};

// ── Plugin ─────────────────────────────────────────────────────────

export class GCPPlugin implements Plugin {
  readonly name = "gcp";
  readonly version = "0.2.0";
  readonly description =
    "GCP plugin — manage IAM, Secret Manager, Cloud Run, and Pub/Sub resources with transactional rollback";

  readonly actions: Record<string, ActionDefinition> = {
    "create-service-account-key": ACTION_CREATE_SA_KEY,
    "disable-service-account-key": ACTION_DISABLE_SA_KEY,
    "enable-service-account-key": ACTION_ENABLE_SA_KEY,
    "delete-service-account-key": ACTION_DELETE_SA_KEY,
    "set-iam-policy": ACTION_SET_IAM_POLICY,
    "create-secret": ACTION_CREATE_SECRET,
    "get-secret-version": ACTION_GET_SECRET_VERSION,
    "delete-secret": ACTION_DELETE_SECRET,
    "deploy-service": ACTION_DEPLOY_SERVICE,
    "get-service": ACTION_GET_SERVICE,
    "create-topic": ACTION_CREATE_TOPIC,
    "publish-message": ACTION_PUBLISH_MESSAGE,
  };

  private iamClient: IAMAdminClient | null = null;
  private secretManagerClient: SecretManagerClient | null = null;
  private cloudRunClient: CloudRunClient | null = null;
  private pubSubClient: PubSubClient | null = null;
  private projectId: string | null = null;

  // ── Lifecycle ──────────────────────────────────────────────────────

  async initialize(config: PluginConfig): Promise<void> {
    const projectId =
      config.credentials?.projectId ?? process.env.GOOGLE_CLOUD_PROJECT ?? null;
    const accessToken =
      (config.credentials?.accessToken as string | undefined) ?? undefined;

    this.projectId = projectId;
    this.iamClient = this.buildIAMClient({ accessToken });
    this.secretManagerClient = this.buildSecretManagerClient({ accessToken });
    this.cloudRunClient = this.buildCloudRunClient({ accessToken });
    this.pubSubClient = this.buildPubSubClient({ accessToken });
  }

  /** Override point for testing — allows injection of a mock IAM client. */
  protected buildIAMClient(options: { accessToken?: string }): IAMAdminClient {
    return createIAMRestClient(options);
  }

  /** Override point for testing — allows injection of a mock Secret Manager client. */
  protected buildSecretManagerClient(options: { accessToken?: string }): SecretManagerClient {
    return createSecretManagerRestClient(options);
  }

  /** Override point for testing — allows injection of a mock Cloud Run client. */
  protected buildCloudRunClient(options: { accessToken?: string }): CloudRunClient {
    return createCloudRunRestClient(options);
  }

  /** Override point for testing — allows injection of a mock Pub/Sub client. */
  protected buildPubSubClient(options: { accessToken?: string }): PubSubClient {
    return createPubSubRestClient(options);
  }

  async destroy(): Promise<void> {
    if (this.iamClient) await this.iamClient.close();
    if (this.secretManagerClient) await this.secretManagerClient.close();
    if (this.cloudRunClient) await this.cloudRunClient.close();
    if (this.pubSubClient) await this.pubSubClient.close();

    this.iamClient = null;
    this.secretManagerClient = null;
    this.cloudRunClient = null;
    this.pubSubClient = null;
    this.projectId = null;
  }

  // ── Execute ────────────────────────────────────────────────────────

  async execute(
    action: string,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    this.ensureInitialized();

    switch (action) {
      case "create-service-account-key":
        return this.createServiceAccountKey(params);
      case "disable-service-account-key":
        return this.disableServiceAccountKey(params);
      case "enable-service-account-key":
        return this.enableServiceAccountKey(params);
      case "delete-service-account-key":
        return this.deleteServiceAccountKey(params);
      case "set-iam-policy":
        return this.setIamPolicy(params);
      case "create-secret":
        return this.createSecret(params);
      case "get-secret-version":
        return this.getSecretVersion(params);
      case "delete-secret":
        return this.deleteSecret(params);
      case "deploy-service":
        return this.deployService(params);
      case "get-service":
        return this.getService(params);
      case "create-topic":
        return this.createTopic(params);
      case "publish-message":
        return this.publishMessage(params);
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
      case "create-service-account-key":
        return this.rollbackCreateKey(result);
      case "disable-service-account-key":
        return this.rollbackDisableKey(result);
      case "enable-service-account-key":
        return this.rollbackEnableKey(result);
      case "delete-service-account-key":
        throw new Error(
          "Action 'delete-service-account-key' is not reversible — cannot rollback a permanent deletion",
        );
      case "set-iam-policy":
        return this.rollbackSetIamPolicy(result);
      case "create-secret":
        return this.rollbackCreateSecret(result);
      case "get-secret-version":
        throw new Error(
          "Action 'get-secret-version' is not reversible — read-only action",
        );
      case "delete-secret":
        throw new Error(
          "Action 'delete-secret' is not reversible — cannot rollback a permanent deletion",
        );
      case "deploy-service":
        return this.rollbackDeployService(result);
      case "get-service":
        throw new Error(
          "Action 'get-service' is not reversible — read-only action",
        );
      case "create-topic":
        return this.rollbackCreateTopic(result);
      case "publish-message":
        throw new Error(
          "Action 'publish-message' is not reversible — cannot unpublish a message",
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
    const projectId = this.projectId ?? "unknown";

    // Discover IAM resources
    await this.discoverIAMResources(resources, projectId);

    // Discover Secret Manager secrets
    await this.discoverSecrets(resources, projectId);

    // Discover Cloud Run services
    await this.discoverCloudRunServices(resources, projectId);

    // Discover Pub/Sub topics
    await this.discoverPubSubTopics(resources, projectId);

    return {
      provider: "gcp",
      resources,
      scannedAt: new Date(),
    };
  }

  // ── Discovery helpers ─────────────────────────────────────────────

  private async discoverIAMResources(
    resources: SanitizedResource[],
    projectId: string,
  ): Promise<void> {
    try {
      const [serviceAccounts] = await this.iamClient!.listServiceAccounts({
        name: `projects/${projectId}`,
      });

      for (const sa of serviceAccounts ?? []) {
        const email = sa.email ?? "unknown";
        const uniqueId = sa.uniqueId ?? "unknown";

        resources.push({
          id: uniqueId,
          type: "service-account",
          name: email,
          metadata: {
            displayName: sa.displayName ?? "",
            disabled: String(sa.disabled ?? false),
            projectId,
          },
        });

        try {
          const [keys] = await this.iamClient!.listServiceAccountKeys({
            name: `projects/${projectId}/serviceAccounts/${email}`,
          });

          for (const key of keys ?? []) {
            const keyName = key.name ?? "unknown";
            const keyId = keyName.split("/").pop() ?? "unknown";

            resources.push({
              id: keyId,
              type: "service-account-key",
              name: `${email}/${keyId}`,
              metadata: {
                keyAlgorithm: key.keyAlgorithm ?? "",
                keyOrigin: key.keyOrigin ?? "",
                keyType: key.keyType ?? "",
                validAfterTime: key.validAfterTime ?? "",
                validBeforeTime: key.validBeforeTime ?? "",
                disabled: String(key.disabled ?? false),
              },
            });
          }
        } catch {
          // If we cannot list keys for a SA, continue with others
        }
      }
    } catch (err) {
      const error = err as Error & { code?: number };
      if (error.code === 7 || error.code === 16) {
        throw new Error(
          `Access denied while discovering GCP IAM resources: ${error.message}`,
        );
      }
    }
  }

  private async discoverSecrets(
    resources: SanitizedResource[],
    projectId: string,
  ): Promise<void> {
    try {
      const [secrets] = await this.secretManagerClient!.listSecrets({
        parent: `projects/${projectId}`,
      });

      for (const secret of secrets ?? []) {
        const secretName = secret.name ?? "unknown";
        const secretId = secretName.split("/").pop() ?? "unknown";

        resources.push({
          id: secretId,
          type: "secret",
          name: secretName,
          metadata: {
            createTime: secret.createTime ?? "",
            projectId,
          },
        });
      }
    } catch {
      // If we cannot list secrets, continue with partial results
    }
  }

  private async discoverCloudRunServices(
    resources: SanitizedResource[],
    projectId: string,
  ): Promise<void> {
    try {
      const [services] = await this.cloudRunClient!.listServices({
        parent: `projects/${projectId}/locations/-`,
      });

      for (const svc of services ?? []) {
        const svcName = svc.name ?? "unknown";
        const svcId = svc.uid ?? svcName.split("/").pop() ?? "unknown";

        resources.push({
          id: svcId,
          type: "cloud-run-service",
          name: svcName,
          metadata: {
            uri: svc.uri ?? "",
            latestRevision: svc.latestReadyRevision ?? "",
            projectId,
          },
        });
      }
    } catch {
      // If we cannot list Cloud Run services, continue with partial results
    }
  }

  private async discoverPubSubTopics(
    resources: SanitizedResource[],
    projectId: string,
  ): Promise<void> {
    try {
      const [topics] = await this.pubSubClient!.listTopics({
        project: `projects/${projectId}`,
      });

      for (const topic of topics ?? []) {
        const topicName = topic.name ?? "unknown";
        const topicId = topicName.split("/").pop() ?? "unknown";

        resources.push({
          id: topicId,
          type: "pubsub-topic",
          name: topicName,
          metadata: {
            projectId,
          },
        });
      }
    } catch {
      // If we cannot list topics, continue with partial results
    }
  }

  // ── Private action implementations ─────────────────────────────────

  private async createServiceAccountKey(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const serviceAccountEmail = this.requireString(params, "serviceAccountEmail");
    const projectId = this.projectId ?? "unknown";

    try {
      const [key] = await this.iamClient!.createServiceAccountKey({
        name: `projects/${projectId}/serviceAccounts/${serviceAccountEmail}`,
      });

      const keyName = key.name ?? "";
      const keyId = keyName.split("/").pop() ?? "";
      const privateKeyData = new SecretBox(key.privateKeyData ?? "");

      return {
        success: true,
        data: {
          keyId,
          keyName,
          privateKeyData,
        },
        rollbackData: {
          keyName,
        },
        metadata: {
          validAfterTime: key.validAfterTime ?? "",
          validBeforeTime: key.validBeforeTime ?? "",
        },
      };
    } catch (err) {
      return this.errorResult(err, "create-service-account-key");
    }
  }

  private async disableServiceAccountKey(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const keyName = this.requireString(params, "keyName");

    try {
      await this.iamClient!.disableServiceAccountKey({ name: keyName });

      return {
        success: true,
        data: {
          keyName,
          disabled: true,
        },
        rollbackData: {
          keyName,
        },
      };
    } catch (err) {
      return this.errorResult(err, "disable-service-account-key");
    }
  }

  private async enableServiceAccountKey(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const keyName = this.requireString(params, "keyName");

    try {
      await this.iamClient!.enableServiceAccountKey({ name: keyName });

      return {
        success: true,
        data: {
          keyName,
          enabled: true,
        },
        rollbackData: {
          keyName,
        },
      };
    } catch (err) {
      return this.errorResult(err, "enable-service-account-key");
    }
  }

  private async deleteServiceAccountKey(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const keyName = this.requireString(params, "keyName");

    try {
      await this.iamClient!.deleteServiceAccountKey({ name: keyName });

      return {
        success: true,
        data: {
          keyName,
          deleted: true,
        },
      };
    } catch (err) {
      return this.errorResult(err, "delete-service-account-key");
    }
  }

  private async setIamPolicy(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const resource = this.requireString(params, "resource");
    const policy = params.policy as IAMPolicy | undefined;
    if (!policy || typeof policy !== "object") {
      throw new Error("Missing required parameter: policy");
    }

    try {
      // Get the current policy for rollback
      const [previousPolicy] = await this.iamClient!.getIamPolicy({ resource });

      const [newPolicy] = await this.iamClient!.setIamPolicy({
        resource,
        policy,
      });

      return {
        success: true,
        data: {
          resource,
          policy: newPolicy,
        },
        rollbackData: {
          resource,
          previousPolicy: previousPolicy as unknown as Record<string, unknown>,
        },
      };
    } catch (err) {
      return this.errorResult(err, "set-iam-policy");
    }
  }

  private async createSecret(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const secretId = this.requireString(params, "secretId");
    const projectId = this.requireString(params, "projectId");
    const secretData = typeof params.secretData === "string" ? params.secretData : undefined;

    try {
      const [secret] = await this.secretManagerClient!.createSecret({
        parent: `projects/${projectId}`,
        secretId,
        secret: {
          replication: { automatic: {} },
        },
      });

      const secretName = secret.name ?? `projects/${projectId}/secrets/${secretId}`;
      let versionName: string | undefined;

      // If initial secret data was provided, add it as the first version
      if (secretData) {
        const [version] = await this.secretManagerClient!.addSecretVersion({
          parent: secretName,
          payload: { data: btoa(secretData) },
        });
        versionName = version.name ?? undefined;
      }

      return {
        success: true,
        data: {
          secretName,
          versionName: versionName ?? "",
        },
        rollbackData: {
          secretName,
        },
      };
    } catch (err) {
      return this.errorResult(err, "create-secret");
    }
  }

  private async getSecretVersion(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const secretName = this.requireString(params, "secretName");

    try {
      const [version] = await this.secretManagerClient!.accessSecretVersion({
        name: secretName,
      });

      const rawPayload = version.payload?.data ?? "";
      // Wrap secret payload in SecretBox — never logged or serialized
      const payload = new SecretBox(rawPayload);

      return {
        success: true,
        data: {
          secretName: version.name ?? secretName,
          payload,
        },
      };
    } catch (err) {
      return this.errorResult(err, "get-secret-version");
    }
  }

  private async deleteSecret(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const secretName = this.requireString(params, "secretName");

    try {
      await this.secretManagerClient!.deleteSecret({ name: secretName });

      return {
        success: true,
        data: {
          secretName,
          deleted: true,
        },
      };
    } catch (err) {
      return this.errorResult(err, "delete-secret");
    }
  }

  private async deployService(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const serviceName = this.requireString(params, "serviceName");
    const projectId = this.requireString(params, "projectId");
    const region = this.requireString(params, "region");
    const image = this.requireString(params, "image");

    const fullName = `projects/${projectId}/locations/${region}/services/${serviceName}`;

    try {
      // Try to get existing service to capture previous revision for rollback
      let previousRevision: string | undefined;
      let previousImage: string | undefined;

      try {
        const [existing] = await this.cloudRunClient!.getService({ name: fullName });
        previousRevision = existing.latestReadyRevision ?? undefined;
        previousImage = existing.template?.containers?.[0]?.image ?? undefined;
      } catch (getErr) {
        // Re-throw permission/auth errors — only swallow NotFound
        const getError = getErr as Error & { code?: number };
        if (getError.code === 7 || getError.code === 16) {
          throw getErr;
        }
        // Service doesn't exist yet — will create new
      }

      const serviceConfig = {
        template: {
          containers: [{ image }],
        },
      };

      let result: CloudRunService;
      if (previousRevision) {
        // Update existing service
        [result] = await this.cloudRunClient!.updateService({
          name: fullName,
          service: serviceConfig,
        });
      } else {
        // Create new service
        [result] = await this.cloudRunClient!.createService({
          parent: `projects/${projectId}/locations/${region}`,
          serviceId: serviceName,
          service: serviceConfig,
        });
      }

      return {
        success: true,
        data: {
          serviceName: result.name ?? fullName,
          uri: result.uri ?? "",
          latestRevision: result.latestReadyRevision ?? "",
        },
        rollbackData: {
          fullName,
          previousRevision: previousRevision ?? "",
          previousImage: previousImage ?? "",
          isNewService: !previousRevision,
        },
      };
    } catch (err) {
      return this.errorResult(err, "deploy-service");
    }
  }

  private async getService(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const serviceName = this.requireString(params, "serviceName");
    const projectId = this.requireString(params, "projectId");
    const region = this.requireString(params, "region");

    const fullName = `projects/${projectId}/locations/${region}/services/${serviceName}`;

    try {
      const [service] = await this.cloudRunClient!.getService({ name: fullName });

      return {
        success: true,
        data: {
          serviceName: service.name ?? fullName,
          uri: service.uri ?? "",
          latestRevision: service.latestReadyRevision ?? "",
          image: service.template?.containers?.[0]?.image ?? "",
        },
      };
    } catch (err) {
      return this.errorResult(err, "get-service");
    }
  }

  private async createTopic(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const topicName = this.requireString(params, "topicName");
    const projectId = this.requireString(params, "projectId");

    const fullName = `projects/${projectId}/topics/${topicName}`;

    try {
      const [topic] = await this.pubSubClient!.createTopic({ name: fullName });

      return {
        success: true,
        data: {
          topicName,
          fullName: topic.name ?? fullName,
        },
        rollbackData: {
          fullName: topic.name ?? fullName,
        },
      };
    } catch (err) {
      return this.errorResult(err, "create-topic");
    }
  }

  private async publishMessage(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const topicName = this.requireString(params, "topicName");
    const projectId = this.requireString(params, "projectId");
    const message = this.requireString(params, "message");

    const fullName = `projects/${projectId}/topics/${topicName}`;

    try {
      const [response] = await this.pubSubClient!.publish({
        topic: fullName,
        messages: [{ data: btoa(message) }],
      });

      return {
        success: true,
        data: {
          messageId: response.messageIds?.[0] ?? "",
          topicName: fullName,
        },
      };
    } catch (err) {
      return this.errorResult(err, "publish-message");
    }
  }

  // ── Rollback implementations ───────────────────────────────────────

  private async rollbackCreateKey(result: ActionResult): Promise<UndoFunction> {
    const keyName = result.rollbackData?.keyName as string;
    if (!keyName) {
      throw new Error(
        "Cannot rollback create-service-account-key: missing rollbackData (keyName)",
      );
    }

    const client = this.iamClient!;

    return async () => {
      await client.deleteServiceAccountKey({ name: keyName });
    };
  }

  private async rollbackDisableKey(result: ActionResult): Promise<UndoFunction> {
    const keyName = result.rollbackData?.keyName as string;
    if (!keyName) {
      throw new Error(
        "Cannot rollback disable-service-account-key: missing rollbackData (keyName)",
      );
    }

    const client = this.iamClient!;

    return async () => {
      await client.enableServiceAccountKey({ name: keyName });
    };
  }

  private async rollbackEnableKey(result: ActionResult): Promise<UndoFunction> {
    const keyName = result.rollbackData?.keyName as string;
    if (!keyName) {
      throw new Error(
        "Cannot rollback enable-service-account-key: missing rollbackData (keyName)",
      );
    }

    const client = this.iamClient!;

    return async () => {
      await client.disableServiceAccountKey({ name: keyName });
    };
  }

  private async rollbackSetIamPolicy(result: ActionResult): Promise<UndoFunction> {
    const resource = result.rollbackData?.resource as string;
    const previousPolicy = result.rollbackData?.previousPolicy as IAMPolicy | undefined;
    if (!resource || !previousPolicy) {
      throw new Error(
        "Cannot rollback set-iam-policy: missing rollbackData (resource or previousPolicy)",
      );
    }

    const client = this.iamClient!;

    return async () => {
      await client.setIamPolicy({ resource, policy: previousPolicy });
    };
  }

  private async rollbackCreateSecret(result: ActionResult): Promise<UndoFunction> {
    const secretName = result.rollbackData?.secretName as string;
    if (!secretName) {
      throw new Error(
        "Cannot rollback create-secret: missing rollbackData (secretName)",
      );
    }

    const client = this.secretManagerClient!;

    return async () => {
      await client.deleteSecret({ name: secretName });
    };
  }

  private async rollbackDeployService(result: ActionResult): Promise<UndoFunction> {
    const fullName = result.rollbackData?.fullName as string;
    const isNewService = result.rollbackData?.isNewService as boolean;
    const previousImage = result.rollbackData?.previousImage as string;

    if (!fullName) {
      throw new Error(
        "Cannot rollback deploy-service: missing rollbackData (fullName)",
      );
    }

    const client = this.cloudRunClient!;

    return async () => {
      if (isNewService) {
        // New service was created — delete it
        await client.deleteService({ name: fullName });
      } else if (previousImage) {
        // Existing service was updated — revert to previous image
        await client.updateService({
          name: fullName,
          service: {
            template: {
              containers: [{ image: previousImage }],
            },
          },
        });
      }
    };
  }

  private async rollbackCreateTopic(result: ActionResult): Promise<UndoFunction> {
    const fullName = result.rollbackData?.fullName as string;
    if (!fullName) {
      throw new Error(
        "Cannot rollback create-topic: missing rollbackData (fullName)",
      );
    }

    const client = this.pubSubClient!;

    return async () => {
      await client.deleteTopic({ topic: fullName });
    };
  }

  // ── Helpers ────────────────────────────────────────────────────────

  private ensureInitialized(): void {
    if (!this.iamClient) {
      throw new Error(
        "GCPPlugin is not initialized. Call initialize() before using the plugin.",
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
    const error = err as Error & { code?: number; details?: string };
    const message = error.message ?? String(err);
    const code = error.code;

    if (code === 7 || code === 16) {
      return {
        success: false,
        data: {
          error: "PermissionDenied",
          message: `Permission denied while executing ${action}: ${message}`,
        },
      };
    }

    if (code === 5) {
      return {
        success: false,
        data: {
          error: "NotFound",
          message: `Resource not found while executing ${action}: ${message}`,
        },
      };
    }

    if (code === 6) {
      return {
        success: false,
        data: {
          error: "AlreadyExists",
          message: `Resource already exists while executing ${action}: ${message}`,
        },
      };
    }

    return {
      success: false,
      data: {
        error: "GCPError",
        message: `Error executing ${action}: ${message}`,
      },
    };
  }
}
