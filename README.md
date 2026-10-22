# @flowleap/connectors

The FlowLeap patent-data office clients — EPO OPS, USPTO ODP, OpenAlex and the
academic search (Semantic Scholar, arXiv) — and the office tools over them, as
one library with two hosts (ADR 0019): the FlowLeap backend and the plugin
inside the harness.

```ts
import { createConnectors, type ConnectorHost } from '@flowleap/connectors';

const host: ConnectorHost = {
  fetch: (input, init) => fetch(input, init),
  async credentials(provider) { /* 'epoOps' | 'usptoOdp' | 'semanticScholar' | 'mistral' */ },
  cache: { get, set },          // optional
  logger: console,
  now: () => Date.now(),
};

const { ops, odp, academic } = createConnectors(host);
const biblio = await ops.getBiblio('EP1234567A2');
```

`src/host.ts` documents every capability. The package reads no environment and
holds no process-wide state: the OPS token cache, the OPS throttle buckets and
the ODP request spacing live on the instance `createConnectors` returns.

## The office tools (ADR 0019 C2a)

The tools both hosts register are defined here once, under the backend's tool
names (`src/tools/`):

```ts
import { createConnectors, officeTools, toolInputJsonSchema, type ToolContext } from '@flowleap/connectors';

const connectors = createConnectors(host);
for (const tool of officeTools()) {
  register(tool.name, tool.description, toolInputJsonSchema(tool), async (args, signal) => {
    const ctx: ToolContext = { connectors, signal };
    return tool.handler(tool.input.parse(args), ctx);
  });
}
```

A `ToolDefinition` carries `name`, `description`, the zod `input` (defaults
included), the MCP `annotations`, `access` (the credential the tool spends:
`epoOps`, `usptoOdp`, `semanticScholar` or `none`) and `handler(input, ctx)`.
A handler throws `ToolError` (status, code, message, details) or one of the
typed errors (`DataKeysRequiredError`, `ProviderKeyInvalidError`,
`RateLimitError`); `mapProviderError(host, error)` gives the envelope. The
text tier's US arm needs the optional host capability `usFulltext`; without it
`get_claims` answers a US number `FULLTEXT_UNAVAILABLE` with reason
`not_configured`. `read_application_document` needs `ocr`.

- `npm run build` — compile to `dist/`
- `npm test` — the package suite, including the contract test over a fake host
