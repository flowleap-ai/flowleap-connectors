/**
 * USPTO Open Data Portal Authentication
 *
 * Handles API key authentication for USPTO ODP APIs.
 * Key obtained from: https://data.uspto.gov/myodp/key-reveal
 *
 * The key resolves through the host (ADR 0019 C1): the user's key first (forwarded via
 * X-USPTO-ODP-Key, issue #30 / ADR 0007, or the stored key the key-resolution step put
 * there, ADR 0023 / #518), then the host's own USPTO_ODP_API_KEY, preserving pre-#30
 * behavior when no user key is on the request. Forwarded keys are never persisted or
 * logged; a stored key is the one persisted exception, encrypted at rest (ADR 0023).
 */
import type { ConnectorContext } from '../context.js';
import type { CredentialLookup } from '../host.js';
/** The USPTO ODP key resolved for one call, with its provenance. */
export type OdpCredentialLookup = CredentialLookup<'usptoOdp'>;
/** Resolve the ODP key for the current call through the host. */
export declare function resolveOdpCredentials(ctx: ConnectorContext): Promise<OdpCredentialLookup>;
/**
 * Get the USPTO ODP API key: the current request's user-supplied key, else the host's key.
 *
 * ADR 0008: with no user key, the host's key is a trial-only feature on the backend. When
 * the host refuses it (`required`: a paid `active` subscription), throw
 * {@link DataKeysRequiredError} (mapped to `400 data_keys_required`) rather than riding
 * FlowLeap's ODP key.
 * @returns API key or null if neither is configured
 * @throws DataKeysRequiredError when a paid request has no user key and fallback is denied
 */
export declare function getUSPTOOdpApiKey(ctx: ConnectorContext, lookup?: OdpCredentialLookup): Promise<string | null>;
/**
 * An upstream 401/403 on a USER-supplied key means "fix your key", not a FlowLeap
 * configuration fault — throw the typed error (routes map it to
 * `400 patent_provider_key_invalid`; a passthrough 401 would collide with the client's
 * Clerk re-sign-in handling). Any other status, or a host-key request, is a no-op.
 */
export declare function throwIfUserKeyRejected(lookup: OdpCredentialLookup, statusCode: number): void;
/**
 * Check if USPTO ODP API is usable for the current request (user key or host key).
 * A key the host refuses to this caller still counts as configured: the auth header
 * then answers the typed `data_keys_required`, not "not configured".
 */
export declare function isUSPTOOdpConfigured(lookup: OdpCredentialLookup): boolean;
/**
 * Get API key header for USPTO ODP requests.
 *
 * Every ODP request site builds its headers through here exactly once, immediately
 * before its fetch, so this is also the ADR 0017 charging seam: a trialing request with
 * no user ODP key is about to ride the house keys — the host's `upstream_call` hook
 * charges the trial data budget (and throws the typed 429 when today's budget is spent).
 *
 * PRD 0001 S4 amends when that charge happens: a request whose client has already hung
 * up never emits its upstream call, so it stops here and is not charged.
 */
export declare function getUSPTOOdpAuthHeader(ctx: ConnectorContext, lookup?: OdpCredentialLookup): Promise<Record<string, string>>;
//# sourceMappingURL=auth.d.ts.map