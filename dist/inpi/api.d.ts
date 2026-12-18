/**
 * The INPI API client (source 1, §4): a record by publication number and a
 * search, each one exchange. It requires an identity provider (ADR 0043
 * decision 14), which it asks before each request: a request built without
 * an identity is never sent. The caller owns the value; this client only puts
 * it in `x-forwarded-for`. The authentication client never sends that header.
 * The identity also says what the answer must be: a `SyntheticIdentity`
 * expects records of the INPI double, with the synthetic mark; a
 * `ValidatedIdentity` expects real records, without it.
 *
 * The base URL is fixed to `https://api-gateway.inpi.fr`, whatever the
 * identity. A host that must reach the INPI double rewrites the URL in
 * `host.fetch`; only that `fetch`, isolated from the network, keeps a
 * synthetic request from reaching production. This client cannot see where a
 * request goes: the synthetic mark refuses a real answer, not the request.
 */
import type { ConnectorHost } from '../host.js';
import { type InpiIdentity } from './identity.js';
import { type InpiSession } from './session.js';
import type { InpiExchangeResult, InpiRecord, InpiSearchPage } from './types.js';
export declare const INPI_PATENTS_API = "https://api-gateway.inpi.fr/services/apidiffusion/api/brevets";
/** The collections of a search (source 1, §4.4). */
export type InpiCollection = 'FR' | 'EP' | 'WO' | 'CCP';
export interface InpiSearchInput {
    readonly collections: readonly InpiCollection[];
    readonly query: string;
    readonly position: number;
    readonly size: number;
}
/** Gives the identity of the next request, or undefined when there is none. */
export type InpiIdentityProvider = () => InpiIdentity | undefined;
export interface InpiApiClient {
    /** `GET …/notice/pubnum/{number}`: one record. */
    getRecord(publicationNumber: string): Promise<InpiExchangeResult<InpiRecord>>;
    /** `POST …/search`: one page of hits. */
    search(input: InpiSearchInput): Promise<InpiExchangeResult<InpiSearchPage>>;
}
export declare function createInpiApiClient(host: ConnectorHost, session: InpiSession, identityProvider: InpiIdentityProvider): InpiApiClient;
//# sourceMappingURL=api.d.ts.map