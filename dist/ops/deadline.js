/*---------------------------------------------------------------------------------------------
 *  EPO OPS request deadline (PRD 0001 S2)
 *
 *  Doctrine: a request never waits on upstream backpressure longer than the
 *  proxy window. When EPO OPS says "wait", the backend answers 503
 *  `upstream_unavailable` + the real `Retry-After` at once, and the agent's
 *  escalation ladder decides what to do (ADR 0010).
 *
 *  This module holds the two rules every sleep site in `opsFetch` and
 *  `applyThrottling` must pass, so the rule lives in one place instead of being
 *  re-derived at each `setTimeout`. It is deliberately free of imports from
 *  `fetch.ts`/`throttle.ts` so both can depend on it without a cycle.
 *--------------------------------------------------------------------------------------------*/
import { UpstreamUnavailableError } from "../errors.js";
/** Service name carried by every OPS-facing error. */
const OPS_SERVICE_NAME = "EPO OPS";
/**
 * A wait that does not fit in the request budget.
 *
 * Extends {@link UpstreamUnavailableError} on purpose: ADR 0014's error
 * registry is closed, so this still reaches the wire as `503
 * upstream_unavailable` + `Retry-After`. The distinct type only lets `opsFetch`
 * tell "stop, the budget is spent" apart from a retryable upstream 5xx.
 */
export class OpsDeadlineExceededError extends UpstreamUnavailableError {
    constructor(options) {
        super(OPS_SERVICE_NAME, {
            retryAfter: options.waitSeconds,
            upstreamStatus: options.upstreamStatus,
            message: options.sharedQuota
                ? sharedQuotaMessage(options.sharedQuota, options.waitSeconds)
                : messageFor(options.source, options.waitSeconds),
        });
        this.name = "OpsDeadlineExceededError";
        this.sharedQuota = options.sharedQuota;
    }
    /** The House keys' shared quota this refusal is on; undefined for the caller's own quota. */
    sharedQuota;
}
/**
 * One OPS attempt did not answer in its time: no headers, or a body that did not end.
 *
 * It extends {@link UpstreamUnavailableError}, so every caller that does not look for it
 * answers `503 upstream_unavailable` as before. A caller that knows a better recovery
 * than "send the same request again" reads the type: search_register answers
 * `504 upstream_timeout` with a hint to make the query narrower.
 */
export class OpsTimeoutError extends UpstreamUnavailableError {
    /** The time the attempt had, in ms. */
    timeoutMs;
    constructor(options) {
        super(OPS_SERVICE_NAME, {
            upstreamStatus: 504,
            retryAfter: options.retryAfter,
            message: `${OPS_SERVICE_NAME} request timed out. Please retry the same query shortly.`,
        });
        this.name = "OpsTimeoutError";
        this.timeoutMs = options.timeoutMs;
    }
}
/**
 * The message of a House-quota refusal: what is shared, and the two ways out — wait, or
 * use an own free EPO key, which has its own quota and never waits on this one.
 */
function sharedQuotaMessage(quota, waitSeconds) {
    return (`The shared EPO OPS quota is busy: ${OPS_SERVICE_NAME} allows ${quota.perMinute} ${quota.bucket} requests per minute ` +
        `for everyone who uses FlowLeap without their own EPO key. Retry the same query in ${waitSeconds} seconds, ` +
        `or add your own free EPO OPS key: it has its own quota and never waits on this one.`);
}
function messageFor(source, waitSeconds) {
    const retry = `Please retry the same query in ${waitSeconds} seconds.`;
    switch (source) {
        case "retry-after":
            return `${OPS_SERVICE_NAME} asked us to wait ${waitSeconds} seconds, longer than a single request may wait. ${retry}`;
        case "throttle-backoff":
            return `${OPS_SERVICE_NAME} asked us to wait ${waitSeconds} seconds and the shared EPO throttle is still backing off. ${retry}`;
        case "retry-delay":
            return `${OPS_SERVICE_NAME} is temporarily unavailable and the next retry would wait ${waitSeconds} seconds, past this request's deadline. ${retry}`;
    }
}
/** Whole seconds a client should wait for a delay of `ms` (never below 1). */
export function waitSecondsFrom(ms) {
    return Math.max(1, Math.ceil(ms / 1000));
}
/**
 * Guard a wait EPO imposed on us — a `Retry-After`, an armed throttle backoff,
 * the per-bucket spacing.
 *
 * Such a wait is never shortened: sleeping half a `Retry-After` only earns a
 * second 429. So it is either waited in full or refused. Returns normally when
 * the caller may sleep `waitMs`; throws {@link OpsDeadlineExceededError} when
 * the wait would cross the deadline or exceed the single-sleep cap.
 *
 * @param retryAfterSeconds The upstream's own `Retry-After`, when it gave one;
 * otherwise the refusal reports the remaining wait, rounded up.
 * @param sharedQuota Set when the wait is on the House keys' shared quota.
 */
export function assertImposedWaitFits(waitMs, budget, source, retryAfterSeconds, now = Date.now(), sharedQuota) {
    const fits = waitMs <= budget.maxSingleSleepMs && now + waitMs <= budget.deadline;
    if (fits) {
        return;
    }
    throw new OpsDeadlineExceededError({
        waitSeconds: retryAfterSeconds ?? waitSecondsFrom(waitMs),
        source,
        sharedQuota,
    });
}
/**
 * Shrink a delay we chose ourselves (the exponential retry backoff) to what the
 * budget allows. Unlike an imposed wait this one may be cut short — it exists
 * to space out our own retries, not to obey EPO.
 *
 * @returns The ms to sleep, or 0 when no retry fits before the deadline.
 */
export function fitDiscretionaryDelay(delayMs, budget, now = Date.now()) {
    const capped = Math.min(delayMs, budget.maxSingleSleepMs);
    return now + capped <= budget.deadline ? capped : 0;
}
//# sourceMappingURL=deadline.js.map