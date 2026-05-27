import type { z } from "zod";

/**
 * Convert a Zod schema to a JSON Schema object suitable for the Bedrock
 * Converse API tool `inputSchema` field.  We use the built-in `zodToJsonSchema`
 * from the zod package (available since zod >=3.23) when possible, but fall
 * back to a minimal manual conversion for primitive / object types.
 */
export function zodToJsonSchema(schema: z.ZodType): Record<string, unknown> {
  // zod >=3.23 exposes a .toJsonSchema() helper on every ZodType.
  // biome-ignore lint/suspicious/noExplicitAny: runtime capability check
  if (typeof (schema as any).toJsonSchema === "function") {
    // biome-ignore lint/suspicious/noExplicitAny: runtime capability check
    return (schema as any).toJsonSchema() as Record<string, unknown>;
  }

  // Fallback: walk the Zod def tree manually for the most common shapes.
  return walkDef(schema._def);
}

// biome-ignore lint/suspicious/noExplicitAny: Zod internal defs are untyped
function walkDef(def: any): Record<string, unknown> {
  if (!def) return { type: "object" };

  const typeName: string | undefined = def.typeName;

  switch (typeName) {
    case "ZodString":
      return { type: "string" };
    case "ZodNumber":
      return { type: "number" };
    case "ZodBoolean":
      return { type: "boolean" };
    case "ZodArray":
      return { type: "array", items: walkDef(def.type?._def) };
    case "ZodObject": {
      const shape = def.shape?.() ?? {};
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const [key, value] of Object.entries(shape)) {
        // biome-ignore lint/suspicious/noExplicitAny: Zod internal
        const field = value as any;
        properties[key] = walkDef(field._def);
        // If the field is NOT optional, mark as required
        if (field._def?.typeName !== "ZodOptional") {
          required.push(key);
        }
      }
      return {
        type: "object",
        properties,
        ...(required.length > 0 ? { required } : {}),
      };
    }
    case "ZodOptional":
      return walkDef(def.innerType?._def);
    case "ZodNullable":
      return walkDef(def.innerType?._def);
    case "ZodEnum":
      return { type: "string", enum: def.values };
    case "ZodLiteral":
      return { type: typeof def.value, const: def.value };
    default:
      // Best-effort: treat unknown schemas as opaque objects
      return { type: "object" };
  }
}
