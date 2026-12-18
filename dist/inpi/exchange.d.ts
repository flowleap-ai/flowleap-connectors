import type { ConnectorHost } from '../host.js';
import type { InpiExchangeFailure, InpiRetryAfter } from './types.js';
/** One exchange, its body included. */
export declare const INPI_EXCHANGE_TIMEOUT_MS = 30000;
/** Thrown by a host's `fetch` to refuse an exchange before it is sent (no reservation, a pause, a lost lease). */
export declare class InpiHostRefusal extends Error {
    readonly name = "InpiHostRefusal";
}
export interface InpiRequest {
    readonly url: string;
    readonly method: 'GET' | 'POST';
    readonly headers: Readonly<Record<string, string>>;
    readonly body?: string;
}
export type InpiAnswer = {
    readonly ok: true;
    readonly response: Response;
    readonly body: string;
} | {
    readonly ok: false;
    readonly error: InpiExchangeFailure;
};
/**
 * INPI's `Retry-After`: seconds, or an HTTP-date in any of its three forms.
 * A value that is present but cannot be read, or that is too large to
 * represent, is `unrepresentable`, so that the pause it asks for is never
 * dropped or shortened. Only an absent header gives undefined.
 */
export declare function readRetryAfter(headers: Headers, now: number): InpiRetryAfter | undefined;
/** What a 401 means at each step: the first call of the sign-in, the login, or an API call. */
export type InpiRefusal = 'sign_in_not_started' | 'unauthorized' | 'session_refused';
/** The failure of one refusal, with INPI's status. The message is fixed text: one per refusal. */
export declare function refusalFailure(refusal: InpiRefusal, status: number): InpiExchangeFailure;
/**
 * The failure an HTTP status means, or null for a success (2xx). The message
 * is fixed text; the status is in `status`. Each caller says what a 401 means
 * at its step (`refusal`): there is no default.
 */
export declare function failureOfStatus(response: Response, now: number, refusal: InpiRefusal): InpiExchangeFailure | null;
/** Send one request and read its body: one call of `host.fetch`, never more. */
export declare function exchange(host: ConnectorHost, request: InpiRequest, timeoutMs?: number): Promise<InpiAnswer>;
//# sourceMappingURL=exchange.d.ts.map