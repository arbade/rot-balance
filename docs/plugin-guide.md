# Building Custom Plugins

This guide covers everything you need to build, test, and publish a rot-balance plugin. Plugins are how rot-balance talks to external services -- each plugin registers a set of actions that the orchestrator can execute and roll back.

## The Plugin Interface

Every plugin implements the `Plugin` interface from `@rot-balance/core`:

```typescript
import type {
  Plugin,
  PluginConfig,
  ActionDefinition,
  ActionResult,
  UndoFunction,
  DiscoveryResult,
  SanitizedResource,
} from "@rot-balance/core";
```

Here is the full interface:

```typescript
interface Plugin {
  readonly name: string;        // unique identifier, e.g. "pagerduty"
  readonly version: string;     // semver, e.g. "0.1.0"
  readonly description: string; // human-readable summary
  readonly actions: Record<string, ActionDefinition>;

  // Required
  initialize(config: PluginConfig): Promise<void>;
  execute(action: string, params: Record<string, unknown>): Promise<ActionResult>;
  rollback(action: string, params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction>;

  // Optional
  discover?(config: PluginConfig): Promise<DiscoveryResult>;
  destroy?(): Promise<void>;
}
```

### Lifecycle

1. **`initialize(config)`** -- Called once before any actions run. Use it to create API clients, validate credentials, and set up internal state. The `config.credentials` object contains resolved values (environment variables are already expanded by the CLI).

2. **`execute(action, params)`** -- Called for each workflow step that targets this plugin. Must return an `ActionResult` with `success: true/false`, the output `data`, and optionally `rollbackData` that the rollback function will need later.

3. **`rollback(action, params, result)`** -- Called when the orchestrator prepares undo functions. Must return an `UndoFunction` (an async function with no arguments). The undo function is not called immediately -- it is pushed onto the rollback stack and only invoked if a later step fails or the user requests a manual rollback.

4. **`discover(config)`** (optional) -- Scans the external service and returns an inventory of resources. Used by `rot-balance discover`.

5. **`destroy()`** (optional) -- Cleanup hook. Called when the orchestrator is done with the plugin. Use it to close connections, zero out secrets, or release resources.

## ActionDefinition

Each action your plugin supports must be declared upfront in the `actions` record. The orchestrator will refuse to execute any action that is not declared.

```typescript
interface ActionDefinition {
  name: string;              // must match the key in the actions record
  description: string;       // shown in plan output and docs
  inputSchema: Record<string, unknown>;   // JSON Schema for parameters
  outputSchema: Record<string, unknown>;  // JSON Schema for result.data
  idempotent: boolean;       // safe to retry?
  reversible: boolean;       // can this action be rolled back?
  dryRunSupported: boolean;  // can run in validation-only mode?
}
```

The `inputSchema` is a standard JSON Schema object. The orchestrator uses the `required` array to validate that all required parameters are present before calling `execute()`.

Example:

```typescript
const ACTION_CREATE_INCIDENT: ActionDefinition = {
  name: "create-incident",
  description: "Create a PagerDuty incident",
  inputSchema: {
    type: "object",
    required: ["serviceId", "title"],
    properties: {
      serviceId: { type: "string" },
      title: { type: "string" },
      body: { type: "string" },
      urgency: { type: "string", enum: ["high", "low"] },
    },
  },
  outputSchema: {
    type: "object",
    properties: {
      incidentId: { type: "string" },
      url: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};
```

## Registering Actions

Actions are registered as a readonly record in the class body. The keys must match the `name` field in each `ActionDefinition`:

```typescript
export class PagerDutyPlugin implements Plugin {
  readonly name = "pagerduty";
  readonly version = "0.1.0";
  readonly description = "PagerDuty incident and service management";

  readonly actions: Record<string, ActionDefinition> = {
    "create-incident": ACTION_CREATE_INCIDENT,
    "resolve-incident": ACTION_RESOLVE_INCIDENT,
    "list-services": ACTION_LIST_SERVICES,
  };

  // ...
}
```

The `execute()` method dispatches on the action name:

```typescript
async execute(
  action: string,
  params: Record<string, unknown>,
): Promise<ActionResult> {
  this.ensureInitialized();

  switch (action) {
    case "create-incident":
      return this.executeCreateIncident(params);
    case "resolve-incident":
      return this.executeResolveIncident(params);
    case "list-services":
      return this.executeListServices(params);
    default:
      throw new Error(`Unknown action: ${action}`);
  }
}
```

## How Rollback Works

Rollback is the core safety mechanism. When a step executes successfully, the orchestrator calls `rollback()` to get an undo function. This function is pushed onto a LIFO (last-in, first-out) stack. If a later step fails, the stack is unwound in reverse order -- exactly like a database `ROLLBACK`.

### The rollback contract

The `rollback()` method receives the original action name, the parameters that were passed, and the `ActionResult` from the successful execution. It must return an `UndoFunction` -- an async closure that knows how to reverse the action.

```typescript
async rollback(
  action: string,
  params: Record<string, unknown>,
  result: ActionResult,
): Promise<UndoFunction> {
  switch (action) {
    case "create-incident":
      return this.rollbackCreateIncident(params, result);
    case "resolve-incident":
      return this.rollbackResolveIncident(params, result);
    case "list-services":
      // Read-only actions: throw to signal they are not reversible,
      // or return a no-op.
      throw new Error("list-services is not reversible");
    default:
      throw new Error(`Unknown action for rollback: ${action}`);
  }
}
```

### Returning an undo function

The undo function is a closure that captures the data it needs from the execution result. Use `rollbackData` to pass context from `execute()` to `rollback()`:

```typescript
private async executeCreateIncident(
  params: Record<string, unknown>,
): Promise<ActionResult> {
  const serviceId = params["serviceId"] as string;
  const title = params["title"] as string;

  const incident = await this.client.createIncident({ serviceId, title });

  return {
    success: true,
    data: {
      incidentId: incident.id,
      url: incident.htmlUrl,
    },
    // Pass whatever the undo function will need
    rollbackData: {
      incidentId: incident.id,
    },
  };
}

private async rollbackCreateIncident(
  _params: Record<string, unknown>,
  result: ActionResult,
): Promise<UndoFunction> {
  const incidentId = result.rollbackData!["incidentId"] as string;

  return async () => {
    // This closure runs later, only if rollback is triggered
    await this.client.resolveIncident(incidentId);
  };
}
```

### Irreversible actions

Some actions cannot be undone (merging a PR, sending a notification, deleting a resource permanently). Mark these with `reversible: false` in the `ActionDefinition`. The orchestrator will skip them during rollback. In your `rollback()` method, throw an error:

```typescript
case "send-notification":
  throw new Error("send-notification is not reversible");
```

## Discovery

The optional `discover()` method scans the external service and returns a list of `SanitizedResource` objects. This powers `rot-balance discover` and provides context for AI plan generation.

```typescript
interface DiscoveryResult {
  provider: string;               // must match plugin name
  resources: SanitizedResource[];
  scannedAt: Date;
}

interface SanitizedResource {
  id: string;                           // unique identifier
  type: string;                         // resource type, e.g. "incident", "service"
  name: string;                         // human-readable name
  metadata: Record<string, string>;     // additional context (all strings)
}
```

**Never expose secrets in discovery output.** The `metadata` record should contain only safe-to-display information like resource names, dates, regions, and status.

```typescript
async discover(_config: PluginConfig): Promise<DiscoveryResult> {
  this.ensureInitialized();

  const services = await this.client.listServices();
  const resources: SanitizedResource[] = services.map((svc) => ({
    id: svc.id,
    type: "service",
    name: svc.name,
    metadata: {
      status: svc.status,
      escalationPolicy: svc.escalationPolicy.name,
      createdAt: svc.createdAt,
      // NEVER include: api keys, tokens, connection strings
    },
  }));

  return {
    provider: "pagerduty",
    resources,
    scannedAt: new Date(),
  };
}
```

## Full Example: Building a PagerDuty Plugin

Here is a complete, minimal plugin from scratch.

### Project setup

```bash
mkdir plugin-pagerduty
cd plugin-pagerduty
npm init -y
npm install @rot-balance/core
npm install -D typescript vitest @types/node
```

Set up `package.json`:

```json
{
  "name": "@myorg/plugin-pagerduty",
  "version": "0.1.0",
  "type": "module",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "files": ["dist"],
  "scripts": {
    "build": "tsc",
    "test": "vitest run"
  },
  "dependencies": {
    "@rot-balance/core": "^0.1.0"
  },
  "devDependencies": {
    "@types/node": "^20.0.0",
    "typescript": "^5.7.0",
    "vitest": "^2.1.0"
  },
  "engines": {
    "node": ">=20.0.0"
  }
}
```

Add a `tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "declaration": true,
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true
  },
  "include": ["src"]
}
```

### Plugin implementation

`src/plugin.ts`:

```typescript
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

// ── Action Definitions ───────────────────────────────────────────

const ACTION_CREATE_INCIDENT: ActionDefinition = {
  name: "create-incident",
  description: "Create a PagerDuty incident",
  inputSchema: {
    type: "object",
    required: ["serviceId", "title"],
    properties: {
      serviceId: { type: "string" },
      title: { type: "string" },
      body: { type: "string" },
      urgency: { type: "string", enum: ["high", "low"] },
    },
  },
  outputSchema: {
    type: "object",
    properties: {
      incidentId: { type: "string" },
      url: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ACTION_RESOLVE_INCIDENT: ActionDefinition = {
  name: "resolve-incident",
  description: "Resolve an open PagerDuty incident",
  inputSchema: {
    type: "object",
    required: ["incidentId"],
    properties: {
      incidentId: { type: "string" },
    },
  },
  outputSchema: {
    type: "object",
    properties: {
      resolved: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

const ACTION_LIST_SERVICES: ActionDefinition = {
  name: "list-services",
  description: "List all PagerDuty services",
  inputSchema: {
    type: "object",
    properties: {},
  },
  outputSchema: {
    type: "object",
    properties: {
      services: { type: "array" },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: true,
};

// ── Plugin Class ─────────────────────────────────────────────────

export class PagerDutyPlugin implements Plugin {
  readonly name = "pagerduty";
  readonly version = "0.1.0";
  readonly description = "PagerDuty incident and service management with rollback";

  readonly actions: Record<string, ActionDefinition> = {
    "create-incident": ACTION_CREATE_INCIDENT,
    "resolve-incident": ACTION_RESOLVE_INCIDENT,
    "list-services": ACTION_LIST_SERVICES,
  };

  private apiTokenBox: SecretBox | null = null;
  private baseUrl = "https://api.pagerduty.com";

  // ── Lifecycle ────────────────────────────────────────────────

  async initialize(config: PluginConfig): Promise<void> {
    const token =
      config.credentials?.["apiToken"] ?? process.env["PAGERDUTY_API_TOKEN"];

    if (!token) {
      throw new Error(
        "PagerDuty API token required -- provide via credentials.apiToken or PAGERDUTY_API_TOKEN env var",
      );
    }

    this.apiTokenBox = new SecretBox(token);

    if (config.options?.["baseUrl"]) {
      this.baseUrl = config.options["baseUrl"] as string;
    }
  }

  async destroy(): Promise<void> {
    this.apiTokenBox?.destroy();
    this.apiTokenBox = null;
  }

  // ── Execute ──────────────────────────────────────────────────

  async execute(
    action: string,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    this.ensureInitialized();

    switch (action) {
      case "create-incident":
        return this.executeCreateIncident(params);
      case "resolve-incident":
        return this.executeResolveIncident(params);
      case "list-services":
        return this.executeListServices(params);
      default:
        throw new Error(`Unknown action: ${action}`);
    }
  }

  // ── Rollback ─────────────────────────────────────────────────

  async rollback(
    action: string,
    params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    this.ensureInitialized();

    switch (action) {
      case "create-incident":
        return this.rollbackCreateIncident(params, result);
      case "resolve-incident":
        throw new Error("resolve-incident is not reversible");
      case "list-services":
        throw new Error("list-services is not reversible");
      default:
        throw new Error(`Unknown action for rollback: ${action}`);
    }
  }

  // ── Discovery ────────────────────────────────────────────────

  async discover(_config: PluginConfig): Promise<DiscoveryResult> {
    this.ensureInitialized();

    const response = await this.apiRequest("GET", "/services");
    const services = (response as { services: Array<Record<string, unknown>> }).services;

    const resources: SanitizedResource[] = services.map((svc) => ({
      id: svc["id"] as string,
      type: "service",
      name: svc["name"] as string,
      metadata: {
        status: svc["status"] as string,
        createdAt: svc["created_at"] as string,
      },
    }));

    return {
      provider: "pagerduty",
      resources,
      scannedAt: new Date(),
    };
  }

  // ── Private: Action Implementations ──────────────────────────

  private async executeCreateIncident(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const serviceId = params["serviceId"] as string;
    const title = params["title"] as string;
    const body = (params["body"] as string) ?? "";
    const urgency = (params["urgency"] as string) ?? "high";

    const response = await this.apiRequest("POST", "/incidents", {
      incident: {
        type: "incident",
        title,
        service: { id: serviceId, type: "service_reference" },
        urgency,
        body: { type: "incident_body", details: body },
      },
    });

    const incident = (response as { incident: Record<string, unknown> }).incident;

    return {
      success: true,
      data: {
        incidentId: incident["id"] as string,
        url: incident["html_url"] as string,
      },
      rollbackData: {
        incidentId: incident["id"] as string,
      },
    };
  }

  private async executeResolveIncident(
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const incidentId = params["incidentId"] as string;

    await this.apiRequest("PUT", `/incidents/${incidentId}`, {
      incident: { type: "incident_reference", status: "resolved" },
    });

    return {
      success: true,
      data: { resolved: true },
    };
  }

  private async executeListServices(
    _params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const response = await this.apiRequest("GET", "/services");
    const services = (response as { services: Array<Record<string, unknown>> }).services;

    return {
      success: true,
      data: {
        services: services.map((s) => ({
          id: s["id"],
          name: s["name"],
          status: s["status"],
        })),
      },
    };
  }

  // ── Private: Rollback Implementations ────────────────────────

  private async rollbackCreateIncident(
    _params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    const incidentId = result.rollbackData!["incidentId"] as string;

    return async () => {
      await this.apiRequest("PUT", `/incidents/${incidentId}`, {
        incident: { type: "incident_reference", status: "resolved" },
      });
    };
  }

  // ── Private: HTTP Client ─────────────────────────────────────

  private async apiRequest(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<unknown> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Token token=${this.apiTokenBox!.unwrap()}`,
        "Accept": "application/vnd.pagerduty+json;version=2",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

    if (!response.ok) {
      throw new Error(
        `PagerDuty API error (${response.status}): ${await response.text()}`,
      );
    }

    return response.json();
  }

  // ── Private: Guards ──────────────────────────────────────────

  private ensureInitialized(): void {
    if (!this.apiTokenBox) {
      throw new Error(
        "PagerDutyPlugin is not initialized -- call initialize() first",
      );
    }
  }
}
```

`src/index.ts`:

```typescript
export { PagerDutyPlugin } from "./plugin.js";
```

## Testing with Vitest

Create `src/plugin.test.ts`. The pattern is: mock the external API, instantiate the plugin, and test each action and its rollback.

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PagerDutyPlugin } from "./plugin.js";

// ── Mock fetch ───────────────────────────────────────────────────

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

function mockJsonResponse(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    text: async () => JSON.stringify(data),
  };
}

// ── Setup ────────────────────────────────────────────────────────

function createPlugin(): PagerDutyPlugin {
  return new PagerDutyPlugin();
}

async function initPlugin(plugin: PagerDutyPlugin): Promise<void> {
  await plugin.initialize({
    credentials: { apiToken: "test-token-abc123" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ── Tests ────────────────────────────────────────────────────────

describe("PagerDutyPlugin", () => {
  it("has correct name and actions", () => {
    const plugin = createPlugin();
    expect(plugin.name).toBe("pagerduty");
    expect(Object.keys(plugin.actions)).toEqual([
      "create-incident",
      "resolve-incident",
      "list-services",
    ]);
  });

  describe("initialize()", () => {
    it("accepts credentials", async () => {
      const plugin = createPlugin();
      await plugin.initialize({
        credentials: { apiToken: "test-token" },
      });
      // No error means success
    });

    it("throws without a token", async () => {
      const original = process.env["PAGERDUTY_API_TOKEN"];
      delete process.env["PAGERDUTY_API_TOKEN"];
      try {
        const plugin = createPlugin();
        await expect(plugin.initialize({})).rejects.toThrow(
          /API token required/,
        );
      } finally {
        if (original) process.env["PAGERDUTY_API_TOKEN"] = original;
      }
    });
  });

  describe("execute create-incident", () => {
    it("creates an incident and returns rollbackData", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockFetch.mockResolvedValueOnce(
        mockJsonResponse({
          incident: {
            id: "P1234",
            html_url: "https://myorg.pagerduty.com/incidents/P1234",
          },
        }),
      );

      const result = await plugin.execute("create-incident", {
        serviceId: "PSVC001",
        title: "Database CPU > 95%",
        urgency: "high",
      });

      expect(result.success).toBe(true);
      expect(result.data["incidentId"]).toBe("P1234");
      expect(result.rollbackData?.["incidentId"]).toBe("P1234");
    });
  });

  describe("rollback create-incident", () => {
    it("resolves the incident on rollback", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockFetch.mockResolvedValueOnce(mockJsonResponse({}));

      const undoFn = await plugin.rollback("create-incident", {}, {
        success: true,
        data: {},
        rollbackData: { incidentId: "P1234" },
      });

      await undoFn();

      expect(mockFetch).toHaveBeenCalledWith(
        "https://api.pagerduty.com/incidents/P1234",
        expect.objectContaining({ method: "PUT" }),
      );
    });
  });

  describe("rollback irreversible actions", () => {
    it("throws for resolve-incident", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      await expect(
        plugin.rollback("resolve-incident", {}, { success: true, data: {} }),
      ).rejects.toThrow(/not reversible/);
    });

    it("throws for list-services", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      await expect(
        plugin.rollback("list-services", {}, { success: true, data: {} }),
      ).rejects.toThrow(/not reversible/);
    });
  });

  describe("discover()", () => {
    it("returns sanitized service resources", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);

      mockFetch.mockResolvedValueOnce(
        mockJsonResponse({
          services: [
            {
              id: "PSVC001",
              name: "Production API",
              status: "active",
              created_at: "2025-01-15T10:00:00Z",
            },
          ],
        }),
      );

      const result = await plugin.discover!({});

      expect(result.provider).toBe("pagerduty");
      expect(result.resources).toHaveLength(1);
      expect(result.resources[0].name).toBe("Production API");
      expect(result.resources[0].metadata["status"]).toBe("active");
      // Verify no secrets leak into metadata
      expect(JSON.stringify(result)).not.toContain("test-token");
    });
  });

  describe("destroy()", () => {
    it("prevents further execution after destroy", async () => {
      const plugin = createPlugin();
      await initPlugin(plugin);
      await plugin.destroy();

      await expect(
        plugin.execute("list-services", {}),
      ).rejects.toThrow(/not initialized/);
    });
  });
});
```

Run the tests:

```bash
npx vitest run
```

```
 PASS  src/plugin.test.ts (8 tests)
  PagerDutyPlugin
    has correct name and actions
    initialize()
      accepts credentials
      throws without a token
    execute create-incident
      creates an incident and returns rollbackData
    rollback create-incident
      resolves the incident on rollback
    rollback irreversible actions
      throws for resolve-incident
      throws for list-services
    discover()
      returns sanitized service resources
    destroy()
      prevents further execution after destroy

Test Files  1 passed (1)
     Tests  8 passed (8)
```

## Key Implementation Patterns

### Use SecretBox for credentials

Wrap API tokens in `SecretBox` so they cannot leak through `toString()`, `JSON.stringify()`, or template literals:

```typescript
import { SecretBox } from "@rot-balance/core";

private tokenBox: SecretBox | null = null;

async initialize(config: PluginConfig): Promise<void> {
  const token = config.credentials?.["apiToken"];
  this.tokenBox = new SecretBox(token);
}

// Only place that accesses the raw value:
private getAuthHeader(): string {
  return `Bearer ${this.tokenBox!.unwrap()}`;
}

async destroy(): Promise<void> {
  this.tokenBox?.destroy(); // zeros the internal value
  this.tokenBox = null;
}
```

### Guard against uninitialized state

Every action method should check that `initialize()` was called:

```typescript
private ensureInitialized(): void {
  if (!this.tokenBox) {
    throw new Error("Plugin is not initialized -- call initialize() first");
  }
}
```

### Include rollbackData in ActionResult

The `rollbackData` field is your bridge between `execute()` and `rollback()`. Store whatever the undo function needs -- resource IDs, previous state, timestamps:

```typescript
return {
  success: true,
  data: { incidentId: "P1234", url: "..." },
  rollbackData: {
    incidentId: "P1234",
    previousStatus: "triggered", // in case you need to restore state
  },
};
```

### Handle errors consistently

Catch API errors and throw descriptive exceptions. Include the action name and HTTP status code when available. See the GitHub plugin for a full error-handling pattern with status-code-specific messages.

## Publishing

Build and publish your plugin to npm:

```bash
npm run build
npm publish --access public
```

Naming convention: `@yourscope/plugin-servicename`. Examples from the rot-balance ecosystem:

```
@rot-balance/plugin-aws
@rot-balance/plugin-github
@rot-balance/plugin-slack
@rot-balance/plugin-kubernetes
```

For your own plugins:

```
@myorg/plugin-pagerduty
@myorg/plugin-datadog
@myorg/plugin-cloudflare
```

### Using your plugin

After publishing, users add it to their `rot-balance.config.yaml`:

```yaml
plugins:
  pagerduty:
    credentials:
      apiToken: $PAGERDUTY_API_TOKEN
    options:
      baseUrl: https://api.pagerduty.com
```

And load it in code or via the CLI plugin loader:

```typescript
import { Orchestrator } from "@rot-balance/core";
import { PagerDutyPlugin } from "@myorg/plugin-pagerduty";

const orchestrator = new Orchestrator();
const pagerduty = new PagerDutyPlugin();

await pagerduty.initialize({
  credentials: { apiToken: process.env.PAGERDUTY_API_TOKEN! },
});

orchestrator.usePlugin(pagerduty);
```

## Checklist

Before publishing a plugin, verify:

- [ ] All actions are declared in the `actions` record with complete JSON schemas
- [ ] `execute()` returns `rollbackData` for every reversible action
- [ ] `rollback()` returns a proper `UndoFunction` for reversible actions and throws for irreversible ones
- [ ] Credentials are wrapped in `SecretBox` and zeroed in `destroy()`
- [ ] `discover()` never exposes secrets in `SanitizedResource.metadata`
- [ ] All actions validate required parameters before making API calls
- [ ] Tests cover: initialization, each action's execute path, rollback for reversible actions, error handling, and destroy cleanup
- [ ] `package.json` has `"type": "module"` and correct `exports` field
- [ ] Engine requirement is `>=20.0.0`
