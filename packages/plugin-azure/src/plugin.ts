import { ClientSecretCredential } from "@azure/identity";
import { AuthorizationManagementClient } from "@azure/arm-authorization";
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

// ── helpers ────────────────────────────────────────────────────────

function randomUUID(): string {
  return crypto.randomUUID();
}

// ── Action definitions ─────────────────────────────────────────────

const ACTION_CREATE_APP_SECRET: ActionDefinition = {
  name: "create-app-secret",
  description: "Create a new client secret for an Azure AD app registration",
  inputSchema: {
    type: "object",
    properties: {
      appId: { type: "string", description: "Application (client) ID" },
      displayName: { type: "string", description: "Display name for the secret" },
    },
    required: ["appId", "displayName"],
  },
  outputSchema: {
    type: "object",
    properties: {
      keyId: { type: "string" },
      secretText: { type: "string", description: "The secret value — returned only once" },
      endDateTime: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_ROTATE_APP_SECRET: ActionDefinition = {
  name: "rotate-app-secret",
  description: "Rotate an app secret — creates a new secret and revokes the old one",
  inputSchema: {
    type: "object",
    properties: {
      appId: { type: "string", description: "Application (client) ID" },
      oldKeyId: { type: "string", description: "Key ID of the secret to revoke" },
      displayName: { type: "string", description: "Display name for the new secret" },
    },
    required: ["appId", "oldKeyId", "displayName"],
  },
  outputSchema: {
    type: "object",
    properties: {
      newKeyId: { type: "string" },
      secretText: { type: "string" },
      revokedKeyId: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_REVOKE_APP_SECRET: ActionDefinition = {
  name: "revoke-app-secret",
  description: "Permanently revoke a client secret from an app registration",
  inputSchema: {
    type: "object",
    properties: {
      appId: { type: "string", description: "Application (client) ID" },
      keyId: { type: "string", description: "Key ID of the secret to revoke" },
    },
    required: ["appId", "keyId"],
  },
  outputSchema: {
    type: "object",
    properties: {
      keyId: { type: "string" },
      revoked: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

const ACTION_LIST_APP_REGISTRATIONS: ActionDefinition = {
  name: "list-app-registrations",
  description: "List Azure AD app registrations (read-only)",
  inputSchema: {
    type: "object",
    properties: {},
  },
  outputSchema: {
    type: "object",
    properties: {
      applications: {
        type: "array",
        items: {
          type: "object",
          properties: {
            appId: { type: "string" },
            displayName: { type: "string" },
          },
        },
      },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

// ── Key Vault actions ──────────────────────────────────────────────

const ACTION_SET_KEY_VAULT_SECRET: ActionDefinition = {
  name: "set-key-vault-secret",
  description: "Set a secret in Azure Key Vault",
  inputSchema: {
    type: "object",
    properties: {
      vaultName: { type: "string", description: "Key Vault name" },
      secretName: { type: "string", description: "Secret name" },
      secretValue: { type: "string", description: "Secret value" },
    },
    required: ["vaultName", "secretName", "secretValue"],
  },
  outputSchema: {
    type: "object",
    properties: {
      id: { type: "string" },
      value: { type: "string", description: "Wrapped in SecretBox" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_GET_KEY_VAULT_SECRET: ActionDefinition = {
  name: "get-key-vault-secret",
  description: "Get a secret from Azure Key Vault (read-only)",
  inputSchema: {
    type: "object",
    properties: {
      vaultName: { type: "string", description: "Key Vault name" },
      secretName: { type: "string", description: "Secret name" },
    },
    required: ["vaultName", "secretName"],
  },
  outputSchema: {
    type: "object",
    properties: {
      id: { type: "string" },
      value: { type: "string", description: "Wrapped in SecretBox" },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

const ACTION_DELETE_KEY_VAULT_SECRET: ActionDefinition = {
  name: "delete-key-vault-secret",
  description: "Delete a secret from Azure Key Vault (irreversible)",
  inputSchema: {
    type: "object",
    properties: {
      vaultName: { type: "string", description: "Key Vault name" },
      secretName: { type: "string", description: "Secret name" },
    },
    required: ["vaultName", "secretName"],
  },
  outputSchema: {
    type: "object",
    properties: {
      id: { type: "string" },
      deleted: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

// ── RBAC actions ───────────────────────────────────────────────────

const ACTION_CREATE_ROLE_ASSIGNMENT: ActionDefinition = {
  name: "create-role-assignment",
  description: "Create a role assignment at the given scope",
  inputSchema: {
    type: "object",
    properties: {
      scope: { type: "string", description: "Azure resource scope" },
      roleDefinitionId: { type: "string", description: "Full role definition ID" },
      principalId: { type: "string", description: "Object ID of the principal" },
    },
    required: ["scope", "roleDefinitionId", "principalId"],
  },
  outputSchema: {
    type: "object",
    properties: {
      id: { type: "string" },
      roleAssignmentId: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_DELETE_ROLE_ASSIGNMENT: ActionDefinition = {
  name: "delete-role-assignment",
  description: "Delete a role assignment (irreversible)",
  inputSchema: {
    type: "object",
    properties: {
      scope: { type: "string", description: "Azure resource scope" },
      roleAssignmentId: { type: "string", description: "Role assignment ID" },
    },
    required: ["scope", "roleAssignmentId"],
  },
  outputSchema: {
    type: "object",
    properties: {
      deleted: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

// ── Resource Group actions ─────────────────────────────────────────

const ACTION_CREATE_RESOURCE_GROUP: ActionDefinition = {
  name: "create-resource-group",
  description: "Create an Azure resource group",
  inputSchema: {
    type: "object",
    properties: {
      subscriptionId: { type: "string", description: "Azure subscription ID" },
      resourceGroupName: { type: "string", description: "Resource group name" },
      location: { type: "string", description: "Azure region (e.g. eastus)" },
    },
    required: ["subscriptionId", "resourceGroupName", "location"],
  },
  outputSchema: {
    type: "object",
    properties: {
      id: { type: "string" },
      name: { type: "string" },
      location: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_LIST_RESOURCE_GROUPS: ActionDefinition = {
  name: "list-resource-groups",
  description: "List resource groups in a subscription (read-only)",
  inputSchema: {
    type: "object",
    properties: {
      subscriptionId: { type: "string", description: "Azure subscription ID" },
    },
    required: ["subscriptionId"],
  },
  outputSchema: {
    type: "object",
    properties: {
      resourceGroups: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            location: { type: "string" },
          },
        },
      },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

// ── Managed Identity action ────────────────────────────────────────

const ACTION_CREATE_MANAGED_IDENTITY: ActionDefinition = {
  name: "create-managed-identity",
  description: "Create a user-assigned managed identity",
  inputSchema: {
    type: "object",
    properties: {
      subscriptionId: { type: "string", description: "Azure subscription ID" },
      resourceGroupName: { type: "string", description: "Resource group name" },
      identityName: { type: "string", description: "Managed identity name" },
      location: { type: "string", description: "Azure region (e.g. eastus)" },
    },
    required: ["subscriptionId", "resourceGroupName", "identityName", "location"],
  },
  outputSchema: {
    type: "object",
    properties: {
      id: { type: "string" },
      name: { type: "string" },
      principalId: { type: "string" },
      clientId: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

// ── Plugin ─────────────────────────────────────────────────────────

export class AzurePlugin implements Plugin {
  readonly name = "azure";
  readonly version = "0.2.0";
  readonly description =
    "Azure plugin — manage app registrations, Key Vault, RBAC, resource groups, and managed identities with transactional rollback";

  readonly actions: Record<string, ActionDefinition> = {
    "create-app-secret": ACTION_CREATE_APP_SECRET,
    "rotate-app-secret": ACTION_ROTATE_APP_SECRET,
    "revoke-app-secret": ACTION_REVOKE_APP_SECRET,
    "list-app-registrations": ACTION_LIST_APP_REGISTRATIONS,
    "set-key-vault-secret": ACTION_SET_KEY_VAULT_SECRET,
    "get-key-vault-secret": ACTION_GET_KEY_VAULT_SECRET,
    "delete-key-vault-secret": ACTION_DELETE_KEY_VAULT_SECRET,
    "create-role-assignment": ACTION_CREATE_ROLE_ASSIGNMENT,
    "delete-role-assignment": ACTION_DELETE_ROLE_ASSIGNMENT,
    "create-resource-group": ACTION_CREATE_RESOURCE_GROUP,
    "list-resource-groups": ACTION_LIST_RESOURCE_GROUPS,
    "create-managed-identity": ACTION_CREATE_MANAGED_IDENTITY,
  };

  private credential: ClientSecretCredential | null = null;
  private authClient: AuthorizationManagementClient | null = null;
  private tenantId: string | null = null;

  // ── Lifecycle ──────────────────────────────────────────────────────

  async initialize(config: PluginConfig): Promise<void> {
    const tenantId =
      config.credentials?.tenantId ?? process.env.AZURE_TENANT_ID;
    const clientId =
      config.credentials?.clientId ?? process.env.AZURE_CLIENT_ID;
    const clientSecret =
      config.credentials?.clientSecret ?? process.env.AZURE_CLIENT_SECRET;

    if (!tenantId || !clientId || !clientSecret) {
      throw new Error(
        "Azure credentials are required — provide tenantId, clientId, and clientSecret via credentials or AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET env vars",
      );
    }

    this.tenantId = tenantId;
    this.credential = new ClientSecretCredential(tenantId, clientId, clientSecret);
    // subscriptionId is required by the constructor but not used for AD operations
    this.authClient = new AuthorizationManagementClient(
      this.credential,
      config.credentials?.subscriptionId ?? process.env.AZURE_SUBSCRIPTION_ID ?? "00000000-0000-0000-0000-000000000000",
    );
  }

  async destroy(): Promise<void> {
    this.credential = null;
    this.authClient = null;
    this.tenantId = null;
  }

  // ── Execute ────────────────────────────────────────────────────────

  async execute(
    action: string,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    this.ensureInitialized();

    switch (action) {
      case "create-app-secret":
        return this.createAppSecret(params);
      case "rotate-app-secret":
        return this.rotateAppSecret(params);
      case "revoke-app-secret":
        return this.revokeAppSecret(params);
      case "list-app-registrations":
        return this.listAppRegistrations();
      case "set-key-vault-secret":
        return this.setKeyVaultSecret(params);
      case "get-key-vault-secret":
        return this.getKeyVaultSecret(params);
      case "delete-key-vault-secret":
        return this.deleteKeyVaultSecret(params);
      case "create-role-assignment":
        return this.createRoleAssignment(params);
      case "delete-role-assignment":
        return this.deleteRoleAssignment(params);
      case "create-resource-group":
        return this.createResourceGroup(params);
      case "list-resource-groups":
        return this.listResourceGroups(params);
      case "create-managed-identity":
        return this.createManagedIdentity(params);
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
      case "create-app-secret":
        return this.rollbackCreateAppSecret(result);
      case "rotate-app-secret":
        return this.rollbackRotateAppSecret(result);
      case "set-key-vault-secret":
        return this.rollbackSetKeyVaultSecret(result);
      case "create-role-assignment":
        return this.rollbackCreateRoleAssignment(result);
      case "create-resource-group":
        return this.rollbackCreateResourceGroup(result);
      case "create-managed-identity":
        return this.rollbackCreateManagedIdentity(result);

      // Not reversible
      case "revoke-app-secret":
        throw new Error(
          "Action 'revoke-app-secret' is not reversible — cannot rollback a permanent revocation",
        );
      case "list-app-registrations":
        throw new Error(
          "Action 'list-app-registrations' is not reversible — read-only operation",
        );
      case "get-key-vault-secret":
        throw new Error(
          "Action 'get-key-vault-secret' is not reversible — read-only operation",
        );
      case "delete-key-vault-secret":
        throw new Error(
          "Action 'delete-key-vault-secret' is not reversible — deletion cannot be undone",
        );
      case "delete-role-assignment":
        throw new Error(
          "Action 'delete-role-assignment' is not reversible — deletion cannot be undone",
        );
      case "list-resource-groups":
        throw new Error(
          "Action 'list-resource-groups' is not reversible — read-only operation",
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

    // ── App registrations (Graph) ──────────────────────────────
    try {
      const token = await this.credential!.getToken(
        "https://graph.microsoft.com/.default",
      );

      const response = await fetch(
        "https://graph.microsoft.com/v1.0/applications",
        {
          headers: {
            Authorization: `Bearer ${token.token}`,
          },
        },
      );

      if (!response.ok) {
        throw new Error(`Graph API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        value: Array<{
          id: string;
          appId: string;
          displayName: string;
          passwordCredentials: Array<{
            keyId: string;
            displayName: string;
            endDateTime: string;
          }>;
        }>;
      };

      for (const app of data.value ?? []) {
        resources.push({
          id: app.appId,
          type: "app-registration",
          name: app.displayName,
          metadata: {
            objectId: app.id,
            appId: app.appId,
            credentialCount: String(app.passwordCredentials?.length ?? 0),
          },
        });

        for (const cred of app.passwordCredentials ?? []) {
          resources.push({
            id: cred.keyId,
            type: "app-secret",
            name: `${app.displayName}/${cred.displayName ?? cred.keyId}`,
            metadata: {
              appId: app.appId,
              endDateTime: cred.endDateTime ?? "",
            },
          });
        }
      }
    } catch (err) {
      const error = err as Error;
      if (
        error.message.includes("401") ||
        error.message.includes("403") ||
        error.message.includes("Unauthorized")
      ) {
        throw new Error(
          `Access denied while discovering Azure AD resources: ${error.message}`,
        );
      }
      // For other errors, continue with partial results
    }

    // ── Resource groups (ARM) ──────────────────────────────────
    try {
      const subscriptionId =
        process.env.AZURE_SUBSCRIPTION_ID ?? "00000000-0000-0000-0000-000000000000";
      const token = await this.credential!.getToken(
        "https://management.azure.com/.default",
      );

      const response = await fetch(
        `https://management.azure.com/subscriptions/${subscriptionId}/resourcegroups?api-version=2021-04-01`,
        {
          headers: {
            Authorization: `Bearer ${token.token}`,
          },
        },
      );

      if (response.ok) {
        const data = (await response.json()) as {
          value: Array<{
            id: string;
            name: string;
            location: string;
          }>;
        };

        for (const rg of data.value ?? []) {
          resources.push({
            id: rg.id,
            type: "resource-group",
            name: rg.name,
            metadata: {
              location: rg.location,
            },
          });
        }
      }
    } catch {
      // Ignore — partial results are fine
    }

    // ── Role assignments at subscription scope (ARM) ───────────
    try {
      const subscriptionId =
        process.env.AZURE_SUBSCRIPTION_ID ?? "00000000-0000-0000-0000-000000000000";
      const token = await this.credential!.getToken(
        "https://management.azure.com/.default",
      );

      const response = await fetch(
        `https://management.azure.com/subscriptions/${subscriptionId}/providers/Microsoft.Authorization/roleAssignments?api-version=2022-04-01`,
        {
          headers: {
            Authorization: `Bearer ${token.token}`,
          },
        },
      );

      if (response.ok) {
        const data = (await response.json()) as {
          value: Array<{
            id: string;
            name: string;
            properties: {
              roleDefinitionId: string;
              principalId: string;
              scope: string;
            };
          }>;
        };

        for (const ra of data.value ?? []) {
          resources.push({
            id: ra.id,
            type: "role-assignment",
            name: ra.name,
            metadata: {
              roleDefinitionId: ra.properties?.roleDefinitionId ?? "",
              principalId: ra.properties?.principalId ?? "",
              scope: ra.properties?.scope ?? "",
            },
          });
        }
      }
    } catch {
      // Ignore — partial results are fine
    }

    // ── Key Vault secrets (vault.azure.net) ────────────────────
    // Note: We need vault names. Discover via ARM management API.
    try {
      const subscriptionId =
        process.env.AZURE_SUBSCRIPTION_ID ?? "00000000-0000-0000-0000-000000000000";
      const armToken = await this.credential!.getToken(
        "https://management.azure.com/.default",
      );

      const vaultsResponse = await fetch(
        `https://management.azure.com/subscriptions/${subscriptionId}/providers/Microsoft.KeyVault/vaults?api-version=2023-07-01`,
        {
          headers: {
            Authorization: `Bearer ${armToken.token}`,
          },
        },
      );

      if (vaultsResponse.ok) {
        const vaultsData = (await vaultsResponse.json()) as {
          value: Array<{
            id: string;
            name: string;
            properties: { vaultUri: string };
          }>;
        };

        const kvToken = await this.credential!.getToken(
          "https://vault.azure.net/.default",
        );

        for (const vault of vaultsData.value ?? []) {
          resources.push({
            id: vault.id,
            type: "key-vault",
            name: vault.name,
            metadata: {
              vaultUri: vault.properties?.vaultUri ?? "",
            },
          });

          // List secrets in this vault
          try {
            const secretsResponse = await fetch(
              `https://${vault.name}.vault.azure.net/secrets?api-version=7.4`,
              {
                headers: {
                  Authorization: `Bearer ${kvToken.token}`,
                },
              },
            );

            if (secretsResponse.ok) {
              const secretsData = (await secretsResponse.json()) as {
                value: Array<{
                  id: string;
                  attributes: { enabled: boolean };
                }>;
              };

              for (const secret of secretsData.value ?? []) {
                // id looks like https://vaultname.vault.azure.net/secrets/secretname
                const secretName = secret.id.split("/").pop() ?? secret.id;
                resources.push({
                  id: secret.id,
                  type: "key-vault-secret",
                  name: `${vault.name}/${secretName}`,
                  metadata: {
                    vaultName: vault.name,
                    enabled: String(secret.attributes?.enabled ?? true),
                  },
                });
              }
            }
          } catch {
            // Skip this vault's secrets
          }
        }
      }
    } catch {
      // Ignore — partial results are fine
    }

    return {
      provider: "azure",
      resources,
      scannedAt: new Date(),
    };
  }

  // ── Private action implementations ─────────────────────────────────

  private async createAppSecret(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const appId = this.requireString(params, "appId");
    const displayName = this.requireString(params, "displayName");

    try {
      const token = await this.credential!.getToken(
        "https://graph.microsoft.com/.default",
      );

      const response = await fetch(
        `https://graph.microsoft.com/v1.0/applications(appId='${appId}')/addPassword`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            passwordCredential: {
              displayName,
            },
          }),
        },
      );

      if (!response.ok) {
        throw new Error(`Graph API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        keyId: string;
        secretText: string;
        endDateTime: string;
      };

      return {
        success: true,
        data: {
          keyId: data.keyId,
          secretText: data.secretText,
          endDateTime: data.endDateTime,
        },
        rollbackData: {
          appId,
          keyId: data.keyId,
        },
        metadata: { action: "create-app-secret" },
      };
    } catch (err) {
      return this.errorResult(err, "create-app-secret");
    }
  }

  private async rotateAppSecret(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const appId = this.requireString(params, "appId");
    const oldKeyId = this.requireString(params, "oldKeyId");
    const displayName = this.requireString(params, "displayName");

    try {
      const token = await this.credential!.getToken(
        "https://graph.microsoft.com/.default",
      );

      // Step 1: Create the new secret
      const createResponse = await fetch(
        `https://graph.microsoft.com/v1.0/applications(appId='${appId}')/addPassword`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            passwordCredential: {
              displayName,
            },
          }),
        },
      );

      if (!createResponse.ok) {
        throw new Error(`Graph API error creating new secret: ${createResponse.status}`);
      }

      const newSecret = (await createResponse.json()) as {
        keyId: string;
        secretText: string;
      };

      // Step 2: Remove the old secret
      const removeResponse = await fetch(
        `https://graph.microsoft.com/v1.0/applications(appId='${appId}')/removePassword`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ keyId: oldKeyId }),
        },
      );

      if (!removeResponse.ok) {
        throw new Error(`Graph API error revoking old secret: ${removeResponse.status}`);
      }

      return {
        success: true,
        data: {
          newKeyId: newSecret.keyId,
          secretText: newSecret.secretText,
          revokedKeyId: oldKeyId,
        },
        rollbackData: {
          appId,
          newKeyId: newSecret.keyId,
          // NOTE: We cannot restore the old secret value after revocation.
          // Rollback can only delete the new secret.
        },
        metadata: { action: "rotate-app-secret" },
      };
    } catch (err) {
      return this.errorResult(err, "rotate-app-secret");
    }
  }

  private async revokeAppSecret(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const appId = this.requireString(params, "appId");
    const keyId = this.requireString(params, "keyId");

    try {
      const token = await this.credential!.getToken(
        "https://graph.microsoft.com/.default",
      );

      const response = await fetch(
        `https://graph.microsoft.com/v1.0/applications(appId='${appId}')/removePassword`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ keyId }),
        },
      );

      if (!response.ok) {
        throw new Error(`Graph API error: ${response.status} ${response.statusText}`);
      }

      return {
        success: true,
        data: {
          keyId,
          revoked: true,
        },
      };
    } catch (err) {
      return this.errorResult(err, "revoke-app-secret");
    }
  }

  private async listAppRegistrations(): Promise<ActionResult> {
    try {
      const token = await this.credential!.getToken(
        "https://graph.microsoft.com/.default",
      );

      const response = await fetch(
        "https://graph.microsoft.com/v1.0/applications",
        {
          headers: {
            Authorization: `Bearer ${token.token}`,
          },
        },
      );

      if (!response.ok) {
        throw new Error(`Graph API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        value: Array<{
          appId: string;
          displayName: string;
        }>;
      };

      const applications = (data.value ?? []).map((app) => ({
        appId: app.appId,
        displayName: app.displayName,
      }));

      return {
        success: true,
        data: { applications },
      };
    } catch (err) {
      return this.errorResult(err, "list-app-registrations");
    }
  }

  // ── Key Vault implementations ──────────────────────────────────────

  private async setKeyVaultSecret(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const vaultName = this.requireString(params, "vaultName");
    const secretName = this.requireString(params, "secretName");
    const secretValue = this.requireString(params, "secretValue");

    try {
      const token = await this.credential!.getToken(
        "https://vault.azure.net/.default",
      );

      // Try to fetch the current version first, for rollback
      let previousValue: string | null = null;
      try {
        const getResponse = await fetch(
          `https://${vaultName}.vault.azure.net/secrets/${secretName}?api-version=7.4`,
          {
            headers: {
              Authorization: `Bearer ${token.token}`,
            },
          },
        );
        if (getResponse.ok) {
          const getData = (await getResponse.json()) as { value: string };
          previousValue = getData.value;
        }
      } catch {
        // No previous version — that's fine
      }

      // Set the new secret value
      const response = await fetch(
        `https://${vaultName}.vault.azure.net/secrets/${secretName}?api-version=7.4`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ value: secretValue }),
        },
      );

      if (!response.ok) {
        throw new Error(`Key Vault API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        id: string;
        value: string;
      };

      return {
        success: true,
        data: {
          id: data.id,
          value: new SecretBox(data.value),
        },
        rollbackData: {
          vaultName,
          secretName,
          previousValue, // null if no prior version
        },
        metadata: { action: "set-key-vault-secret" },
      };
    } catch (err) {
      return this.errorResult(err, "set-key-vault-secret");
    }
  }

  private async getKeyVaultSecret(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const vaultName = this.requireString(params, "vaultName");
    const secretName = this.requireString(params, "secretName");

    try {
      const token = await this.credential!.getToken(
        "https://vault.azure.net/.default",
      );

      const response = await fetch(
        `https://${vaultName}.vault.azure.net/secrets/${secretName}?api-version=7.4`,
        {
          headers: {
            Authorization: `Bearer ${token.token}`,
          },
        },
      );

      if (!response.ok) {
        throw new Error(`Key Vault API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        id: string;
        value: string;
      };

      return {
        success: true,
        data: {
          id: data.id,
          value: new SecretBox(data.value),
        },
      };
    } catch (err) {
      return this.errorResult(err, "get-key-vault-secret");
    }
  }

  private async deleteKeyVaultSecret(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const vaultName = this.requireString(params, "vaultName");
    const secretName = this.requireString(params, "secretName");

    try {
      const token = await this.credential!.getToken(
        "https://vault.azure.net/.default",
      );

      const response = await fetch(
        `https://${vaultName}.vault.azure.net/secrets/${secretName}?api-version=7.4`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token.token}`,
          },
        },
      );

      if (!response.ok) {
        throw new Error(`Key Vault API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        id: string;
      };

      return {
        success: true,
        data: {
          id: data.id,
          deleted: true,
        },
      };
    } catch (err) {
      return this.errorResult(err, "delete-key-vault-secret");
    }
  }

  // ── RBAC implementations ───────────────────────────────────────────

  private async createRoleAssignment(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const scope = this.requireString(params, "scope");
    const roleDefinitionId = this.requireString(params, "roleDefinitionId");
    const principalId = this.requireString(params, "principalId");

    try {
      const token = await this.credential!.getToken(
        "https://management.azure.com/.default",
      );

      const assignmentId = randomUUID();

      const response = await fetch(
        `https://management.azure.com/${scope}/providers/Microsoft.Authorization/roleAssignments/${assignmentId}?api-version=2022-04-01`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            properties: {
              roleDefinitionId,
              principalId,
            },
          }),
        },
      );

      if (!response.ok) {
        throw new Error(`ARM API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        id: string;
        name: string;
      };

      return {
        success: true,
        data: {
          id: data.id,
          roleAssignmentId: data.name,
        },
        rollbackData: {
          scope,
          roleAssignmentId: data.name,
        },
        metadata: { action: "create-role-assignment" },
      };
    } catch (err) {
      return this.errorResult(err, "create-role-assignment");
    }
  }

  private async deleteRoleAssignment(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const scope = this.requireString(params, "scope");
    const roleAssignmentId = this.requireString(params, "roleAssignmentId");

    try {
      const token = await this.credential!.getToken(
        "https://management.azure.com/.default",
      );

      const response = await fetch(
        `https://management.azure.com/${scope}/providers/Microsoft.Authorization/roleAssignments/${roleAssignmentId}?api-version=2022-04-01`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token.token}`,
          },
        },
      );

      if (!response.ok) {
        throw new Error(`ARM API error: ${response.status} ${response.statusText}`);
      }

      return {
        success: true,
        data: {
          deleted: true,
        },
      };
    } catch (err) {
      return this.errorResult(err, "delete-role-assignment");
    }
  }

  // ── Resource Group implementations ─────────────────────────────────

  private async createResourceGroup(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const subscriptionId = this.requireString(params, "subscriptionId");
    const resourceGroupName = this.requireString(params, "resourceGroupName");
    const location = this.requireString(params, "location");

    try {
      const token = await this.credential!.getToken(
        "https://management.azure.com/.default",
      );

      const response = await fetch(
        `https://management.azure.com/subscriptions/${subscriptionId}/resourcegroups/${resourceGroupName}?api-version=2021-04-01`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ location }),
        },
      );

      if (!response.ok) {
        throw new Error(`ARM API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        id: string;
        name: string;
        location: string;
      };

      return {
        success: true,
        data: {
          id: data.id,
          name: data.name,
          location: data.location,
        },
        rollbackData: {
          subscriptionId,
          resourceGroupName: data.name,
        },
        metadata: { action: "create-resource-group" },
      };
    } catch (err) {
      return this.errorResult(err, "create-resource-group");
    }
  }

  private async listResourceGroups(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const subscriptionId = this.requireString(params, "subscriptionId");

    try {
      const token = await this.credential!.getToken(
        "https://management.azure.com/.default",
      );

      const response = await fetch(
        `https://management.azure.com/subscriptions/${subscriptionId}/resourcegroups?api-version=2021-04-01`,
        {
          headers: {
            Authorization: `Bearer ${token.token}`,
          },
        },
      );

      if (!response.ok) {
        throw new Error(`ARM API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        value: Array<{
          id: string;
          name: string;
          location: string;
        }>;
      };

      const resourceGroups = (data.value ?? []).map((rg) => ({
        id: rg.id,
        name: rg.name,
        location: rg.location,
      }));

      return {
        success: true,
        data: { resourceGroups },
      };
    } catch (err) {
      return this.errorResult(err, "list-resource-groups");
    }
  }

  // ── Managed Identity implementation ────────────────────────────────

  private async createManagedIdentity(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const subscriptionId = this.requireString(params, "subscriptionId");
    const resourceGroupName = this.requireString(params, "resourceGroupName");
    const identityName = this.requireString(params, "identityName");
    const location = this.requireString(params, "location");

    try {
      const token = await this.credential!.getToken(
        "https://management.azure.com/.default",
      );

      const response = await fetch(
        `https://management.azure.com/subscriptions/${subscriptionId}/resourceGroups/${resourceGroupName}/providers/Microsoft.ManagedIdentity/userAssignedIdentities/${identityName}?api-version=2023-01-31`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ location }),
        },
      );

      if (!response.ok) {
        throw new Error(`ARM API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        id: string;
        name: string;
        properties: {
          principalId: string;
          clientId: string;
        };
      };

      return {
        success: true,
        data: {
          id: data.id,
          name: data.name,
          principalId: data.properties.principalId,
          clientId: data.properties.clientId,
        },
        rollbackData: {
          subscriptionId,
          resourceGroupName,
          identityName: data.name,
        },
        metadata: { action: "create-managed-identity" },
      };
    } catch (err) {
      return this.errorResult(err, "create-managed-identity");
    }
  }

  // ── Rollback implementations ───────────────────────────────────────

  private async rollbackCreateAppSecret(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const appId = result.rollbackData?.appId as string;
    const keyId = result.rollbackData?.keyId as string;

    if (!appId || !keyId) {
      throw new Error(
        "Cannot rollback create-app-secret: missing rollbackData (appId or keyId)",
      );
    }

    const credential = this.credential!;

    return async () => {
      const token = await credential.getToken(
        "https://graph.microsoft.com/.default",
      );

      await fetch(
        `https://graph.microsoft.com/v1.0/applications(appId='${appId}')/removePassword`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ keyId }),
        },
      );
    };
  }

  private async rollbackRotateAppSecret(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const appId = result.rollbackData?.appId as string;
    const newKeyId = result.rollbackData?.newKeyId as string;

    if (!appId || !newKeyId) {
      throw new Error(
        "Cannot rollback rotate-app-secret: missing rollbackData (appId or newKeyId)",
      );
    }

    const credential = this.credential!;

    return async () => {
      const token = await credential.getToken(
        "https://graph.microsoft.com/.default",
      );

      // Remove the newly created secret (the old one cannot be restored)
      await fetch(
        `https://graph.microsoft.com/v1.0/applications(appId='${appId}')/removePassword`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ keyId: newKeyId }),
        },
      );
    };
  }

  private async rollbackSetKeyVaultSecret(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const vaultName = result.rollbackData?.vaultName as string;
    const secretName = result.rollbackData?.secretName as string;
    const previousValue = result.rollbackData?.previousValue as string | null;

    if (!vaultName || !secretName) {
      throw new Error(
        "Cannot rollback set-key-vault-secret: missing rollbackData (vaultName or secretName)",
      );
    }

    const credential = this.credential!;

    return async () => {
      const token = await credential.getToken(
        "https://vault.azure.net/.default",
      );

      if (previousValue !== null) {
        // Restore previous value
        await fetch(
          `https://${vaultName}.vault.azure.net/secrets/${secretName}?api-version=7.4`,
          {
            method: "PUT",
            headers: {
              Authorization: `Bearer ${token.token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ value: previousValue }),
          },
        );
      } else {
        // No previous value — delete the secret
        await fetch(
          `https://${vaultName}.vault.azure.net/secrets/${secretName}?api-version=7.4`,
          {
            method: "DELETE",
            headers: {
              Authorization: `Bearer ${token.token}`,
            },
          },
        );
      }
    };
  }

  private async rollbackCreateRoleAssignment(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const scope = result.rollbackData?.scope as string;
    const roleAssignmentId = result.rollbackData?.roleAssignmentId as string;

    if (!scope || !roleAssignmentId) {
      throw new Error(
        "Cannot rollback create-role-assignment: missing rollbackData (scope or roleAssignmentId)",
      );
    }

    const credential = this.credential!;

    return async () => {
      const token = await credential.getToken(
        "https://management.azure.com/.default",
      );

      await fetch(
        `https://management.azure.com/${scope}/providers/Microsoft.Authorization/roleAssignments/${roleAssignmentId}?api-version=2022-04-01`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token.token}`,
          },
        },
      );
    };
  }

  private async rollbackCreateResourceGroup(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const subscriptionId = result.rollbackData?.subscriptionId as string;
    const resourceGroupName = result.rollbackData?.resourceGroupName as string;

    if (!subscriptionId || !resourceGroupName) {
      throw new Error(
        "Cannot rollback create-resource-group: missing rollbackData (subscriptionId or resourceGroupName)",
      );
    }

    const credential = this.credential!;

    return async () => {
      const token = await credential.getToken(
        "https://management.azure.com/.default",
      );

      await fetch(
        `https://management.azure.com/subscriptions/${subscriptionId}/resourcegroups/${resourceGroupName}?api-version=2021-04-01`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token.token}`,
          },
        },
      );
    };
  }

  private async rollbackCreateManagedIdentity(
    result: ActionResult,
  ): Promise<UndoFunction> {
    const subscriptionId = result.rollbackData?.subscriptionId as string;
    const resourceGroupName = result.rollbackData?.resourceGroupName as string;
    const identityName = result.rollbackData?.identityName as string;

    if (!subscriptionId || !resourceGroupName || !identityName) {
      throw new Error(
        "Cannot rollback create-managed-identity: missing rollbackData (subscriptionId, resourceGroupName, or identityName)",
      );
    }

    const credential = this.credential!;

    return async () => {
      const token = await credential.getToken(
        "https://management.azure.com/.default",
      );

      await fetch(
        `https://management.azure.com/subscriptions/${subscriptionId}/resourceGroups/${resourceGroupName}/providers/Microsoft.ManagedIdentity/userAssignedIdentities/${identityName}?api-version=2023-01-31`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token.token}`,
          },
        },
      );
    };
  }

  // ── Helpers ────────────────────────────────────────────────────────

  private ensureInitialized(): void {
    if (!this.credential || !this.authClient) {
      throw new Error(
        "AzurePlugin is not initialized. Call initialize() before using the plugin.",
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
    const error = err as Error;
    const message = error.message ?? String(err);

    if (message.includes("401") || message.includes("Unauthorized")) {
      return {
        success: false,
        data: {
          error: "Unauthorized",
          message: `Authentication failed while executing ${action}: ${message}`,
        },
      };
    }

    if (message.includes("403") || message.includes("Forbidden")) {
      return {
        success: false,
        data: {
          error: "Forbidden",
          message: `Insufficient permissions for ${action}: ${message}`,
        },
      };
    }

    if (message.includes("404") || message.includes("Not Found")) {
      return {
        success: false,
        data: {
          error: "NotFound",
          message: `Resource not found while executing ${action}: ${message}`,
        },
      };
    }

    return {
      success: false,
      data: {
        error: "AzureError",
        message: `Error executing ${action}: ${message}`,
      },
    };
  }
}
