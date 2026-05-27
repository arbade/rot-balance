import {
  IAMClient,
  CreateAccessKeyCommand,
  UpdateAccessKeyCommand,
  DeleteAccessKeyCommand,
  ListUsersCommand,
  ListAccessKeysCommand,
  CreateRoleCommand,
  DeleteRoleCommand,
  AttachRolePolicyCommand,
  DetachRolePolicyCommand,
  GetAccountPasswordPolicyCommand,
  ListMFADevicesCommand,
  ListVirtualMFADevicesCommand,
  GetAccountSummaryCommand,
  type AccessKey,
  type AccessKeyMetadata,
} from "@aws-sdk/client-iam";
import {
  STSClient,
  GetCallerIdentityCommand,
  AssumeRoleCommand,
} from "@aws-sdk/client-sts";
import {
  SecretsManagerClient,
  DescribeSecretCommand,
  CreateSecretCommand,
  PutSecretValueCommand,
  GetSecretValueCommand,
  DeleteSecretCommand,
} from "@aws-sdk/client-secrets-manager";
import {
  SSMClient,
  PutParameterCommand,
  GetParameterCommand,
  DeleteParameterCommand,
} from "@aws-sdk/client-ssm";
import {
  LambdaClient,
  InvokeCommand,
} from "@aws-sdk/client-lambda";
import {
  S3Client,
  GetBucketEncryptionCommand,
  GetBucketVersioningCommand,
  GetBucketLifecycleConfigurationCommand,
  GetPublicAccessBlockCommand,
  ListBucketsCommand,
} from "@aws-sdk/client-s3";
import {
  KMSClient,
  ListKeysCommand,
  GetKeyRotationStatusCommand,
  DescribeKeyCommand,
} from "@aws-sdk/client-kms";
import {
  CloudTrailClient,
  GetTrailStatusCommand,
  DescribeTrailsCommand,
} from "@aws-sdk/client-cloudtrail";
import type {
  Plugin,
  PluginConfig,
  ActionDefinition,
  ActionResult,
  UndoFunction,
  DiscoveryResult,
  SanitizedResource,
} from "@rot-balance/core";
import { SecretBox } from "@rot-balance/core";

export class AWSPlugin implements Plugin {
  readonly name = "aws";
  readonly version = "0.1.0";
  readonly description =
    "AWS IAM plugin — manage access keys and discover IAM resources with transactional rollback";

  readonly actions: Record<string, ActionDefinition> = {
    "create-access-key": {
      name: "create-access-key",
      description: "Create a new IAM access key for a user",
      inputSchema: {
        type: "object",
        properties: {
          userName: { type: "string", description: "IAM user name" },
        },
        required: ["userName"],
      },
      outputSchema: {
        type: "object",
        properties: {
          accessKeyId: { type: "string", description: "Public access key ID" },
          secretAccessKey: {
            type: "string",
            description: "Wrapped in SecretBox — never logged or serialized",
          },
        },
      },
      idempotent: false,
      reversible: true,
      dryRunSupported: false,
    },
    "deactivate-access-key": {
      name: "deactivate-access-key",
      description: "Set an IAM access key to Inactive status",
      inputSchema: {
        type: "object",
        properties: {
          userName: { type: "string", description: "IAM user name" },
          accessKeyId: { type: "string", description: "Access key ID to deactivate" },
        },
        required: ["userName", "accessKeyId"],
      },
      outputSchema: {
        type: "object",
        properties: {
          accessKeyId: { type: "string" },
          status: { type: "string" },
        },
      },
      idempotent: true,
      reversible: true,
      dryRunSupported: false,
    },
    "delete-access-key": {
      name: "delete-access-key",
      description: "Permanently delete an IAM access key",
      inputSchema: {
        type: "object",
        properties: {
          userName: { type: "string", description: "IAM user name" },
          accessKeyId: { type: "string", description: "Access key ID to delete" },
        },
        required: ["userName", "accessKeyId"],
      },
      outputSchema: {
        type: "object",
        properties: {
          accessKeyId: { type: "string" },
          deleted: { type: "boolean" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "get-caller-identity": {
      name: "get-caller-identity",
      description: "Verify AWS credentials via STS GetCallerIdentity",
      inputSchema: {
        type: "object",
        properties: {},
      },
      outputSchema: {
        type: "object",
        properties: {
          account: { type: "string" },
          arn: { type: "string" },
          userId: { type: "string" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "assume-role": {
      name: "assume-role",
      description: "Assume an IAM role via STS, returns temporary credentials",
      inputSchema: {
        type: "object",
        properties: {
          roleArn: { type: "string", description: "ARN of the role to assume" },
          sessionName: { type: "string", description: "Session name for the assumed role" },
          durationSeconds: { type: "number", description: "Duration in seconds (optional)" },
        },
        required: ["roleArn", "sessionName"],
      },
      outputSchema: {
        type: "object",
        properties: {
          accessKeyId: { type: "string" },
          secretAccessKey: { type: "string", description: "Wrapped in SecretBox" },
          sessionToken: { type: "string", description: "Wrapped in SecretBox" },
          expiration: { type: "string" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "put-secret": {
      name: "put-secret",
      description: "Create or update a secret in AWS Secrets Manager",
      inputSchema: {
        type: "object",
        properties: {
          secretName: { type: "string", description: "Name of the secret" },
          secretValue: { type: "string", description: "Secret value to store" },
          description: { type: "string", description: "Description of the secret (optional)" },
        },
        required: ["secretName", "secretValue"],
      },
      outputSchema: {
        type: "object",
        properties: {
          arn: { type: "string" },
          name: { type: "string" },
          created: { type: "boolean", description: "True if newly created, false if updated" },
        },
      },
      idempotent: true,
      reversible: true,
      dryRunSupported: false,
    },
    "get-secret": {
      name: "get-secret",
      description: "Retrieve a secret value from AWS Secrets Manager",
      inputSchema: {
        type: "object",
        properties: {
          secretName: { type: "string", description: "Name or ARN of the secret" },
          versionId: { type: "string", description: "Version ID (optional)" },
        },
        required: ["secretName"],
      },
      outputSchema: {
        type: "object",
        properties: {
          name: { type: "string" },
          secretValue: { type: "string", description: "Wrapped in SecretBox" },
          versionId: { type: "string" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "put-parameter": {
      name: "put-parameter",
      description: "Create or update a parameter in AWS SSM Parameter Store",
      inputSchema: {
        type: "object",
        properties: {
          name: { type: "string", description: "Parameter name" },
          value: { type: "string", description: "Parameter value" },
          type: { type: "string", enum: ["String", "SecureString"], description: "Parameter type" },
          overwrite: { type: "boolean", description: "Whether to overwrite existing parameter" },
        },
        required: ["name", "value", "type", "overwrite"],
      },
      outputSchema: {
        type: "object",
        properties: {
          version: { type: "number" },
          created: { type: "boolean", description: "True if newly created (version 1)" },
        },
      },
      idempotent: true,
      reversible: true,
      dryRunSupported: false,
    },
    "get-parameter": {
      name: "get-parameter",
      description: "Retrieve a parameter from AWS SSM Parameter Store",
      inputSchema: {
        type: "object",
        properties: {
          name: { type: "string", description: "Parameter name" },
          withDecryption: { type: "boolean", description: "Whether to decrypt SecureString parameters" },
        },
        required: ["name", "withDecryption"],
      },
      outputSchema: {
        type: "object",
        properties: {
          name: { type: "string" },
          value: { type: "string" },
          type: { type: "string" },
          version: { type: "number" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "create-iam-role": {
      name: "create-iam-role",
      description: "Create a new IAM role",
      inputSchema: {
        type: "object",
        properties: {
          roleName: { type: "string", description: "Name of the IAM role" },
          assumeRolePolicyDocument: { type: "string", description: "Trust policy JSON" },
          description: { type: "string", description: "Description (optional)" },
          path: { type: "string", description: "Path for the role (optional)" },
        },
        required: ["roleName", "assumeRolePolicyDocument"],
      },
      outputSchema: {
        type: "object",
        properties: {
          roleName: { type: "string" },
          arn: { type: "string" },
          roleId: { type: "string" },
        },
      },
      idempotent: false,
      reversible: true,
      dryRunSupported: false,
    },
    "attach-role-policy": {
      name: "attach-role-policy",
      description: "Attach a managed policy to an IAM role",
      inputSchema: {
        type: "object",
        properties: {
          roleName: { type: "string", description: "Name of the IAM role" },
          policyArn: { type: "string", description: "ARN of the managed policy to attach" },
        },
        required: ["roleName", "policyArn"],
      },
      outputSchema: {
        type: "object",
        properties: {
          roleName: { type: "string" },
          policyArn: { type: "string" },
          attached: { type: "boolean" },
        },
      },
      idempotent: true,
      reversible: true,
      dryRunSupported: false,
    },
    "invoke-lambda": {
      name: "invoke-lambda",
      description: "Invoke an AWS Lambda function",
      inputSchema: {
        type: "object",
        properties: {
          functionName: { type: "string", description: "Lambda function name or ARN" },
          payload: { type: "string", description: "JSON payload (optional)" },
          invocationType: {
            type: "string",
            enum: ["RequestResponse", "Event"],
            description: "Invocation type",
          },
        },
        required: ["functionName", "invocationType"],
      },
      outputSchema: {
        type: "object",
        properties: {
          statusCode: { type: "number" },
          payload: { type: "string" },
          functionError: { type: "string" },
        },
      },
      idempotent: false,
      reversible: false,
      dryRunSupported: false,
    },
    "check-s3-encryption": {
      name: "check-s3-encryption",
      description: "Check all S3 buckets for default encryption and public access settings",
      inputSchema: { type: "object", properties: {}, required: [] },
      outputSchema: {
        type: "object",
        properties: {
          buckets: { type: "array" },
          allEncrypted: { type: "boolean" },
          publicBuckets: { type: "array" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "check-cloudtrail": {
      name: "check-cloudtrail",
      description: "Check CloudTrail is enabled and logging in all regions",
      inputSchema: { type: "object", properties: {}, required: [] },
      outputSchema: {
        type: "object",
        properties: {
          trails: { type: "array" },
          allRegionsCovered: { type: "boolean" },
          isLogging: { type: "boolean" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "check-kms-rotation": {
      name: "check-kms-rotation",
      description: "Check KMS key rotation status for all customer-managed keys",
      inputSchema: { type: "object", properties: {}, required: [] },
      outputSchema: {
        type: "object",
        properties: {
          keys: { type: "array" },
          allRotating: { type: "boolean" },
          nonRotatingKeys: { type: "array" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "check-iam-password-policy": {
      name: "check-iam-password-policy",
      description: "Check IAM account password policy meets security standards",
      inputSchema: { type: "object", properties: {}, required: [] },
      outputSchema: {
        type: "object",
        properties: {
          exists: { type: "boolean" },
          minLength: { type: "number" },
          requireSymbols: { type: "boolean" },
          requireNumbers: { type: "boolean" },
          requireUppercase: { type: "boolean" },
          requireLowercase: { type: "boolean" },
          maxAge: { type: "number" },
          compliant: { type: "boolean" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "check-mfa-enforcement": {
      name: "check-mfa-enforcement",
      description: "Check MFA enforcement across IAM users",
      inputSchema: { type: "object", properties: {}, required: [] },
      outputSchema: {
        type: "object",
        properties: {
          totalUsers: { type: "number" },
          usersWithMFA: { type: "number" },
          usersWithoutMFA: { type: "array" },
          mfaCoverage: { type: "number" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "check-access-key-age": {
      name: "check-access-key-age",
      description: "Check age of all IAM access keys and flag those older than threshold",
      inputSchema: {
        type: "object",
        properties: {
          maxAgeDays: { type: "number", description: "Maximum key age in days (default 90)" },
        },
      },
      outputSchema: {
        type: "object",
        properties: {
          keys: { type: "array" },
          staleKeys: { type: "array" },
          oldestKeyDays: { type: "number" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "security-posture-scan": {
      name: "security-posture-scan",
      description: "Run all security posture checks and return a combined GDPR Art. 32 compliance report",
      inputSchema: { type: "object", properties: {}, required: [] },
      outputSchema: {
        type: "object",
        properties: {
          overallScore: { type: "number" },
          checks: { type: "object" },
          findings: { type: "array" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
  };

  private iamClient: IAMClient | null = null;
  private stsClient: STSClient | null = null;
  private secretsManagerClient: SecretsManagerClient | null = null;
  private ssmClient: SSMClient | null = null;
  private lambdaClient: LambdaClient | null = null;
  private s3Client: S3Client | null = null;
  private kmsClient: KMSClient | null = null;
  private cloudTrailClient: CloudTrailClient | null = null;

  async initialize(config: PluginConfig): Promise<void> {
    const clientConfig: Record<string, unknown> = {};

    if (config.credentials?.accessKeyId && config.credentials?.secretAccessKey) {
      clientConfig.credentials = {
        accessKeyId: config.credentials.accessKeyId,
        secretAccessKey: config.credentials.secretAccessKey,
      };
    }

    if (config.options?.region) {
      clientConfig.region = config.options.region as string;
    }

    this.iamClient = new IAMClient(clientConfig);
    this.stsClient = new STSClient(clientConfig);
    this.secretsManagerClient = new SecretsManagerClient(clientConfig);
    this.ssmClient = new SSMClient(clientConfig);
    this.lambdaClient = new LambdaClient(clientConfig);
    this.s3Client = new S3Client(clientConfig);
    this.kmsClient = new KMSClient(clientConfig);
    this.cloudTrailClient = new CloudTrailClient(clientConfig);
  }

  async execute(
    action: string,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    this.ensureInitialized();

    switch (action) {
      case "create-access-key":
        return this.createAccessKey(params);
      case "deactivate-access-key":
        return this.deactivateAccessKey(params);
      case "delete-access-key":
        return this.deleteAccessKey(params);
      case "get-caller-identity":
        return this.getCallerIdentity();
      case "assume-role":
        return this.assumeRole(params);
      case "put-secret":
        return this.putSecret(params);
      case "get-secret":
        return this.getSecret(params);
      case "put-parameter":
        return this.putParameter(params);
      case "get-parameter":
        return this.getParameter(params);
      case "create-iam-role":
        return this.createIamRole(params);
      case "attach-role-policy":
        return this.attachRolePolicy(params);
      case "invoke-lambda":
        return this.invokeLambda(params);
      case "check-s3-encryption":
        return this.checkS3Encryption();
      case "check-cloudtrail":
        return this.checkCloudTrail();
      case "check-kms-rotation":
        return this.checkKmsRotation();
      case "check-iam-password-policy":
        return this.checkIamPasswordPolicy();
      case "check-mfa-enforcement":
        return this.checkMfaEnforcement();
      case "check-access-key-age":
        return this.checkAccessKeyAge(params);
      case "security-posture-scan":
        return this.securityPostureScan();
      default:
        throw new Error(`Unknown action: ${action}`);
    }
  }

  async rollback(
    action: string,
    params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    this.ensureInitialized();

    switch (action) {
      case "create-access-key":
        return this.rollbackCreateAccessKey(params, result);
      case "deactivate-access-key":
        return this.rollbackDeactivateAccessKey(params, result);
      case "delete-access-key":
        throw new Error(
          "Action 'delete-access-key' is not reversible — cannot rollback a permanent deletion",
        );
      case "get-caller-identity":
        throw new Error(
          "Action 'get-caller-identity' is not reversible — read-only operation",
        );
      case "assume-role":
        throw new Error(
          "Action 'assume-role' is not reversible — temporary credentials expire on their own",
        );
      case "put-secret":
        return this.rollbackPutSecret(params, result);
      case "get-secret":
        throw new Error(
          "Action 'get-secret' is not reversible — read-only operation",
        );
      case "put-parameter":
        return this.rollbackPutParameter(params, result);
      case "get-parameter":
        throw new Error(
          "Action 'get-parameter' is not reversible — read-only operation",
        );
      case "create-iam-role":
        return this.rollbackCreateIamRole(params, result);
      case "attach-role-policy":
        return this.rollbackAttachRolePolicy(params, result);
      case "invoke-lambda":
        throw new Error(
          "Action 'invoke-lambda' is not reversible — function execution cannot be undone",
        );
      case "check-s3-encryption":
      case "check-cloudtrail":
      case "check-kms-rotation":
      case "check-iam-password-policy":
      case "check-mfa-enforcement":
      case "check-access-key-age":
      case "security-posture-scan":
        throw new Error(
          `Action '${action}' is not reversible — read-only security scan`,
        );
      default:
        throw new Error(`Unknown action: ${action}`);
    }
  }

  async discover(config: PluginConfig): Promise<DiscoveryResult> {
    // Re-initialize if config is provided, otherwise use existing clients
    if (config.credentials || config.options) {
      await this.initialize(config);
    }
    this.ensureInitialized();

    const resources: SanitizedResource[] = [];

    try {
      let marker: string | undefined;
      do {
        const listUsersResponse = await this.iamClient!.send(
          new ListUsersCommand({ Marker: marker, MaxItems: 100 }),
        );

        const users = listUsersResponse.Users ?? [];

        for (const user of users) {
          const userName = user.UserName ?? "unknown";
          const userId = user.UserId ?? "unknown";

          // Add the user as a resource
          resources.push({
            id: userId,
            type: "iam-user",
            name: userName,
            metadata: {
              arn: user.Arn ?? "",
              createDate: user.CreateDate?.toISOString() ?? "",
            },
          });

          // List access keys for this user — public metadata only
          try {
            const keysResponse = await this.iamClient!.send(
              new ListAccessKeysCommand({ UserName: userName }),
            );

            for (const key of keysResponse.AccessKeyMetadata ?? []) {
              resources.push({
                id: key.AccessKeyId ?? "unknown",
                type: "iam-access-key",
                name: `${userName}/${key.AccessKeyId ?? "unknown"}`,
                metadata: {
                  userName,
                  status: key.Status ?? "unknown",
                  createDate: key.CreateDate?.toISOString() ?? "",
                },
              });
            }
          } catch (err) {
            // If we can't list keys for a user, continue with others
            this.handleAWSError(err, `listing access keys for user ${userName}`);
          }
        }

        marker = listUsersResponse.IsTruncated ? listUsersResponse.Marker : undefined;
      } while (marker);
    } catch (err) {
      this.handleAWSError(err, "discovering IAM resources");
    }

    return {
      provider: "aws",
      resources,
      scannedAt: new Date(),
    };
  }

  async destroy(): Promise<void> {
    this.iamClient?.destroy();
    this.stsClient?.destroy();
    this.secretsManagerClient?.destroy();
    this.ssmClient?.destroy();
    this.lambdaClient?.destroy();
    this.s3Client?.destroy();
    this.kmsClient?.destroy();
    this.cloudTrailClient?.destroy();
    this.iamClient = null;
    this.stsClient = null;
    this.secretsManagerClient = null;
    this.ssmClient = null;
    this.lambdaClient = null;
    this.s3Client = null;
    this.kmsClient = null;
    this.cloudTrailClient = null;
  }

  // ── Private action implementations ──────────────────────────────

  private async createAccessKey(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const userName = this.requireString(params, "userName");

    try {
      const response = await this.iamClient!.send(
        new CreateAccessKeyCommand({ UserName: userName }),
      );

      const accessKey: AccessKey | undefined = response.AccessKey;
      if (!accessKey) {
        throw new Error("AWS returned no AccessKey in the response");
      }

      const accessKeyId = accessKey.AccessKeyId!;
      // Wrap the secret in SecretBox — it will never be logged or serialized
      const secretAccessKey = new SecretBox(accessKey.SecretAccessKey!);

      return {
        success: true,
        data: {
          accessKeyId,
          secretAccessKey,
        },
        rollbackData: {
          accessKeyId,
          userName,
        },
        metadata: {
          createdAt: accessKey.CreateDate?.toISOString(),
          status: accessKey.Status,
        },
      };
    } catch (err) {
      return this.errorResult(err, "create-access-key");
    }
  }

  private async deactivateAccessKey(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const userName = this.requireString(params, "userName");
    const accessKeyId = this.requireString(params, "accessKeyId");

    try {
      await this.iamClient!.send(
        new UpdateAccessKeyCommand({
          UserName: userName,
          AccessKeyId: accessKeyId,
          Status: "Inactive",
        }),
      );

      return {
        success: true,
        data: {
          accessKeyId,
          status: "Inactive",
        },
        rollbackData: {
          accessKeyId,
          userName,
        },
      };
    } catch (err) {
      return this.errorResult(err, "deactivate-access-key");
    }
  }

  private async deleteAccessKey(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const userName = this.requireString(params, "userName");
    const accessKeyId = this.requireString(params, "accessKeyId");

    try {
      await this.iamClient!.send(
        new DeleteAccessKeyCommand({
          UserName: userName,
          AccessKeyId: accessKeyId,
        }),
      );

      return {
        success: true,
        data: {
          accessKeyId,
          deleted: true,
        },
      };
    } catch (err) {
      return this.errorResult(err, "delete-access-key");
    }
  }

  private async getCallerIdentity(): Promise<ActionResult> {
    try {
      const response = await this.stsClient!.send(
        new GetCallerIdentityCommand({}),
      );

      return {
        success: true,
        data: {
          account: response.Account ?? "",
          arn: response.Arn ?? "",
          userId: response.UserId ?? "",
        },
      };
    } catch (err) {
      return this.errorResult(err, "get-caller-identity");
    }
  }

  private async assumeRole(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const roleArn = this.requireString(params, "roleArn");
    const sessionName = this.requireString(params, "sessionName");
    const durationSeconds = params.durationSeconds as number | undefined;

    try {
      const input: Record<string, unknown> = {
        RoleArn: roleArn,
        RoleSessionName: sessionName,
      };
      if (durationSeconds !== undefined) {
        input.DurationSeconds = durationSeconds;
      }

      const response = await this.stsClient!.send(
        new AssumeRoleCommand(input as any),
      );

      const credentials = response.Credentials;
      if (!credentials) {
        throw new Error("AWS returned no Credentials in the AssumeRole response");
      }

      return {
        success: true,
        data: {
          accessKeyId: credentials.AccessKeyId ?? "",
          secretAccessKey: new SecretBox(credentials.SecretAccessKey ?? ""),
          sessionToken: new SecretBox(credentials.SessionToken ?? ""),
          expiration: credentials.Expiration?.toISOString() ?? "",
        },
      };
    } catch (err) {
      return this.errorResult(err, "assume-role");
    }
  }

  private async putSecret(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const secretName = this.requireString(params, "secretName");
    const secretValue = this.requireString(params, "secretValue");
    const description = params.description as string | undefined;

    try {
      // Check if the secret already exists
      let secretExists = false;
      try {
        await this.secretsManagerClient!.send(
          new DescribeSecretCommand({ SecretId: secretName }),
        );
        secretExists = true;
      } catch (describeErr) {
        const descError = describeErr as Error & { name?: string };
        if (descError.name !== "ResourceNotFoundException") {
          throw describeErr;
        }
        // Secret does not exist — we will create it
      }

      let arn: string;
      let name: string;

      if (secretExists) {
        // Update existing secret
        const response = await this.secretsManagerClient!.send(
          new PutSecretValueCommand({
            SecretId: secretName,
            SecretString: secretValue,
          }),
        );
        arn = response.ARN ?? "";
        name = response.Name ?? secretName;
      } else {
        // Create new secret
        const createInput: Record<string, unknown> = {
          Name: secretName,
          SecretString: secretValue,
        };
        if (description !== undefined) {
          createInput.Description = description;
        }
        const response = await this.secretsManagerClient!.send(
          new CreateSecretCommand(createInput as any),
        );
        arn = response.ARN ?? "";
        name = response.Name ?? secretName;
      }

      return {
        success: true,
        data: {
          arn,
          name,
          created: !secretExists,
        },
        rollbackData: {
          secretName,
          wasNew: !secretExists,
        },
      };
    } catch (err) {
      return this.errorResult(err, "put-secret");
    }
  }

  private async getSecret(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const secretName = this.requireString(params, "secretName");
    const versionId = params.versionId as string | undefined;

    try {
      const input: Record<string, unknown> = { SecretId: secretName };
      if (versionId !== undefined) {
        input.VersionId = versionId;
      }

      const response = await this.secretsManagerClient!.send(
        new GetSecretValueCommand(input as any),
      );

      return {
        success: true,
        data: {
          name: response.Name ?? secretName,
          secretValue: new SecretBox(response.SecretString ?? ""),
          versionId: response.VersionId ?? "",
        },
      };
    } catch (err) {
      return this.errorResult(err, "get-secret");
    }
  }

  private async putParameter(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const name = this.requireString(params, "name");
    const value = this.requireString(params, "value");
    const type = this.requireString(params, "type");
    const overwrite = params.overwrite as boolean;

    if (type !== "String" && type !== "SecureString") {
      throw new Error(`Invalid parameter type: ${type}. Must be "String" or "SecureString"`);
    }

    try {
      const response = await this.ssmClient!.send(
        new PutParameterCommand({
          Name: name,
          Value: value,
          Type: type,
          Overwrite: overwrite,
        }),
      );

      const version = response.Version ?? 1;
      const created = version === 1;

      return {
        success: true,
        data: {
          version,
          created,
        },
        rollbackData: {
          parameterName: name,
          wasNew: created,
        },
      };
    } catch (err) {
      return this.errorResult(err, "put-parameter");
    }
  }

  private async getParameter(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const name = this.requireString(params, "name");
    const withDecryption = params.withDecryption as boolean;

    try {
      const response = await this.ssmClient!.send(
        new GetParameterCommand({
          Name: name,
          WithDecryption: withDecryption,
        }),
      );

      const parameter = response.Parameter;
      if (!parameter) {
        throw new Error("AWS returned no Parameter in the response");
      }

      return {
        success: true,
        data: {
          name: parameter.Name ?? name,
          value: withDecryption
            ? new SecretBox(parameter.Value ?? "")
            : (parameter.Value ?? ""),
          type: parameter.Type ?? "",
          version: parameter.Version ?? 0,
        },
      };
    } catch (err) {
      return this.errorResult(err, "get-parameter");
    }
  }

  private async createIamRole(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const roleName = this.requireString(params, "roleName");
    const assumeRolePolicyDocument = this.requireString(params, "assumeRolePolicyDocument");
    const description = params.description as string | undefined;
    const path = params.path as string | undefined;

    try {
      const input: Record<string, unknown> = {
        RoleName: roleName,
        AssumeRolePolicyDocument: assumeRolePolicyDocument,
      };
      if (description !== undefined) {
        input.Description = description;
      }
      if (path !== undefined) {
        input.Path = path;
      }

      const response = await this.iamClient!.send(
        new CreateRoleCommand(input as any),
      );

      const role = response.Role;
      if (!role) {
        throw new Error("AWS returned no Role in the response");
      }

      return {
        success: true,
        data: {
          roleName: role.RoleName ?? roleName,
          arn: role.Arn ?? "",
          roleId: role.RoleId ?? "",
        },
        rollbackData: {
          roleName,
        },
      };
    } catch (err) {
      return this.errorResult(err, "create-iam-role");
    }
  }

  private async attachRolePolicy(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const roleName = this.requireString(params, "roleName");
    const policyArn = this.requireString(params, "policyArn");

    try {
      await this.iamClient!.send(
        new AttachRolePolicyCommand({
          RoleName: roleName,
          PolicyArn: policyArn,
        }),
      );

      return {
        success: true,
        data: {
          roleName,
          policyArn,
          attached: true,
        },
        rollbackData: {
          roleName,
          policyArn,
        },
      };
    } catch (err) {
      return this.errorResult(err, "attach-role-policy");
    }
  }

  private async invokeLambda(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const functionName = this.requireString(params, "functionName");
    const payload = params.payload as string | undefined;
    const invocationType = this.requireString(params, "invocationType");

    if (invocationType !== "RequestResponse" && invocationType !== "Event") {
      throw new Error(
        `Invalid invocationType: ${invocationType}. Must be "RequestResponse" or "Event"`,
      );
    }

    try {
      const input: Record<string, unknown> = {
        FunctionName: functionName,
        InvocationType: invocationType,
      };
      if (payload !== undefined) {
        input.Payload = new TextEncoder().encode(payload);
      }

      const response = await this.lambdaClient!.send(
        new InvokeCommand(input as any),
      );

      let responsePayload = "";
      if (response.Payload) {
        responsePayload = new TextDecoder().decode(response.Payload);
      }

      return {
        success: true,
        data: {
          statusCode: response.StatusCode ?? 0,
          payload: responsePayload,
          functionError: response.FunctionError ?? "",
        },
      };
    } catch (err) {
      return this.errorResult(err, "invoke-lambda");
    }
  }

  // ── Security posture scan implementations ───────────────────────

  private async checkS3Encryption(): Promise<ActionResult> {
    try {
      const listResponse = await this.s3Client!.send(new ListBucketsCommand({}));
      const bucketNames = (listResponse.Buckets ?? []).map((b) => b.Name!).filter(Boolean);

      const buckets: Array<{
        name: string;
        encrypted: boolean;
        algorithm?: string;
        publicAccessBlocked: boolean;
        versioning: boolean;
        lifecycleRules: number;
      }> = [];
      const publicBuckets: string[] = [];

      for (const name of bucketNames) {
        let encrypted = false;
        let algorithm: string | undefined;
        let publicAccessBlocked = true;
        let versioning = false;
        let lifecycleRules = 0;

        try {
          const encResp = await this.s3Client!.send(
            new GetBucketEncryptionCommand({ Bucket: name }),
          );
          const rules = encResp.ServerSideEncryptionConfiguration?.Rules ?? [];
          if (rules.length > 0) {
            encrypted = true;
            algorithm = rules[0].ApplyServerSideEncryptionByDefault?.SSEAlgorithm;
          }
        } catch (e) {
          const err = e as Error & { name?: string };
          if (err.name !== "ServerSideEncryptionConfigurationNotFoundError") {
            encrypted = false;
          }
        }

        try {
          const pubResp = await this.s3Client!.send(
            new GetPublicAccessBlockCommand({ Bucket: name }),
          );
          const cfg = pubResp.PublicAccessBlockConfiguration;
          publicAccessBlocked = !!(
            cfg?.BlockPublicAcls &&
            cfg?.BlockPublicPolicy &&
            cfg?.IgnorePublicAcls &&
            cfg?.RestrictPublicBuckets
          );
        } catch {
          publicAccessBlocked = false;
        }

        if (!publicAccessBlocked) {
          publicBuckets.push(name);
        }

        try {
          const verResp = await this.s3Client!.send(
            new GetBucketVersioningCommand({ Bucket: name }),
          );
          versioning = verResp.Status === "Enabled";
        } catch {
          versioning = false;
        }

        try {
          const lcResp = await this.s3Client!.send(
            new GetBucketLifecycleConfigurationCommand({ Bucket: name }),
          );
          lifecycleRules = lcResp.Rules?.length ?? 0;
        } catch {
          lifecycleRules = 0;
        }

        buckets.push({ name, encrypted, algorithm, publicAccessBlocked, versioning, lifecycleRules });
      }

      const allEncrypted = buckets.length > 0 && buckets.every((b) => b.encrypted);

      return {
        success: true,
        data: {
          buckets,
          totalBuckets: buckets.length,
          allEncrypted,
          publicBuckets,
          findings: [
            ...(!allEncrypted
              ? buckets.filter((b) => !b.encrypted).map((b) => ({
                  severity: "critical",
                  check: "ES-001",
                  message: `S3 bucket "${b.name}" has no default encryption`,
                }))
              : []),
            ...publicBuckets.map((b) => ({
              severity: "critical",
              check: "ES-004",
              message: `S3 bucket "${b}" has public access not fully blocked`,
            })),
            ...buckets.filter((b) => !b.versioning).map((b) => ({
              severity: "high",
              check: "ES-009",
              message: `S3 bucket "${b.name}" has versioning disabled`,
            })),
          ],
        },
      };
    } catch (err) {
      return this.errorResult(err, "check-s3-encryption");
    }
  }

  private async checkCloudTrail(): Promise<ActionResult> {
    try {
      const descResp = await this.cloudTrailClient!.send(new DescribeTrailsCommand({}));
      const trails = descResp.trailList ?? [];

      const trailDetails: Array<{
        name: string;
        isMultiRegion: boolean;
        isLogging: boolean;
        hasLogFileValidation: boolean;
        s3BucketName?: string;
      }> = [];

      for (const trail of trails) {
        let isLogging = false;
        try {
          const statusResp = await this.cloudTrailClient!.send(
            new GetTrailStatusCommand({ Name: trail.TrailARN }),
          );
          isLogging = statusResp.IsLogging ?? false;
        } catch {
          isLogging = false;
        }

        trailDetails.push({
          name: trail.Name ?? "unknown",
          isMultiRegion: trail.IsMultiRegionTrail ?? false,
          isLogging,
          hasLogFileValidation: trail.LogFileValidationEnabled ?? false,
          s3BucketName: trail.S3BucketName,
        });
      }

      const allRegionsCovered = trailDetails.some((t) => t.isMultiRegion && t.isLogging);
      const allLogging = trailDetails.length > 0 && trailDetails.every((t) => t.isLogging);

      return {
        success: true,
        data: {
          trails: trailDetails,
          totalTrails: trailDetails.length,
          allRegionsCovered,
          isLogging: allLogging,
          findings: [
            ...(trailDetails.length === 0
              ? [{ severity: "critical", check: "ES-006", message: "No CloudTrail trails configured" }]
              : []),
            ...(!allRegionsCovered
              ? [{ severity: "critical", check: "ES-006", message: "No multi-region CloudTrail trail is actively logging" }]
              : []),
            ...trailDetails.filter((t) => !t.isLogging).map((t) => ({
              severity: "critical",
              check: "ES-006",
              message: `CloudTrail "${t.name}" is not logging`,
            })),
            ...trailDetails.filter((t) => !t.hasLogFileValidation).map((t) => ({
              severity: "high",
              check: "ES-006",
              message: `CloudTrail "${t.name}" has log file validation disabled`,
            })),
          ],
        },
      };
    } catch (err) {
      return this.errorResult(err, "check-cloudtrail");
    }
  }

  private async checkKmsRotation(): Promise<ActionResult> {
    try {
      const listResp = await this.kmsClient!.send(new ListKeysCommand({ Limit: 100 }));
      const keyEntries = listResp.Keys ?? [];

      const keys: Array<{
        keyId: string;
        keyArn: string;
        rotationEnabled: boolean;
        keyState: string;
        keyManager: string;
        description: string;
      }> = [];
      const nonRotatingKeys: string[] = [];

      for (const entry of keyEntries) {
        const keyId = entry.KeyId!;
        try {
          const descResp = await this.kmsClient!.send(
            new DescribeKeyCommand({ KeyId: keyId }),
          );
          const meta = descResp.KeyMetadata!;
          const keyManager = meta.KeyManager ?? "CUSTOMER";
          const keyState = meta.KeyState ?? "Unknown";

          if (keyManager !== "CUSTOMER" || keyState !== "Enabled") {
            continue;
          }

          let rotationEnabled = false;
          try {
            const rotResp = await this.kmsClient!.send(
              new GetKeyRotationStatusCommand({ KeyId: keyId }),
            );
            rotationEnabled = rotResp.KeyRotationEnabled ?? false;
          } catch {
            rotationEnabled = false;
          }

          if (!rotationEnabled) {
            nonRotatingKeys.push(keyId);
          }

          keys.push({
            keyId,
            keyArn: meta.Arn ?? "",
            rotationEnabled,
            keyState,
            keyManager,
            description: meta.Description ?? "",
          });
        } catch {
          continue;
        }
      }

      const allRotating = keys.length > 0 && nonRotatingKeys.length === 0;

      return {
        success: true,
        data: {
          keys,
          totalKeys: keys.length,
          allRotating,
          nonRotatingKeys,
          findings: nonRotatingKeys.map((k) => ({
            severity: "high",
            check: "ES-005",
            message: `KMS key "${k}" does not have automatic rotation enabled`,
          })),
        },
      };
    } catch (err) {
      return this.errorResult(err, "check-kms-rotation");
    }
  }

  private async checkIamPasswordPolicy(): Promise<ActionResult> {
    try {
      const response = await this.iamClient!.send(new GetAccountPasswordPolicyCommand({}));
      const policy = response.PasswordPolicy!;

      const minLength = policy.MinimumPasswordLength ?? 0;
      const requireSymbols = policy.RequireSymbols ?? false;
      const requireNumbers = policy.RequireNumbers ?? false;
      const requireUppercase = policy.RequireUppercaseCharacters ?? false;
      const requireLowercase = policy.RequireLowercaseCharacters ?? false;
      const maxAge = policy.MaxPasswordAge ?? 0;
      const preventReuse = policy.PasswordReusePrevention ?? 0;

      const compliant =
        minLength >= 14 &&
        requireSymbols &&
        requireNumbers &&
        requireUppercase &&
        requireLowercase &&
        maxAge > 0 &&
        maxAge <= 90;

      const findings: Array<{ severity: string; check: string; message: string }> = [];
      if (minLength < 14) {
        findings.push({ severity: "high", check: "ES-004", message: `Password minimum length is ${minLength}, should be ≥14` });
      }
      if (!requireSymbols || !requireNumbers || !requireUppercase || !requireLowercase) {
        findings.push({ severity: "high", check: "ES-004", message: "Password policy does not require all character types" });
      }
      if (maxAge === 0 || maxAge > 90) {
        findings.push({ severity: "high", check: "ES-005", message: `Password max age is ${maxAge || "unlimited"} days, should be ≤90` });
      }
      if (preventReuse < 12) {
        findings.push({ severity: "medium", check: "ES-004", message: `Password reuse prevention is ${preventReuse}, should be ≥12` });
      }

      return {
        success: true,
        data: {
          exists: true,
          minLength,
          requireSymbols,
          requireNumbers,
          requireUppercase,
          requireLowercase,
          maxAge,
          preventReuse,
          compliant,
          findings,
        },
      };
    } catch (err) {
      const error = err as Error & { name?: string };
      if (error.name === "NoSuchEntityException") {
        return {
          success: true,
          data: {
            exists: false,
            compliant: false,
            findings: [
              { severity: "critical", check: "ES-004", message: "No IAM password policy configured" },
            ],
          },
        };
      }
      return this.errorResult(err, "check-iam-password-policy");
    }
  }

  private async checkMfaEnforcement(): Promise<ActionResult> {
    try {
      const users: Array<{ userName: string; hasMFA: boolean }> = [];
      const usersWithoutMFA: string[] = [];

      let marker: string | undefined;
      do {
        const listResp = await this.iamClient!.send(
          new ListUsersCommand({ Marker: marker, MaxItems: 100 }),
        );
        for (const user of listResp.Users ?? []) {
          const userName = user.UserName!;
          let hasMFA = false;
          try {
            const mfaResp = await this.iamClient!.send(
              new ListMFADevicesCommand({ UserName: userName }),
            );
            hasMFA = (mfaResp.MFADevices ?? []).length > 0;
          } catch {
            hasMFA = false;
          }
          users.push({ userName, hasMFA });
          if (!hasMFA) {
            usersWithoutMFA.push(userName);
          }
        }
        marker = listResp.IsTruncated ? listResp.Marker : undefined;
      } while (marker);

      const totalUsers = users.length;
      const usersWithMFA = totalUsers - usersWithoutMFA.length;
      const mfaCoverage = totalUsers > 0 ? (usersWithMFA / totalUsers) * 100 : 0;

      return {
        success: true,
        data: {
          totalUsers,
          usersWithMFA,
          usersWithoutMFA,
          mfaCoverage: Math.round(mfaCoverage * 100) / 100,
          findings: usersWithoutMFA.map((u) => ({
            severity: "critical",
            check: "ES-004",
            message: `IAM user "${u}" has no MFA device configured`,
          })),
        },
      };
    } catch (err) {
      return this.errorResult(err, "check-mfa-enforcement");
    }
  }

  private async checkAccessKeyAge(params: Record<string, unknown>): Promise<ActionResult> {
    const maxAgeDays = (params.maxAgeDays as number) || 90;
    const now = Date.now();

    try {
      const allKeys: Array<{
        userName: string;
        accessKeyId: string;
        status: string;
        ageDays: number;
        stale: boolean;
      }> = [];
      const staleKeys: string[] = [];

      let marker: string | undefined;
      do {
        const listResp = await this.iamClient!.send(
          new ListUsersCommand({ Marker: marker, MaxItems: 100 }),
        );
        for (const user of listResp.Users ?? []) {
          const userName = user.UserName!;
          try {
            const keysResp = await this.iamClient!.send(
              new ListAccessKeysCommand({ UserName: userName }),
            );
            for (const key of keysResp.AccessKeyMetadata ?? []) {
              const createDate = key.CreateDate?.getTime() ?? now;
              const ageDays = Math.floor((now - createDate) / (1000 * 60 * 60 * 24));
              const stale = ageDays > maxAgeDays;
              const accessKeyId = key.AccessKeyId ?? "unknown";

              allKeys.push({
                userName,
                accessKeyId,
                status: key.Status ?? "unknown",
                ageDays,
                stale,
              });

              if (stale) {
                staleKeys.push(`${userName}/${accessKeyId}`);
              }
            }
          } catch {
            continue;
          }
        }
        marker = listResp.IsTruncated ? listResp.Marker : undefined;
      } while (marker);

      const oldestKeyDays = allKeys.length > 0
        ? Math.max(...allKeys.map((k) => k.ageDays))
        : 0;

      return {
        success: true,
        data: {
          keys: allKeys,
          totalKeys: allKeys.length,
          staleKeys,
          oldestKeyDays,
          maxAgeDays,
          findings: allKeys
            .filter((k) => k.stale)
            .map((k) => ({
              severity: k.ageDays > maxAgeDays * 2 ? "critical" : "high",
              check: "ES-005",
              message: `Access key "${k.accessKeyId}" for user "${k.userName}" is ${k.ageDays} days old (max: ${maxAgeDays})`,
            })),
        },
      };
    } catch (err) {
      return this.errorResult(err, "check-access-key-age");
    }
  }

  private async securityPostureScan(): Promise<ActionResult> {
    const checkResults: Record<string, ActionResult> = {};
    const allFindings: Array<{ severity: string; check: string; message: string }> = [];

    const checks = [
      { name: "s3Encryption", fn: () => this.checkS3Encryption() },
      { name: "cloudTrail", fn: () => this.checkCloudTrail() },
      { name: "kmsRotation", fn: () => this.checkKmsRotation() },
      { name: "passwordPolicy", fn: () => this.checkIamPasswordPolicy() },
      { name: "mfaEnforcement", fn: () => this.checkMfaEnforcement() },
      { name: "accessKeyAge", fn: () => this.checkAccessKeyAge({}) },
    ];

    for (const check of checks) {
      try {
        const result = await check.fn();
        checkResults[check.name] = result;
        if (result.success && result.data?.findings) {
          allFindings.push(
            ...(result.data.findings as Array<{ severity: string; check: string; message: string }>),
          );
        }
      } catch (err) {
        checkResults[check.name] = {
          success: false,
          data: { error: String(err) },
        };
      }
    }

    const criticalCount = allFindings.filter((f) => f.severity === "critical").length;
    const highCount = allFindings.filter((f) => f.severity === "high").length;
    const mediumCount = allFindings.filter((f) => f.severity === "medium").length;

    const maxPenalty = allFindings.length * 10;
    const actualPenalty =
      criticalCount * 10 + highCount * 5 + mediumCount * 2;
    const overallScore = maxPenalty > 0
      ? Math.max(0, Math.round(((maxPenalty - actualPenalty) / maxPenalty) * 100))
      : 100;

    return {
      success: true,
      data: {
        overallScore,
        grade:
          overallScore >= 90 ? "A" :
          overallScore >= 75 ? "B" :
          overallScore >= 60 ? "C" :
          overallScore >= 40 ? "D" : "F",
        summary: {
          critical: criticalCount,
          high: highCount,
          medium: mediumCount,
          total: allFindings.length,
        },
        checks: checkResults,
        findings: allFindings,
      },
    };
  }

  // ── Rollback implementations ────────────────────────────────────

  private async rollbackCreateAccessKey(
    _params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    const accessKeyId = result.rollbackData?.accessKeyId as string;
    const userName = result.rollbackData?.userName as string;

    if (!accessKeyId || !userName) {
      throw new Error(
        "Cannot rollback create-access-key: missing rollbackData (accessKeyId or userName)",
      );
    }

    const client = this.iamClient!;

    return async () => {
      await client.send(
        new DeleteAccessKeyCommand({
          UserName: userName,
          AccessKeyId: accessKeyId,
        }),
      );
    };
  }

  private async rollbackDeactivateAccessKey(
    _params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    const accessKeyId = result.rollbackData?.accessKeyId as string;
    const userName = result.rollbackData?.userName as string;

    if (!accessKeyId || !userName) {
      throw new Error(
        "Cannot rollback deactivate-access-key: missing rollbackData (accessKeyId or userName)",
      );
    }

    const client = this.iamClient!;

    return async () => {
      await client.send(
        new UpdateAccessKeyCommand({
          UserName: userName,
          AccessKeyId: accessKeyId,
          Status: "Active",
        }),
      );
    };
  }

  private async rollbackPutSecret(
    _params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    const secretName = result.rollbackData?.secretName as string;
    const wasNew = result.rollbackData?.wasNew as boolean;

    if (!secretName) {
      throw new Error(
        "Cannot rollback put-secret: missing rollbackData (secretName)",
      );
    }

    // Only delete if the secret was newly created
    if (!wasNew) {
      throw new Error(
        "Cannot rollback put-secret for an existing secret update — previous value is not stored",
      );
    }

    const client = this.secretsManagerClient!;

    return async () => {
      await client.send(
        new DeleteSecretCommand({
          SecretId: secretName,
          ForceDeleteWithoutRecovery: true,
        }),
      );
    };
  }

  private async rollbackPutParameter(
    _params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    const parameterName = result.rollbackData?.parameterName as string;
    const wasNew = result.rollbackData?.wasNew as boolean;

    if (!parameterName) {
      throw new Error(
        "Cannot rollback put-parameter: missing rollbackData (parameterName)",
      );
    }

    if (!wasNew) {
      throw new Error(
        "Cannot rollback put-parameter for an existing parameter update — previous value is not stored",
      );
    }

    const client = this.ssmClient!;

    return async () => {
      await client.send(
        new DeleteParameterCommand({ Name: parameterName }),
      );
    };
  }

  private async rollbackCreateIamRole(
    _params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    const roleName = result.rollbackData?.roleName as string;

    if (!roleName) {
      throw new Error(
        "Cannot rollback create-iam-role: missing rollbackData (roleName)",
      );
    }

    const client = this.iamClient!;

    return async () => {
      await client.send(
        new DeleteRoleCommand({ RoleName: roleName }),
      );
    };
  }

  private async rollbackAttachRolePolicy(
    _params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    const roleName = result.rollbackData?.roleName as string;
    const policyArn = result.rollbackData?.policyArn as string;

    if (!roleName || !policyArn) {
      throw new Error(
        "Cannot rollback attach-role-policy: missing rollbackData (roleName or policyArn)",
      );
    }

    const client = this.iamClient!;

    return async () => {
      await client.send(
        new DetachRolePolicyCommand({
          RoleName: roleName,
          PolicyArn: policyArn,
        }),
      );
    };
  }

  // ── Helpers ─────────────────────────────────────────────────────

  private ensureInitialized(): void {
    if (!this.iamClient || !this.stsClient) {
      throw new Error(
        "AWSPlugin is not initialized. Call initialize() before using the plugin.",
      );
    }
  }

  private requireString(
    params: Record<string, unknown>,
    key: string,
  ): string {
    const value = params[key];
    if (typeof value !== "string" || value.length === 0) {
      throw new Error(`Missing required parameter: ${key}`);
    }
    return value;
  }

  private errorResult(err: unknown, action: string): ActionResult {
    const error = err as Error & { name?: string; Code?: string; $metadata?: unknown };
    const errorName = error.name ?? "UnknownError";
    const message = error.message ?? String(err);

    // Map common AWS errors to structured results
    if (
      errorName === "AccessDeniedException" ||
      errorName === "AccessDenied" ||
      message.includes("Access Denied") ||
      message.includes("is not authorized")
    ) {
      return {
        success: false,
        data: {
          error: "AccessDenied",
          message: `Access denied while executing ${action}: ${message}`,
        },
      };
    }

    if (
      errorName === "NoSuchEntityException" ||
      errorName === "NoSuchEntity"
    ) {
      return {
        success: false,
        data: {
          error: "NoSuchEntity",
          message: `Entity not found while executing ${action}: ${message}`,
        },
      };
    }

    if (
      errorName === "LimitExceededException" ||
      errorName === "LimitExceeded"
    ) {
      return {
        success: false,
        data: {
          error: "LimitExceeded",
          message: `Limit exceeded while executing ${action}: ${message}`,
        },
      };
    }

    if (
      errorName === "CredentialsProviderError" ||
      errorName === "InvalidIdentityToken" ||
      message.includes("Could not load credentials")
    ) {
      return {
        success: false,
        data: {
          error: "CredentialError",
          message: `Credential error while executing ${action}: ${message}`,
        },
      };
    }

    if (
      errorName === "ResourceNotFoundException"
    ) {
      return {
        success: false,
        data: {
          error: "ResourceNotFound",
          message: `Resource not found while executing ${action}: ${message}`,
        },
      };
    }

    if (
      errorName === "ParameterNotFound"
    ) {
      return {
        success: false,
        data: {
          error: "ParameterNotFound",
          message: `Parameter not found while executing ${action}: ${message}`,
        },
      };
    }

    return {
      success: false,
      data: {
        error: errorName,
        message: `Error executing ${action}: ${message}`,
      },
    };
  }

  private handleAWSError(err: unknown, context: string): void {
    const error = err as Error & { name?: string };
    const errorName = error.name ?? "UnknownError";

    // For AccessDenied during discovery, we throw because we can't continue
    if (
      errorName === "AccessDeniedException" ||
      errorName === "AccessDenied"
    ) {
      throw new Error(`Access denied while ${context}: ${error.message}`);
    }

    // For other errors during discovery, we silently continue
    // (the resource just won't appear in the results)
  }
}
