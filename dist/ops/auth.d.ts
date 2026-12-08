import type { ConnectorContext } from "../context.js";
import type { CredentialLookup } from "../host.js";
/** Test hook: drop all cached tokens of this instance. */
export declare function clearOpsTokenCache(ctx: ConnectorContext): void;
/**
 * The stable identity of one EPO OPS credential pair: sha256 of `key:secret`, never the
 * secret itself. Extracted from {@link cacheKeyFor} (behaviour identical) so the throttle
 * module can scope its per-credential state on exactly the identity this token cache keys
 * on — one credential, one token, one throttle scope (PRD 0001 S3).
 */
export declare function credentialFingerprint(key: string, secret: string): string;
/** The EPO OPS credentials resolved for one request, with their provenance. */
export type EpoCredentialLookup = CredentialLookup<"epoOps">;
/**
 * Resolve the EPO OPS credentials for the current call through the host.
 *
 * The host answers with the user's keys (forwarded on the request, or the stored key the
 * key-resolution step put there, ADR 0023 / #518), its own key pair, or a refusal.
 *
 * ADR 0008: with no user EPO key, the host's own pair is a trial-only feature on the
 * backend. When the host refuses it (`required`: a paid `active` subscription), throw
 * {@link DataKeysRequiredError} (mapped to `400 data_keys_required`) rather than riding the
 * host's OPS credentials.
 */
export declare function resolveEpoCredentials(ctx: ConnectorContext): Promise<EpoCredentialLookup>;
/**
 * Get an EPO OPS access token via the OAuth2 client-credentials exchange.
 *
 * Credentials resolve through the host (see {@link resolveEpoCredentials}); a caller that
 * has already resolved them for this request passes the lookup. A rejected USER credential
 * throws {@link ProviderKeyInvalidError} (mapped to `400 patent_provider_key_invalid`),
 * never a generic auth error; for a stored key the error is marked `stored`, so the
 * envelope sends the human to the keys page.
 */
export declare function getAccessToken(ctx: ConnectorContext, lookup?: EpoCredentialLookup): Promise<string>;
//# sourceMappingURL=auth.d.ts.map