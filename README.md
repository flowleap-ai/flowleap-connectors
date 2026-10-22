# @flowleap/connectors

The FlowLeap patent-data office clients — EPO OPS, USPTO ODP and the academic
search (Semantic Scholar, arXiv) — as one library with two hosts (ADR 0019):
the FlowLeap backend and the plugin inside the harness.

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

- `npm run build` — compile to `dist/`
- `npm test` — the package suite, including the contract test over a fake host
