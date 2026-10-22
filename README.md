# @flowleap/connectors

The FlowLeap patent-data office clients — EPO OPS, USPTO ODP, OpenAlex, the
academic search (Semantic Scholar, arXiv) and Mistral OCR — and the office
tools over them, as one library with two hosts (ADR 0019): the FlowLeap
backend and the plugin inside the harness.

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
`epoOps`, `usptoOdp`, `semanticScholar`, `mistral` or `none`) and `handler(input, ctx)`.
A handler throws `ToolError` (status, code, message, details) or one of the
typed errors (`DataKeysRequiredError`, `ProviderKeyInvalidError`,
`RateLimitError`); `mapProviderError(host, error)` gives the envelope. The
text tier's US arm needs the optional host capability `usFulltext`; without it
`get_claims` answers a US number `FULLTEXT_UNAVAILABLE` with reason
`not_configured`. `read_application_document` and the `ocr` tool need a
`mistral` credential (below).

## OCR (ADR 0019 C3a)

A host that answers `credentials('mistral')` with a key gets OCR without
implementing anything: the `ocr` tool and `read_application_document` run the
package's Mistral Document AI client (`src/ocr/`) over `host.fetch`
(`POST https://api.mistral.ai/v1/ocr`, no SDK) and cache results for 24h in
`host.cache`.

```ts
const { ocr } = createConnectors(host);
const result = await ocr.runOcr({ file: base64, filename: 'office-action.pdf' });
//   → { success, filename, pages: [{ pageNumber, markdown, dimensions?, images? }],
//       markdown, images, imageCount, pageCount, model, processingTimeMs, cached }
const verdict = await ocr.verifyKey();        // { ok, message } — the settings-card test call, never throws
const canOcr = await ocr.isConfigured();      // a mistral credential, or the host's own `ocr`
```

Resolution order for the IFW document reader (`resolveOcr`): the host's own
`ocr` capability when it supplies one, else the package client when a
`mistral` credential is available, else `503 ocr_unavailable`. Errors:
`OcrInputError` (stable `code`), `OcrNotConfiguredError` (no key — the `ocr`
tool answers 503), `RateLimitError` on 429, `ProviderKeyInvalidError` with
`provider: 'mistral'` when Mistral rejects a user-owned key, `APIError`
otherwise.

- `npm run build` — compile to `dist/`
- `npm test` — the package suite, including the contract test over a fake host
