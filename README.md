# @flowleap/connectors

The FlowLeap patent-data office clients — EPO OPS, USPTO ODP, DPMAconnectPlus,
OpenAlex, the academic search (Semantic Scholar, arXiv) and Mistral OCR — and the office
tools over them, as one library with two hosts (ADR 0019 of `flowleap-backend`):
the FlowLeap backend and the firm app (`flowleap-firm`).

This repository is the one source of the package. It was split out of
`flowleap-backend/packages/connectors` on 2026-12-07, with its git history.
The copy in `flowleap-harness/vendor/flowleap-connectors` is older and is not
updated.

## Develop

Node 24 or later.

```bash
npm install
npm run check   # typecheck, lint, tests
npm run build   # dist/
```

## Test the connectors by hand

`cli/` holds a small test CLI. It runs the clients and tools of this package with
the keys of the environment. It does not ship in the package.

```bash
npm run cli -- keys                                   # which keys the environment holds
npm run cli -- tools list                             # each tool, its set (office or dpma) and its key
npm run cli -- tools run search_dpma_register '{"query":"TI=Elektrofahrzeug"}' --mock
npm run cli -- tools run search_npl '{"query":"solid state battery","limit":2}'
npm run cli -- dpma search 'TI=Elektrofahrzeug' --mock
npm run cli -- dpma validate 'INH=(Bosch'                # check a query, with no call
npm run cli -- dpma record 100273602 --mock
npm run cli -- dpma lookup EP4780303A1 --mock           # a file number or a publication number
npm run cli -- dpma pdf DE102023000001A1 --out a.pdf    # also: dpma fulltext <id> --out <file>
npm run cli -- dpma weekly patentSpecificationsXml 2026 45 --out week.zip
```

`--mock` answers DPMA calls from the recorded answers in `src/dpma/__fixtures__/`,
so DPMA works with no contract. A call with no recorded answer gets the recorded
"no data" answer. No other office has recorded answers yet.

`dpma search` checks the query with `validateDpmaPatentQuery` first. A query
that is not valid stops with exit 2 and the reason, and no call is sent;
`--no-validate` sends it as it is. `dpma weekly` streams the package to the
`--out` file, because a PDF package can be some gigabytes.

The keys: `EPO_CLIENT_ID`, `EPO_CLIENT_SECRET`, `USPTO_ODP_API_KEY`,
`SEMANTIC_SCHOLAR_API_KEY`, `MISTRAL_API_KEY`, `DPMA_CONNECT_PLUS_USERNAME`,
`DPMA_CONNECT_PLUS_PASSWORD`. `keys` never prints a value.

Open: the type check covers the build files only. Ten type errors in test files
came with the split (they are also in the backend); `tsc -p tsconfig.json --noEmit`
shows them.

```ts
import { createConnectors, type ConnectorHost } from '@flowleap/connectors';

const host: ConnectorHost = {
  fetch: (input, init) => fetch(input, init),
  async credentials(provider) { /* 'epoOps' | 'usptoOdp' | 'semanticScholar' | 'mistral' | 'dpma' */ },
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

## DPMAconnectPlus (`src/dpma/`)

`createConnectors(host).dpma` reads public register data of DE patents and
utility models on the host's `dpma` credential (the user name and password of
a DPMAconnectPlus contract):

- `getVersion`; `searchRegister` (expert query, a parsed hit list with the
  counters and the IPC classes of each hit).
- `getRegisterInfo` (one register record by its file number),
  `getRegisterInfoByPublicationNumber` (one search, then the hits in order,
  at most 5 files, until a record has the publication) and
  `lookupRegisterRecord` (a file number or a publication number).
- `getRegisterExtract` / `streamRegisterExtract` (a ZIP of the changes of a
  period).
- `getWeeklyDownload` / `streamWeeklyDownload` (the ten weekly ZIP packages of
  `DPMA_WEEKLY_PRODUCTS`, full text XML and PDF).
- `getPublicationPdf` and `getSearchableFullText` (one publication as a PDF).

Each call answers `{ ok, data }` or `{ ok: false, error: { kind, message } }`.
An HTTP 429 is `rate_limited`; a 429 and a 503 carry `retryAfterSeconds` when
the DPMA sends `Retry-After`. The client does not retry. An XML answer that
declares ISO-8859-1 is decoded with it.
A stream call answers a `ReadableStream` after the client checked the start
of the body (a ZIP starts with `PK\x03\x04`, or `PK\x05\x06` when it is empty).
A stream that sends no data for 60 seconds is stopped with an error, and its
request is aborted. The helpers `parseDpmaPublicationNumber`,
`classifyDpmaRegisteredNumber`, `formatDpmaPublicationWeek` and
`validateDpmaPatentQuery` (the field codes of the patent service) send no
request. The service gives no letters. A register record gives the next fee
and its due date (`dueDate`, `dueDateFee`) as data; FlowLeap computes no time
limit from it. Parts of the client are ported from the MIT Go client
patent-dev/dpma-connect-plus; see `THIRD_PARTY_NOTICES.md`.
`dpmaTools()` is a separate set of three tool definitions over the client:
`search_dpma_register` (the query is checked first; one page of hits),
`get_dpma_register_record` (a file number or a publication number; one page
of events) and `get_dpma_search_syntax` (the field codes; no call). They are
NOT in `officeTools()`: a DPMAconnectPlus access belongs to one firm, so only
the MCP door of the firm app registers `dpmaTools()`. The backend and the
agent service register `officeTools()` only. There is no tool for the PDF,
full text, weekly or extract downloads: the mirror worker of the firm app
calls the client for those. The backend host answers `missing` for `dpma`:
FlowLeap has no contract on 2026-11-16. The wire shapes come from the
official XSD and from recorded answers of a public Go client; see
`src/dpma/__fixtures__/README.md`.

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
`epoOps`, `usptoOdp`, `semanticScholar`, `mistral`, `dpma` or `none`) and `handler(input, ctx)`.
A handler throws `ToolError` (status, code, message, details) or one of the
typed errors (`DataKeysRequiredError`, `ProviderKeyInvalidError`,
`RateLimitError`); `mapProviderError(host, error)` gives the envelope. The
text tier's US arm needs the optional host capability `usFulltext`; without it
`get_claims` answers a US number `FULLTEXT_UNAVAILABLE` with reason
`not_configured`. `read_application_document` and the `ocr` tool need a
`mistral` credential (below).

## Drawings, office-action citations and the Examiner Baseline (#180)

Five tools read only free public APIs, so every host runs them on its own keys
(the backend's ADR 0025): `get_patent_image` (EPO OPS images, `epoOps`),
`search_office_action_citations`, `search_enriched_citations` and
`get_citation_stats` (USPTO ODP enriched citations, `usptoOdp`), and
`examiner_baseline` (`epoOps`; it also spends the ODP key and reads OpenAlex).
The Examiner Baseline runs its sibling office tools in process over the same
`ToolContext`, and caches its result in the host cache for 24 hours when the
walk was complete and no read failed in a way a later call can mend (a 5xx, a
timeout, a 429; a permanent 4xx is a stable gap row). A host that budgets its
keys per user supplies `liveDataBudget(office)`: one call then spends at most
its share of that budget (`callShare`).

`get_patent_image` renders PDF pages with PDFium (`@hyzyla/pdfium`, pure WASM),
PNG through `pngjs` and JPEG through `jpeg-js`. The WASM module loads once per
process, on the first render. `rasterizePdf(pdf, { dpi | fit: 'compact' })` and
`rasterizePdfToPng(pdf, dpi?)` are async. A page comes back as JSON base64 in
`figures[]`; a host that shows images to a model turns each PNG or JPEG page
into an image block itself (the backend does this for MCP in
`src/tools/mcp-content.ts`).

## Evidence anchors (S5 D0.2)

The tools that return passages print the evidence anchors the IDE prints, so a
report written on either host can be validated against the same recorded
retrievals. `get_bibliography`, `get_abstract`, `get_claims` and
`get_description` carry one additive field beside `documentReference`:
`anchor`, the section's identity (`<publication>:<section>[:<claim>][:<language>]`,
for example `EP1234567B1:claims:4:en`, `EP1234567B1:description:en`,
`EP1234567B1:abstract:de`, `EP1234567B1:bibliography`). Each claim of
`get_claims` carries its own `anchor`; unsegmented claims text has the section
anchor only, so no claim anchor is fabricated. A result never repeats its
passages: a host's ledger derives its record from the result's own text,
`documentReference` and language with `evidenceSource(reference, text,
language?)`, whose anchor equals the printed one. The function is
`evidenceAnchor(reference, language?)`, a verbatim copy of the IDE's
(`src/tools/evidence-anchor.ts` names the file and commit); `withEvidenceAnchor`
adds it to a document; a host that renders text prints
`evidenceAnchorLabel(anchor)`, the IDE's `[source anchor: …]`. The abstract
anchor carries the returned language (the IDE prints none for the abstract;
the harness recorder's rule is the one both hosts follow). Change the IDE
first, then the copy, never one alone.

## OCR (ADR 0019 C3a)

A host that answers `credentials('mistral')` with a key gets OCR without
implementing anything: the `ocr` tool and `read_application_document` run the
package's Mistral Document AI client (`src/ocr/`) over `host.fetch`
(`POST https://api.mistral.ai/v1/ocr`, no SDK) and cache results for 24h in
`host.cache`.

The credential can name a `baseUrl` next to `apiKey`, for example a model
gateway (`http://flowleap-gateway:4000`) that holds the real Mistral key. The
OCR call and the key test then go to that base. Allowed: `https`, or `http` to
a host name without dots; no user info, query or fragment. Any other value
throws `OcrConfigurationError` and sends nothing; the `ocr` tool answers it
as 503 and `read_application_document` as `ocr_unavailable`, with its message. `verifyKey` calls the free `GET /v1/models` on Mistral's own
API; on any other base it OCRs one 1x1 PNG page (`POST /v1/ocr`), because a
gateway key usually allows `/v1/ocr` only.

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
