import { describe, it, expect, vi, beforeEach } from "vitest";
import { AWSPlugin } from "./plugin.js";
import { SecretBox } from "@rot-balance/core";

// ── Mock AWS SDK ──────────────────────────────────────────────────

const mockIAMSend = vi.fn();
const mockSTSSend = vi.fn();
const mockSMSend = vi.fn();
const mockSSMSend = vi.fn();
const mockLambdaSend = vi.fn();
const mockIAMDestroy = vi.fn();
const mockSTSDestroy = vi.fn();
const mockSMDestroy = vi.fn();
const mockSSMDestroy = vi.fn();
const mockLambdaDestroy = vi.fn();

vi.mock("@aws-sdk/client-iam", () => {
  return {
    IAMClient: vi.fn().mockImplementation(() => ({
      send: mockIAMSend,
      destroy: mockIAMDestroy,
    })),
    CreateAccessKeyCommand: vi.fn().mockImplementation((input) => ({
      _type: "CreateAccessKeyCommand",
      input,
    })),
    UpdateAccessKeyCommand: vi.fn().mockImplementation((input) => ({
      _type: "UpdateAccessKeyCommand",
      input,
    })),
    DeleteAccessKeyCommand: vi.fn().mockImplementation((input) => ({
      _type: "DeleteAccessKeyCommand",
      input,
    })),
    ListUsersCommand: vi.fn().mockImplementation((input) => ({
      _type: "ListUsersCommand",
      input,
    })),
    ListAccessKeysCommand: vi.fn().mockImplementation((input) => ({
      _type: "ListAccessKeysCommand",
      input,
    })),
    CreateRoleCommand: vi.fn().mockImplementation((input) => ({
      _type: "CreateRoleCommand",
      input,
    })),
    DeleteRoleCommand: vi.fn().mockImplementation((input) => ({
      _type: "DeleteRoleCommand",
      input,
    })),
    AttachRolePolicyCommand: vi.fn().mockImplementation((input) => ({
      _type: "AttachRolePolicyCommand",
      input,
    })),
    DetachRolePolicyCommand: vi.fn().mockImplementation((input) => ({
      _type: "DetachRolePolicyCommand",
      input,
    })),
  };
});

vi.mock("@aws-sdk/client-sts", () => {
  return {
    STSClient: vi.fn().mockImplementation(() => ({
      send: mockSTSSend,
      destroy: mockSTSDestroy,
    })),
    GetCallerIdentityCommand: vi.fn().mockImplementation((input) => ({
      _type: "GetCallerIdentityCommand",
      input,
    })),
    AssumeRoleCommand: vi.fn().mockImplementation((input) => ({
      _type: "AssumeRoleCommand",
      input,
    })),
  };
});

vi.mock("@aws-sdk/client-secrets-manager", () => {
  return {
    SecretsManagerClient: vi.fn().mockImplementation(() => ({
      send: mockSMSend,
      destroy: mockSMDestroy,
    })),
    DescribeSecretCommand: vi.fn().mockImplementation((input) => ({
      _type: "DescribeSecretCommand",
      input,
    })),
    CreateSecretCommand: vi.fn().mockImplementation((input) => ({
      _type: "CreateSecretCommand",
      input,
    })),
    PutSecretValueCommand: vi.fn().mockImplementation((input) => ({
      _type: "PutSecretValueCommand",
      input,
    })),
    GetSecretValueCommand: vi.fn().mockImplementation((input) => ({
      _type: "GetSecretValueCommand",
      input,
    })),
    DeleteSecretCommand: vi.fn().mockImplementation((input) => ({
      _type: "DeleteSecretCommand",
      input,
    })),
  };
});

vi.mock("@aws-sdk/client-ssm", () => {
  return {
    SSMClient: vi.fn().mockImplementation(() => ({
      send: mockSSMSend,
      destroy: mockSSMDestroy,
    })),
    PutParameterCommand: vi.fn().mockImplementation((input) => ({
      _type: "PutParameterCommand",
      input,
    })),
    GetParameterCommand: vi.fn().mockImplementation((input) => ({
      _type: "GetParameterCommand",
      input,
    })),
    DeleteParameterCommand: vi.fn().mockImplementation((input) => ({
      _type: "DeleteParameterCommand",
      input,
    })),
  };
});

vi.mock("@aws-sdk/client-lambda", () => {
  return {
    LambdaClient: vi.fn().mockImplementation(() => ({
      send: mockLambdaSend,
      destroy: mockLambdaDestroy,
    })),
    InvokeCommand: vi.fn().mockImplementation((input) => ({
      _type: "InvokeCommand",
      input,
    })),
  };
});

// ── Tests ─────────────────────────────────────────────────────────

describe("AWSPlugin", () => {
  let plugin: AWSPlugin;

  beforeEach(() => {
    vi.clearAllMocks();
    plugin = new AWSPlugin();
  });

  // ── Metadata ────────────────────────────────────────────────────

  it("has correct name, version, and actions", () => {
    expect(plugin.name).toBe("aws");
    expect(plugin.version).toBe("0.1.0");
    expect(Object.keys(plugin.actions)).toEqual([
      "create-access-key",
      "deactivate-access-key",
      "delete-access-key",
      "get-caller-identity",
      "assume-role",
      "put-secret",
      "get-secret",
      "put-parameter",
      "get-parameter",
      "create-iam-role",
      "attach-role-policy",
      "invoke-lambda",
      "check-s3-encryption",
      "check-cloudtrail",
      "check-kms-rotation",
      "check-iam-password-policy",
      "check-mfa-enforcement",
      "check-access-key-age",
      "security-posture-scan",
    ]);
  });

  it("marks delete-access-key as not reversible", () => {
    expect(plugin.actions["delete-access-key"].reversible).toBe(false);
  });

  it("marks get-caller-identity as idempotent", () => {
    expect(plugin.actions["get-caller-identity"].idempotent).toBe(true);
  });

  it("marks assume-role as not reversible", () => {
    expect(plugin.actions["assume-role"].reversible).toBe(false);
  });

  it("marks put-secret as reversible", () => {
    expect(plugin.actions["put-secret"].reversible).toBe(true);
  });

  it("marks get-secret as not reversible (read-only)", () => {
    expect(plugin.actions["get-secret"].reversible).toBe(false);
  });

  it("marks put-parameter as reversible", () => {
    expect(plugin.actions["put-parameter"].reversible).toBe(true);
  });

  it("marks get-parameter as not reversible (read-only)", () => {
    expect(plugin.actions["get-parameter"].reversible).toBe(false);
  });

  it("marks create-iam-role as reversible", () => {
    expect(plugin.actions["create-iam-role"].reversible).toBe(true);
  });

  it("marks attach-role-policy as reversible", () => {
    expect(plugin.actions["attach-role-policy"].reversible).toBe(true);
  });

  it("marks invoke-lambda as not reversible", () => {
    expect(plugin.actions["invoke-lambda"].reversible).toBe(false);
  });

  // ── initialize() ───────────────────────────────────────────────

  it("initialize() creates IAM and STS clients", async () => {
    await plugin.initialize({
      credentials: {
        accessKeyId: "AKIAIOSFODNN7EXAMPLE",
        secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      },
    });

    // If clients weren't created, execute would throw
    mockSTSSend.mockResolvedValueOnce({
      Account: "123456789012",
      Arn: "arn:aws:iam::123456789012:root",
      UserId: "AIDACKCEVSQ6C2EXAMPLE",
    });

    const result = await plugin.execute("get-caller-identity", {});
    expect(result.success).toBe(true);
  });

  it("initialize() works without explicit credentials (default chain)", async () => {
    await plugin.initialize({});

    mockSTSSend.mockResolvedValueOnce({
      Account: "123456789012",
      Arn: "arn:aws:iam::123456789012:root",
      UserId: "AIDACKCEVSQ6C2EXAMPLE",
    });

    const result = await plugin.execute("get-caller-identity", {});
    expect(result.success).toBe(true);
  });

  it("throws if not initialized", async () => {
    await expect(
      plugin.execute("get-caller-identity", {}),
    ).rejects.toThrow("not initialized");
  });

  // ── create-access-key ──────────────────────────────────────────

  it("create-access-key returns accessKeyId and SecretBox", async () => {
    await plugin.initialize({});

    mockIAMSend.mockResolvedValueOnce({
      AccessKey: {
        AccessKeyId: "AKIAIOSFODNN7EXAMPLE",
        SecretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
        Status: "Active",
        CreateDate: new Date("2024-01-01"),
      },
    });

    const result = await plugin.execute("create-access-key", {
      userName: "testuser",
    });

    expect(result.success).toBe(true);
    expect(result.data.accessKeyId).toBe("AKIAIOSFODNN7EXAMPLE");
    // Secret is wrapped in SecretBox
    expect(SecretBox.isSecretBox(result.data.secretAccessKey)).toBe(true);
    // SecretBox never leaks via toString/toJSON
    expect(String(result.data.secretAccessKey)).toBe("[REDACTED]");
    expect(JSON.stringify(result.data.secretAccessKey)).toBe('"[REDACTED]"');
    // rollbackData has what we need to undo
    expect(result.rollbackData?.accessKeyId).toBe("AKIAIOSFODNN7EXAMPLE");
    expect(result.rollbackData?.userName).toBe("testuser");
  });

  // ── deactivate-access-key ──────────────────────────────────────

  it("deactivate-access-key sets key inactive", async () => {
    await plugin.initialize({});
    mockIAMSend.mockResolvedValueOnce({});

    const result = await plugin.execute("deactivate-access-key", {
      userName: "testuser",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
    });

    expect(result.success).toBe(true);
    expect(result.data.accessKeyId).toBe("AKIAIOSFODNN7EXAMPLE");
    expect(result.data.status).toBe("Inactive");
    expect(mockIAMSend).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          Status: "Inactive",
          AccessKeyId: "AKIAIOSFODNN7EXAMPLE",
          UserName: "testuser",
        }),
      }),
    );
  });

  // ── delete-access-key ──────────────────────────────────────────

  it("delete-access-key deletes key", async () => {
    await plugin.initialize({});
    mockIAMSend.mockResolvedValueOnce({});

    const result = await plugin.execute("delete-access-key", {
      userName: "testuser",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
    });

    expect(result.success).toBe(true);
    expect(result.data.accessKeyId).toBe("AKIAIOSFODNN7EXAMPLE");
    expect(result.data.deleted).toBe(true);
  });

  // ── get-caller-identity ────────────────────────────────────────

  it("get-caller-identity returns account info", async () => {
    await plugin.initialize({});

    mockSTSSend.mockResolvedValueOnce({
      Account: "123456789012",
      Arn: "arn:aws:sts::123456789012:assumed-role/Admin/session",
      UserId: "AROA3XFRBF23UEXAMPLE:session",
    });

    const result = await plugin.execute("get-caller-identity", {});

    expect(result.success).toBe(true);
    expect(result.data.account).toBe("123456789012");
    expect(result.data.arn).toBe(
      "arn:aws:sts::123456789012:assumed-role/Admin/session",
    );
    expect(result.data.userId).toBe("AROA3XFRBF23UEXAMPLE:session");
  });

  // ── assume-role ────────────────────────────────────────────────

  it("assume-role returns temporary credentials with SecretBox", async () => {
    await plugin.initialize({});

    mockSTSSend.mockResolvedValueOnce({
      Credentials: {
        AccessKeyId: "ASIAIOSFODNN7EXAMPLE",
        SecretAccessKey: "tempSecretKey123",
        SessionToken: "tempSessionToken456",
        Expiration: new Date("2025-01-01T01:00:00Z"),
      },
    });

    const result = await plugin.execute("assume-role", {
      roleArn: "arn:aws:iam::123456789012:role/CrossAccountRole",
      sessionName: "my-session",
      durationSeconds: 3600,
    });

    expect(result.success).toBe(true);
    expect(result.data.accessKeyId).toBe("ASIAIOSFODNN7EXAMPLE");
    expect(SecretBox.isSecretBox(result.data.secretAccessKey)).toBe(true);
    expect(SecretBox.isSecretBox(result.data.sessionToken)).toBe(true);
    expect(String(result.data.secretAccessKey)).toBe("[REDACTED]");
    expect(String(result.data.sessionToken)).toBe("[REDACTED]");
    expect(result.data.expiration).toBe("2025-01-01T01:00:00.000Z");
  });

  it("assume-role works without optional durationSeconds", async () => {
    await plugin.initialize({});

    mockSTSSend.mockResolvedValueOnce({
      Credentials: {
        AccessKeyId: "ASIAIOSFODNN7EXAMPLE",
        SecretAccessKey: "tempSecretKey123",
        SessionToken: "tempSessionToken456",
        Expiration: new Date("2025-01-01T01:00:00Z"),
      },
    });

    const result = await plugin.execute("assume-role", {
      roleArn: "arn:aws:iam::123456789012:role/CrossAccountRole",
      sessionName: "my-session",
    });

    expect(result.success).toBe(true);
    expect(result.data.accessKeyId).toBe("ASIAIOSFODNN7EXAMPLE");
  });

  // ── put-secret (new secret) ───────────────────────────────────

  it("put-secret creates a new secret when it does not exist", async () => {
    await plugin.initialize({});

    // DescribeSecret throws ResourceNotFoundException
    const notFoundErr = new Error("Secret not found");
    (notFoundErr as Error & { name: string }).name = "ResourceNotFoundException";
    mockSMSend.mockRejectedValueOnce(notFoundErr);

    // CreateSecret succeeds
    mockSMSend.mockResolvedValueOnce({
      ARN: "arn:aws:secretsmanager:us-east-1:123456789012:secret:my-secret-abc123",
      Name: "my-secret",
    });

    const result = await plugin.execute("put-secret", {
      secretName: "my-secret",
      secretValue: "super-secret-value",
      description: "Test secret",
    });

    expect(result.success).toBe(true);
    expect(result.data.arn).toBe(
      "arn:aws:secretsmanager:us-east-1:123456789012:secret:my-secret-abc123",
    );
    expect(result.data.name).toBe("my-secret");
    expect(result.data.created).toBe(true);
    expect(result.rollbackData?.secretName).toBe("my-secret");
    expect(result.rollbackData?.wasNew).toBe(true);
  });

  // ── put-secret (update existing) ──────────────────────────────

  it("put-secret updates an existing secret", async () => {
    await plugin.initialize({});

    // DescribeSecret succeeds (secret exists)
    mockSMSend.mockResolvedValueOnce({
      ARN: "arn:aws:secretsmanager:us-east-1:123456789012:secret:my-secret-abc123",
      Name: "my-secret",
    });

    // PutSecretValue succeeds
    mockSMSend.mockResolvedValueOnce({
      ARN: "arn:aws:secretsmanager:us-east-1:123456789012:secret:my-secret-abc123",
      Name: "my-secret",
    });

    const result = await plugin.execute("put-secret", {
      secretName: "my-secret",
      secretValue: "updated-value",
    });

    expect(result.success).toBe(true);
    expect(result.data.created).toBe(false);
    expect(result.rollbackData?.wasNew).toBe(false);
  });

  // ── get-secret ────────────────────────────────────────────────

  it("get-secret retrieves a secret value wrapped in SecretBox", async () => {
    await plugin.initialize({});

    mockSMSend.mockResolvedValueOnce({
      Name: "my-secret",
      SecretString: "super-secret-value",
      VersionId: "version-123",
    });

    const result = await plugin.execute("get-secret", {
      secretName: "my-secret",
    });

    expect(result.success).toBe(true);
    expect(result.data.name).toBe("my-secret");
    expect(SecretBox.isSecretBox(result.data.secretValue)).toBe(true);
    expect(String(result.data.secretValue)).toBe("[REDACTED]");
    expect(result.data.versionId).toBe("version-123");
  });

  it("get-secret supports optional versionId", async () => {
    await plugin.initialize({});

    mockSMSend.mockResolvedValueOnce({
      Name: "my-secret",
      SecretString: "old-value",
      VersionId: "version-old",
    });

    const result = await plugin.execute("get-secret", {
      secretName: "my-secret",
      versionId: "version-old",
    });

    expect(result.success).toBe(true);
    expect(result.data.versionId).toBe("version-old");
  });

  // ── put-parameter (new) ───────────────────────────────────────

  it("put-parameter creates a new parameter (version 1)", async () => {
    await plugin.initialize({});

    mockSSMSend.mockResolvedValueOnce({
      Version: 1,
    });

    const result = await plugin.execute("put-parameter", {
      name: "/app/config/db-host",
      value: "db.example.com",
      type: "String",
      overwrite: false,
    });

    expect(result.success).toBe(true);
    expect(result.data.version).toBe(1);
    expect(result.data.created).toBe(true);
    expect(result.rollbackData?.parameterName).toBe("/app/config/db-host");
    expect(result.rollbackData?.wasNew).toBe(true);
  });

  // ── put-parameter (overwrite) ─────────────────────────────────

  it("put-parameter overwrites an existing parameter", async () => {
    await plugin.initialize({});

    mockSSMSend.mockResolvedValueOnce({
      Version: 3,
    });

    const result = await plugin.execute("put-parameter", {
      name: "/app/config/db-host",
      value: "new-db.example.com",
      type: "String",
      overwrite: true,
    });

    expect(result.success).toBe(true);
    expect(result.data.version).toBe(3);
    expect(result.data.created).toBe(false);
    expect(result.rollbackData?.wasNew).toBe(false);
  });

  // ── put-parameter (SecureString) ──────────────────────────────

  it("put-parameter supports SecureString type", async () => {
    await plugin.initialize({});

    mockSSMSend.mockResolvedValueOnce({
      Version: 1,
    });

    const result = await plugin.execute("put-parameter", {
      name: "/app/secrets/api-key",
      value: "secret-api-key-123",
      type: "SecureString",
      overwrite: false,
    });

    expect(result.success).toBe(true);
    expect(mockSSMSend).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          Type: "SecureString",
          Name: "/app/secrets/api-key",
        }),
      }),
    );
  });

  // ── get-parameter ─────────────────────────────────────────────

  it("get-parameter retrieves a parameter", async () => {
    await plugin.initialize({});

    mockSSMSend.mockResolvedValueOnce({
      Parameter: {
        Name: "/app/config/db-host",
        Value: "db.example.com",
        Type: "String",
        Version: 2,
      },
    });

    const result = await plugin.execute("get-parameter", {
      name: "/app/config/db-host",
      withDecryption: false,
    });

    expect(result.success).toBe(true);
    expect(result.data.name).toBe("/app/config/db-host");
    expect(result.data.value).toBe("db.example.com");
    expect(result.data.type).toBe("String");
    expect(result.data.version).toBe(2);
  });

  it("get-parameter with decryption wraps value in SecretBox", async () => {
    await plugin.initialize({});

    mockSSMSend.mockResolvedValueOnce({
      Parameter: {
        Name: "/app/secrets/api-key",
        Value: "secret-api-key-123",
        Type: "SecureString",
        Version: 1,
      },
    });

    const result = await plugin.execute("get-parameter", {
      name: "/app/secrets/api-key",
      withDecryption: true,
    });

    expect(result.success).toBe(true);
    expect(SecretBox.isSecretBox(result.data.value)).toBe(true);
    expect(String(result.data.value)).toBe("[REDACTED]");
  });

  // ── create-iam-role ───────────────────────────────────────────

  it("create-iam-role creates a role and returns its details", async () => {
    await plugin.initialize({});

    const trustPolicy = JSON.stringify({
      Version: "2012-10-17",
      Statement: [{
        Effect: "Allow",
        Principal: { Service: "lambda.amazonaws.com" },
        Action: "sts:AssumeRole",
      }],
    });

    mockIAMSend.mockResolvedValueOnce({
      Role: {
        RoleName: "my-lambda-role",
        Arn: "arn:aws:iam::123456789012:role/my-lambda-role",
        RoleId: "AROAEXAMPLE123",
      },
    });

    const result = await plugin.execute("create-iam-role", {
      roleName: "my-lambda-role",
      assumeRolePolicyDocument: trustPolicy,
      description: "Role for Lambda",
    });

    expect(result.success).toBe(true);
    expect(result.data.roleName).toBe("my-lambda-role");
    expect(result.data.arn).toBe("arn:aws:iam::123456789012:role/my-lambda-role");
    expect(result.data.roleId).toBe("AROAEXAMPLE123");
    expect(result.rollbackData?.roleName).toBe("my-lambda-role");
  });

  it("create-iam-role supports optional path parameter", async () => {
    await plugin.initialize({});

    mockIAMSend.mockResolvedValueOnce({
      Role: {
        RoleName: "nested-role",
        Arn: "arn:aws:iam::123456789012:role/app/nested-role",
        RoleId: "AROAEXAMPLE456",
      },
    });

    const result = await plugin.execute("create-iam-role", {
      roleName: "nested-role",
      assumeRolePolicyDocument: "{}",
      path: "/app/",
    });

    expect(result.success).toBe(true);
    expect(result.data.roleName).toBe("nested-role");
  });

  // ── attach-role-policy ────────────────────────────────────────

  it("attach-role-policy attaches a policy to a role", async () => {
    await plugin.initialize({});
    mockIAMSend.mockResolvedValueOnce({});

    const result = await plugin.execute("attach-role-policy", {
      roleName: "my-lambda-role",
      policyArn: "arn:aws:iam::aws:policy/AWSLambdaBasicExecutionRole",
    });

    expect(result.success).toBe(true);
    expect(result.data.roleName).toBe("my-lambda-role");
    expect(result.data.policyArn).toBe("arn:aws:iam::aws:policy/AWSLambdaBasicExecutionRole");
    expect(result.data.attached).toBe(true);
    expect(result.rollbackData?.roleName).toBe("my-lambda-role");
    expect(result.rollbackData?.policyArn).toBe(
      "arn:aws:iam::aws:policy/AWSLambdaBasicExecutionRole",
    );
  });

  // ── invoke-lambda ─────────────────────────────────────────────

  it("invoke-lambda invokes a function with RequestResponse", async () => {
    await plugin.initialize({});

    mockLambdaSend.mockResolvedValueOnce({
      StatusCode: 200,
      Payload: new TextEncoder().encode('{"result":"ok"}'),
      FunctionError: undefined,
    });

    const result = await plugin.execute("invoke-lambda", {
      functionName: "my-function",
      payload: '{"key":"value"}',
      invocationType: "RequestResponse",
    });

    expect(result.success).toBe(true);
    expect(result.data.statusCode).toBe(200);
    expect(result.data.payload).toBe('{"result":"ok"}');
    expect(result.data.functionError).toBe("");
  });

  it("invoke-lambda invokes a function with Event type (async)", async () => {
    await plugin.initialize({});

    mockLambdaSend.mockResolvedValueOnce({
      StatusCode: 202,
      Payload: undefined,
    });

    const result = await plugin.execute("invoke-lambda", {
      functionName: "my-function",
      invocationType: "Event",
    });

    expect(result.success).toBe(true);
    expect(result.data.statusCode).toBe(202);
    expect(result.data.payload).toBe("");
  });

  it("invoke-lambda reports function errors", async () => {
    await plugin.initialize({});

    mockLambdaSend.mockResolvedValueOnce({
      StatusCode: 200,
      Payload: new TextEncoder().encode('{"errorMessage":"something failed"}'),
      FunctionError: "Unhandled",
    });

    const result = await plugin.execute("invoke-lambda", {
      functionName: "my-function",
      payload: "{}",
      invocationType: "RequestResponse",
    });

    expect(result.success).toBe(true);
    expect(result.data.functionError).toBe("Unhandled");
  });

  // ── Rollback: create-access-key ────────────────────────────────

  it("rollback for create-access-key deletes the key", async () => {
    await plugin.initialize({});

    // The original execute result
    const executeResult = {
      success: true,
      data: { accessKeyId: "AKIAIOSFODNN7EXAMPLE" },
      rollbackData: {
        accessKeyId: "AKIAIOSFODNN7EXAMPLE",
        userName: "testuser",
      },
    };

    const undoFn = await plugin.rollback(
      "create-access-key",
      { userName: "testuser" },
      executeResult,
    );

    // Execute the undo
    mockIAMSend.mockResolvedValueOnce({});
    await undoFn();

    expect(mockIAMSend).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          UserName: "testuser",
          AccessKeyId: "AKIAIOSFODNN7EXAMPLE",
        }),
      }),
    );
  });

  // ── Rollback: deactivate-access-key ────────────────────────────

  it("rollback for deactivate-access-key reactivates the key", async () => {
    await plugin.initialize({});

    const executeResult = {
      success: true,
      data: { accessKeyId: "AKIAIOSFODNN7EXAMPLE", status: "Inactive" },
      rollbackData: {
        accessKeyId: "AKIAIOSFODNN7EXAMPLE",
        userName: "testuser",
      },
    };

    const undoFn = await plugin.rollback(
      "deactivate-access-key",
      { userName: "testuser", accessKeyId: "AKIAIOSFODNN7EXAMPLE" },
      executeResult,
    );

    mockIAMSend.mockResolvedValueOnce({});
    await undoFn();

    expect(mockIAMSend).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          UserName: "testuser",
          AccessKeyId: "AKIAIOSFODNN7EXAMPLE",
          Status: "Active",
        }),
      }),
    );
  });

  // ── Rollback: put-secret (new secret) ─────────────────────────

  it("rollback for put-secret deletes newly created secret", async () => {
    await plugin.initialize({});

    const executeResult = {
      success: true,
      data: { arn: "arn:aws:secretsmanager:...", name: "my-secret", created: true },
      rollbackData: {
        secretName: "my-secret",
        wasNew: true,
      },
    };

    const undoFn = await plugin.rollback(
      "put-secret",
      { secretName: "my-secret", secretValue: "val" },
      executeResult,
    );

    mockSMSend.mockResolvedValueOnce({});
    await undoFn();

    expect(mockSMSend).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          SecretId: "my-secret",
          ForceDeleteWithoutRecovery: true,
        }),
      }),
    );
  });

  it("rollback for put-secret throws when secret was updated (not new)", async () => {
    await plugin.initialize({});

    const executeResult = {
      success: true,
      data: { arn: "arn:...", name: "my-secret", created: false },
      rollbackData: {
        secretName: "my-secret",
        wasNew: false,
      },
    };

    await expect(
      plugin.rollback(
        "put-secret",
        { secretName: "my-secret", secretValue: "val" },
        executeResult,
      ),
    ).rejects.toThrow("Cannot rollback put-secret for an existing secret update");
  });

  // ── Rollback: put-parameter (new parameter) ───────────────────

  it("rollback for put-parameter deletes newly created parameter", async () => {
    await plugin.initialize({});

    const executeResult = {
      success: true,
      data: { version: 1, created: true },
      rollbackData: {
        parameterName: "/app/config/db-host",
        wasNew: true,
      },
    };

    const undoFn = await plugin.rollback(
      "put-parameter",
      { name: "/app/config/db-host", value: "val", type: "String", overwrite: false },
      executeResult,
    );

    mockSSMSend.mockResolvedValueOnce({});
    await undoFn();

    expect(mockSSMSend).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          Name: "/app/config/db-host",
        }),
      }),
    );
  });

  it("rollback for put-parameter throws when parameter was overwritten (not new)", async () => {
    await plugin.initialize({});

    const executeResult = {
      success: true,
      data: { version: 3, created: false },
      rollbackData: {
        parameterName: "/app/config/db-host",
        wasNew: false,
      },
    };

    await expect(
      plugin.rollback(
        "put-parameter",
        { name: "/app/config/db-host", value: "val", type: "String", overwrite: true },
        executeResult,
      ),
    ).rejects.toThrow("Cannot rollback put-parameter for an existing parameter update");
  });

  // ── Rollback: create-iam-role ─────────────────────────────────

  it("rollback for create-iam-role deletes the role", async () => {
    await plugin.initialize({});

    const executeResult = {
      success: true,
      data: {
        roleName: "my-lambda-role",
        arn: "arn:aws:iam::123456789012:role/my-lambda-role",
        roleId: "AROAEXAMPLE123",
      },
      rollbackData: {
        roleName: "my-lambda-role",
      },
    };

    const undoFn = await plugin.rollback(
      "create-iam-role",
      { roleName: "my-lambda-role", assumeRolePolicyDocument: "{}" },
      executeResult,
    );

    mockIAMSend.mockResolvedValueOnce({});
    await undoFn();

    expect(mockIAMSend).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          RoleName: "my-lambda-role",
        }),
      }),
    );
  });

  // ── Rollback: attach-role-policy ──────────────────────────────

  it("rollback for attach-role-policy detaches the policy", async () => {
    await plugin.initialize({});

    const executeResult = {
      success: true,
      data: {
        roleName: "my-lambda-role",
        policyArn: "arn:aws:iam::aws:policy/AWSLambdaBasicExecutionRole",
        attached: true,
      },
      rollbackData: {
        roleName: "my-lambda-role",
        policyArn: "arn:aws:iam::aws:policy/AWSLambdaBasicExecutionRole",
      },
    };

    const undoFn = await plugin.rollback(
      "attach-role-policy",
      {
        roleName: "my-lambda-role",
        policyArn: "arn:aws:iam::aws:policy/AWSLambdaBasicExecutionRole",
      },
      executeResult,
    );

    mockIAMSend.mockResolvedValueOnce({});
    await undoFn();

    expect(mockIAMSend).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          RoleName: "my-lambda-role",
          PolicyArn: "arn:aws:iam::aws:policy/AWSLambdaBasicExecutionRole",
        }),
      }),
    );
  });

  // ── Rollback: non-reversible actions throw ─────────────────────

  it("rollback for delete-access-key throws (not reversible)", async () => {
    await plugin.initialize({});

    await expect(
      plugin.rollback(
        "delete-access-key",
        { userName: "testuser", accessKeyId: "AKIAIOSFODNN7EXAMPLE" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for get-caller-identity throws (not reversible)", async () => {
    await plugin.initialize({});

    await expect(
      plugin.rollback(
        "get-caller-identity",
        {},
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for assume-role throws (not reversible)", async () => {
    await plugin.initialize({});

    await expect(
      plugin.rollback(
        "assume-role",
        { roleArn: "arn:...", sessionName: "s" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for get-secret throws (not reversible)", async () => {
    await plugin.initialize({});

    await expect(
      plugin.rollback(
        "get-secret",
        { secretName: "my-secret" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for get-parameter throws (not reversible)", async () => {
    await plugin.initialize({});

    await expect(
      plugin.rollback(
        "get-parameter",
        { name: "/foo", withDecryption: false },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  it("rollback for invoke-lambda throws (not reversible)", async () => {
    await plugin.initialize({});

    await expect(
      plugin.rollback(
        "invoke-lambda",
        { functionName: "fn", invocationType: "RequestResponse" },
        { success: true, data: {} },
      ),
    ).rejects.toThrow("not reversible");
  });

  // ── Unknown action ─────────────────────────────────────────────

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

  // ── Error handling: AccessDenied ───────────────────────────────

  it("handles AccessDeniedException gracefully", async () => {
    await plugin.initialize({});

    const accessDeniedError = new Error("User is not authorized to perform iam:CreateAccessKey");
    (accessDeniedError as Error & { name: string }).name = "AccessDeniedException";

    mockIAMSend.mockRejectedValueOnce(accessDeniedError);

    const result = await plugin.execute("create-access-key", {
      userName: "testuser",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("AccessDenied");
    expect(result.data.message).toContain("Access denied");
  });

  // ── Error handling: NoSuchEntity ───────────────────────────────

  it("handles NoSuchEntityException gracefully", async () => {
    await plugin.initialize({});

    const noSuchEntityError = new Error("The user with name ghost does not exist");
    (noSuchEntityError as Error & { name: string }).name = "NoSuchEntityException";

    mockIAMSend.mockRejectedValueOnce(noSuchEntityError);

    const result = await plugin.execute("deactivate-access-key", {
      userName: "ghost",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("NoSuchEntity");
  });

  // ── Error handling: LimitExceeded ──────────────────────────────

  it("handles LimitExceededException gracefully", async () => {
    await plugin.initialize({});

    const limitError = new Error("Cannot exceed quota for AccessKeysPerUser: 2");
    (limitError as Error & { name: string }).name = "LimitExceededException";

    mockIAMSend.mockRejectedValueOnce(limitError);

    const result = await plugin.execute("create-access-key", {
      userName: "testuser",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("LimitExceeded");
  });

  // ── Error handling: ResourceNotFoundException ─────────────────

  it("handles ResourceNotFoundException for get-secret", async () => {
    await plugin.initialize({});

    const notFoundErr = new Error("Secret not found");
    (notFoundErr as Error & { name: string }).name = "ResourceNotFoundException";

    mockSMSend.mockRejectedValueOnce(notFoundErr);

    const result = await plugin.execute("get-secret", {
      secretName: "nonexistent-secret",
    });

    expect(result.success).toBe(false);
    expect(result.data.error).toBe("ResourceNotFound");
  });

  // ── discover() ─────────────────────────────────────────────────

  it("discover lists users and their access keys", async () => {
    await plugin.initialize({});

    // First call: ListUsersCommand
    mockIAMSend.mockResolvedValueOnce({
      Users: [
        {
          UserName: "alice",
          UserId: "AIDACKCEVSQ6C2EXAMPLE",
          Arn: "arn:aws:iam::123456789012:user/alice",
          CreateDate: new Date("2023-06-15"),
        },
        {
          UserName: "bob",
          UserId: "AIDACKCEVSQ6C3EXAMPLE",
          Arn: "arn:aws:iam::123456789012:user/bob",
          CreateDate: new Date("2024-01-10"),
        },
      ],
      IsTruncated: false,
    });

    // Second call: ListAccessKeysCommand for alice
    mockIAMSend.mockResolvedValueOnce({
      AccessKeyMetadata: [
        {
          AccessKeyId: "AKIAIOSFODNN7EXAMPLE",
          Status: "Active",
          CreateDate: new Date("2023-06-15"),
        },
      ],
    });

    // Third call: ListAccessKeysCommand for bob
    mockIAMSend.mockResolvedValueOnce({
      AccessKeyMetadata: [
        {
          AccessKeyId: "AKIAI44QH8DHBEXAMPLE",
          Status: "Active",
          CreateDate: new Date("2024-01-10"),
        },
        {
          AccessKeyId: "AKIAI44QH8DHBEX2MPLE",
          Status: "Inactive",
          CreateDate: new Date("2024-03-01"),
        },
      ],
    });

    const discovery = await plugin.discover({});

    expect(discovery.provider).toBe("aws");
    expect(discovery.scannedAt).toBeInstanceOf(Date);
    expect(discovery.resources).toHaveLength(5); // 2 users + 1 key + 2 keys

    // Users
    const users = discovery.resources.filter((r) => r.type === "iam-user");
    expect(users).toHaveLength(2);
    expect(users[0].name).toBe("alice");
    expect(users[1].name).toBe("bob");

    // Access keys — only public metadata
    const keys = discovery.resources.filter((r) => r.type === "iam-access-key");
    expect(keys).toHaveLength(3);
    expect(keys[0].metadata.status).toBe("Active");
    expect(keys[2].metadata.status).toBe("Inactive");

    // Ensure no secret key values anywhere in the discovery result
    const serialized = JSON.stringify(discovery);
    expect(serialized).not.toContain("SecretAccessKey");
    expect(serialized).not.toContain("wJalrXUtnFEMI");
  });

  // ── destroy() ──────────────────────────────────────────────────

  it("destroy() cleans up clients", async () => {
    await plugin.initialize({});
    await plugin.destroy();

    // After destroy, execute should throw
    await expect(
      plugin.execute("get-caller-identity", {}),
    ).rejects.toThrow("not initialized");

    // All clients should have been destroyed
    expect(mockIAMDestroy).toHaveBeenCalled();
    expect(mockSTSDestroy).toHaveBeenCalled();
    expect(mockSMDestroy).toHaveBeenCalled();
    expect(mockSSMDestroy).toHaveBeenCalled();
    expect(mockLambdaDestroy).toHaveBeenCalled();
  });

  // ── Missing params ─────────────────────────────────────────────

  it("throws on missing required param", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("create-access-key", {}),
    ).rejects.toThrow("Missing required parameter: userName");
  });

  it("throws on missing required param for assume-role", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("assume-role", { roleArn: "arn:..." }),
    ).rejects.toThrow("Missing required parameter: sessionName");
  });

  it("throws on missing required param for put-secret", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("put-secret", { secretName: "my-secret" }),
    ).rejects.toThrow("Missing required parameter: secretValue");
  });

  it("throws on missing required param for invoke-lambda", async () => {
    await plugin.initialize({});

    await expect(
      plugin.execute("invoke-lambda", { functionName: "fn" }),
    ).rejects.toThrow("Missing required parameter: invocationType");
  });
});
