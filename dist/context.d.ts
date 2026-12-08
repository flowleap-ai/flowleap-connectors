import type { ConnectorHost } from './host.js';
/** The OPS access token minted from one credential, with its expiry (epoch ms). */
export interface OpsTokenData {
    access_token: string;
    expires_in: number;
    expiry_time: number;
}
/** One OPS throttle bucket's state (see ./ops/throttle.ts). */
export interface OpsBucketState {
    /** Tokens available now, fractional between refills. */
    tokens: number;
    /** Epoch ms `tokens` was last brought up to date. */
    lastRefill: number;
    /** Requests per minute currently allowed; also the bucket's capacity. */
    perMinute: number;
    /** Epoch ms an armed backoff ends, when one is armed. */
    backoffUntil?: number;
}
export type OpsBucketType = 'search' | 'retrieval' | 'inpadoc' | 'images';
export type OpsScopeState = Record<OpsBucketType, OpsBucketState>;
export interface ConnectorState {
    readonly ops: {
        /** Access tokens by credential fingerprint (`env:<sha256>` / `user:<sha256>`). */
        readonly tokens: Map<string, OpsTokenData>;
        /** Throttle buckets by credential scope (`house` / `user:<sha256>`). */
        readonly throttleScopes: Map<string, OpsScopeState>;
    };
    readonly odp: {
        /** Epoch ms of the last enriched-citation request, for the 1s spacing. */
        lastCitationRequestAt: number;
    };
}
export interface ConnectorContext {
    readonly host: ConnectorHost;
    readonly state: ConnectorState;
}
export declare function createContext(host: ConnectorHost): ConnectorContext;
//# sourceMappingURL=context.d.ts.map