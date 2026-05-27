export interface Plugin {
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly actions: Record<string, ActionDefinition>;

  initialize(config: PluginConfig): Promise<void>;
  execute(action: string, params: Record<string, unknown>): Promise<ActionResult>;
  rollback(
    action: string,
    params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction>;
  discover?(config: PluginConfig): Promise<DiscoveryResult>;
  destroy?(): Promise<void>;
}

export interface PluginConfig {
  credentials?: Record<string, string>;
  options?: Record<string, unknown>;
}

export interface ActionDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  idempotent: boolean;
  reversible: boolean;
  dryRunSupported: boolean;
}

export interface ActionResult {
  success: boolean;
  data: Record<string, unknown>;
  rollbackData?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export type UndoFunction = () => Promise<void>;

export interface DiscoveryResult {
  provider: string;
  resources: SanitizedResource[];
  scannedAt: Date;
}

export interface SanitizedResource {
  id: string;
  type: string;
  name: string;
  metadata: Record<string, string>;
}
