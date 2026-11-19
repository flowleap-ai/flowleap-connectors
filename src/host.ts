/*---------------------------------------------------------------------------------------------
 *  The connector host (ADR 0019, slice C1).
 *
 *  The office clients in this package run in two hosts: the FlowLeap backend
 *  (behind the /v1/tools facade and the MCP server) and the plugin inside the
 *  harness, in the user's own process with the firm's own keys. Everything a
 *  host can do differently — reach the network, hold credentials, cache, log,
 *  tell the time, account for a request, cancel it — is a capability on this
 *  one interface. The package itself reads no environment, holds no process-
 *  wide state and imports nothing from a host.
 *
 *  A client function gets the host through a {@link ConnectorContext} (see
 *  ./context.ts): the host plus the per-instance state the clients keep (the
 *  OPS token cache, the OPS throttle buckets, the ODP request spacing).
 *--------------------------------------------------------------------------------------------*/

import type { DataKeysRequiredError, ProviderKeyInvalidError } from './errors.js';
import type { OpsDeadlineExceededError } from './ops/deadline.js';

/**
 * The providers a host holds credentials for. `mistral` is the OCR key (ADR 0019 C3a).
 * `dpma` is the user name and password of a DPMAconnectPlus contract (./dpma/).
 */
export type ConnectorProvider = 'epoOps' | 'usptoOdp' | 'semanticScholar' | 'mistral' | 'dpma';

export interface EpoOpsCredentials {
	readonly consumerKey: string;
	readonly consumerSecret: string;
}

export interface UsptoOdpCredentials {
	readonly apiKey: string;
}

export interface SemanticScholarCredentials {
	readonly apiKey?: string;
}

/** The Mistral API key the OCR client spends (./ocr/). A host without one answers `missing`. */
export interface MistralCredentials {
	readonly apiKey: string;
	/**
	 * The API base the OCR client calls instead of `https://api.mistral.ai`, for
	 * example a model gateway that holds the real key. `https`, or `http` to a
	 * host name without dots (a Compose service such as `http://flowleap-gateway:4000`).
	 */
	readonly baseUrl?: string;
}

/**
 * The access of one DPMAconnectPlus contract (HTTP Basic). The DPMA gives it
 * after a signed contract. A host without one answers `missing`.
 */
export interface DpmaCredentials {
	readonly username: string;
	readonly password: string;
}

export interface ConnectorCredentialMap {
	epoOps: EpoOpsCredentials;
	usptoOdp: UsptoOdpCredentials;
	semanticScholar: SemanticScholarCredentials;
	mistral: MistralCredentials;
	dpma: DpmaCredentials;
}

/**
 * What a credentials lookup answers for one provider.
 *
 * - `available`: use these. `owner` says whose they are: `user` for a key the
 *   caller brought (forwarded on the request, or the user's stored key, in
 *   which case `stored` is true), `host` for the host's own key. The owner
 *   decides how a rejection is reported (a user key rejected upstream is a
 *   `patent_provider_key_invalid` the user must fix; a host key rejected is a
 *   host fault) and which OPS throttle scope and token-cache entry the request
 *   spends.
 * - `required`: the host holds a key but refuses it to this caller (the
 *   backend's paid plan without a user key, ADR 0008). The clients answer with
 *   `DataKeysRequiredError`.
 * - `missing`: nothing is configured for this provider.
 */
export type CredentialLookup<P extends ConnectorProvider> =
	| {
			readonly status: 'available';
			readonly credentials: ConnectorCredentialMap[P];
			readonly owner: 'user' | 'host';
			readonly stored?: boolean;
	  }
	| { readonly status: 'required' }
	| { readonly status: 'missing' };

/** A cache of JSON-serialisable values with a TTL in seconds. Absent on the host: no cache. */
export interface ConnectorCache {
	get<T>(key: string): Promise<T | undefined>;
	set<T>(key: string, value: T, ttlSeconds: number): Promise<void>;
}

export interface ConnectorLogger {
	info(message: string, ...rest: unknown[]): void;
	warn(message: string, ...rest: unknown[]): void;
	error(message: string, ...rest: unknown[]): void;
}

/** The patent office a client event or error names. */
export type PatentOffice = 'epo' | 'uspto';

/**
 * What a client reports to the host while it works (`onOutcome`). Every event
 * is observational except `upstream_call`, which a host may refuse by throwing.
 */
export type ConnectorEvent =
	/**
	 * The client is about to make the first upstream call of one logical
	 * request on `office` (retries are the same request). Emitted once per
	 * request, after the throttle and before the token mint or the data call.
	 * A host may throw here to refuse the call — the backend charges its trial
	 * data budget at this point and throws when today's budget is spent.
	 */
	| { readonly kind: 'upstream_call'; readonly office: PatentOffice }
	/** Which upstream the request consulted: a provider, or the cache. */
	| { readonly kind: 'upstream'; readonly upstream: 'ops' | 'odp' | 'cache' }
	/** How the request is ending, when the client knows better than a status code. */
	| { readonly kind: 'outcome'; readonly outcome: 'timeout' | 'backoff' };

/**
 * A host's OWN OCR, overriding the package's Mistral client for the IFW
 * document reader (`read_application_document`): when present it runs
 * instead of the client, whatever the `mistral` credential says (./ocr/
 * `resolveOcr`). A host that only holds a Mistral key supplies nothing here.
 * The `ocr` tool itself always runs the package client over that key, since
 * it returns the full page and image shape this capability does not carry.
 * Throw `OcrNotConfiguredError` when the OCR has no key: the reader answers
 * `ocr_unavailable`.
 */
export interface ConnectorOcr {
	run(input: { file: string; filename: string }): Promise<{
		pageCount: number;
		markdown: string;
		model: string;
	}>;
}

/** A US publication's claims from the host's full-text source. */
export interface UsFulltext {
	/** The source's own publication number, e.g. the BigQuery DOCDB form "US-2026069159-A1". */
	publicationNumber: string;
	/** Individual claims (best-effort split), or [] when unavailable. */
	claims: string[];
}

/**
 * What the US full-text source answers: the claims, or why not. `disabled`
 * is the source switched off (the router answers `not_configured`);
 * `not_us` a non-US number; `no_key` a US number the source cannot key (a
 * design, plant or reissue series); `not_found` a US number it does not hold.
 */
export type UsFulltextResult =
	| { ok: true; data: UsFulltext }
	| { ok: false; reason: 'disabled' | 'not_us' | 'no_key' | 'not_found' };

/**
 * The US full-text capability (ADR 0019 C2a): the text tier's BigQuery arm
 * (ADR 0024). The backend wires its materialized claims table; a host
 * without it answers US claims `FULLTEXT_UNAVAILABLE` with reason
 * `not_configured`. EP and WO text needs no capability: it is an OPS read.
 */
export interface ConnectorUsFulltext {
	read(docId: string): Promise<UsFulltextResult>;
}

export interface ConnectorSettings {
	/**
	 * The wall-clock budget of one logical OPS request, retries included, in
	 * ms. Default 20000 — inside a 60s proxy read window, with room for the
	 * cache write and the response (PRD 0001 S2).
	 */
	readonly opsRequestDeadlineMs?: number;
	/** Ceiling on any single sleep inside an OPS request, in ms. Default 5000. */
	readonly opsMaxSingleSleepMs?: number;
}

export interface ConnectorHost {
	/** The network. The standard `fetch` signature; retry rules live in this package. */
	readonly fetch: (input: string | URL, init?: RequestInit) => Promise<Response>;
	/** The credentials for one provider, looked up per call (a request-scoped answer is fine). */
	credentials<P extends ConnectorProvider>(provider: P): Promise<CredentialLookup<P>>;
	/** Read-through cache for provider results and the OPS access token. Absent: no cache. */
	readonly cache?: ConnectorCache;
	readonly logger: ConnectorLogger;
	/** The clock, epoch ms. Deadlines, token expiry and throttle refills read it. */
	now(): number;
	/** Accounting hook, see {@link ConnectorEvent}. */
	onOutcome?(event: ConnectorEvent): void;
	/**
	 * The signal of the caller this work is for, aborted when the caller is
	 * gone (the HTTP client hung up, the user cancelled). A client stops before
	 * spending anything on an abandoned request. Absent: never aborted.
	 */
	signal?(): AbortSignal | undefined;
	readonly ocr?: ConnectorOcr;
	/** The US full-text source (ADR 0024). Absent: US claims are `not_configured`. */
	readonly usFulltext?: ConnectorUsFulltext;
	readonly settings?: ConnectorSettings;
	/**
	 * Extra fields a host adds to the error envelope of a typed key error — the
	 * backend's keys-page URL and the human next step (#516, #518). Absent or
	 * undefined: the envelope carries `code`, `message` and `provider` only. Also asked for a
	 * refusal of the House keys' shared EPO quota, where the way out is the same: the
	 * caller's own EPO key.
	 */
	errorDetails?(
		error: DataKeysRequiredError | ProviderKeyInvalidError | OpsDeadlineExceededError,
	): Record<string, unknown> | undefined;
}

/** The office of a provider, for events and the typed key errors. */
export function officeOf(provider: 'epoOps' | 'usptoOdp'): PatentOffice {
	return provider === 'epoOps' ? 'epo' : 'uspto';
}
