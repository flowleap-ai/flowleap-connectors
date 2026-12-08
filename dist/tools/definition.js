/*---------------------------------------------------------------------------------------------
 *  The tool definition contract (ADR 0019, slice C2a).
 *
 *  An office tool is defined ONCE, here in the package, and registered by both
 *  hosts under the same name (ADR 0019 decisions 1 and 5): the backend wraps
 *  each definition in its own registry entry (access tier, rate limit, the
 *  tool gate) and the harness plugin registers it as a native tool. The
 *  definition carries what both hosts publish — the name, the description
 *  text, the zod input schema (defaults included) and the MCP annotations —
 *  and the handler, which reaches the office clients through a
 *  {@link ToolContext}.
 *
 *  What a host decides stays out of the definition: who may call the tool,
 *  how often, what it costs, which transport carries the result. The one
 *  host-facing fact a definition states is {@link ToolAccess}: the credential
 *  the tool spends, so a host can show the right settings card or key-gate
 *  the call before the handler runs.
 *--------------------------------------------------------------------------------------------*/
import { z } from 'zod';
/**
 * The JSON Schema a host publishes for a tool's input — what `GET /v1/tools`
 * lists, what MCP `tools/list` carries as `inputSchema`, and what the harness
 * registers. One call, so the two hosts publish the same bytes. Takes any
 * definition with a zod `input` (the backend's registry entries too).
 */
export function toolInputJsonSchema(definition) {
    return z.toJSONSchema(definition.input);
}
//# sourceMappingURL=definition.js.map