import type { ConnectorHost } from './host.js';
export { ClientGoneError } from './errors.js';
type SignalHost = Pick<ConnectorHost, 'signal'>;
/** Whether the current caller has already gone away. False without a signal. */
export declare function isClientGone(host: SignalHost): boolean;
/**
 * Throw {@link ClientGoneError} when the current caller has gone away. Call it
 * before spending anything real on that caller's behalf — an upstream attempt, a token
 * mint, a rate-limit token, a trial data budget charge.
 */
export declare function throwIfClientGone(host: SignalHost): void;
/**
 * Sleep `ms`, waking early with {@link ClientGoneError} if the caller goes away meanwhile.
 * The drop-in replacement for `new Promise(r => setTimeout(r, ms))` at any backpressure
 * wait: a request that has lost its caller must not resume for another attempt.
 */
export declare function abortableSleep(host: SignalHost, ms: number): Promise<void>;
/**
 * The signal to hand one `fetch`: the per-attempt signal (typically a timeout
 * controller's) combined with the caller-gone signal, so the call is aborted by
 * whichever fires first. Without a caller signal it is `attemptSignal` unchanged.
 *
 * @param attemptSignal Omit it at a call site with no timeout of its own — the result is
 * then the caller-gone signal alone, or `undefined` when there is none.
 */
export declare function withClientAbort(host: SignalHost, attemptSignal?: AbortSignal): AbortSignal | undefined;
//# sourceMappingURL=client-abort.d.ts.map