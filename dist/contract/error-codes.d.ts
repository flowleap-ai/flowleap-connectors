export declare const ErrorCodes: {
    /**
     * 402 — no active/trialing subscription (ADR 0004). Carries `upgradeUrl` on the
     * facade and the REST routes; over the hosted MCP transport it has none (#539).
     */
    readonly subscription_required: "subscription_required";
    /**
     * 400 — paid user, no forwarded patent-data key, server fallback denied
     * (ADR 0008). Carries `provider`, and when stored keys are enabled
     * `keysPageUrl` and `nextStep` (actor human, #516). Never a 402: the user
     * already pays.
     */
    readonly data_keys_required: "data_keys_required";
    /**
     * 400 — the USER-supplied patent-data key was rejected upstream (ADR 0007).
     * Carries `provider`. Never a passthrough 401/403 (clients map 401 to
     * re-sign-in).
     */
    readonly patent_provider_key_invalid: "patent_provider_key_invalid";
    /**
     * 403 — the caller's subscription status does not grant a Trial Model key
     * (ADR 0015). Carries `reason` (`not_trialing`) so the client maps it to a
     * first-class recovery action (add your own BYO-key), like
     * `data_keys_required`.
     */
    readonly trial_model_key_unavailable: "trial_model_key_unavailable";
    /**
     * 403 — a verified OAuth access token without the scope `patent-data`
     * (#496). Carries `WWW-Authenticate: Bearer error="insufficient_scope"`
     * (RFC 6750 §3.1), which makes an MCP client ask the user to consent again.
     * Distinct from 401 `unauthorized`: the token is valid, its grant is short.
     */
    readonly insufficient_scope: "insufficient_scope";
    /**
     * 404 — stored keys are not enabled on this deployment: the master key
     * (STORED_KEYS_MASTER_KEY) is absent. NOT retryable: the answer changes
     * only when the operator sets the master key (same precedent as
     * `endpoint_not_found` for the hosted MCP flag; a 503 in this contract
     * means "retry"). The website shows a "not available" state. A refused
     * save is not this code: it is `patent_provider_key_invalid` with
     * `provider`, carrying the office's reason.
     */
    readonly stored_keys_not_enabled: "stored_keys_not_enabled";
    /**
     * 400 — the stored-key save body or office is malformed: JSON that does
     * not parse or is too large, an office other than `epo` or `uspto`, or a
     * missing or empty `key` (and `secret` for EPO OPS). Nothing is stored,
     * no office is called, and the body is never logged or echoed.
     */
    readonly invalid_stored_key_input: "invalid_stored_key_input";
    /**
     * 409 — two saves of the same user and office ran at the same time and
     * this one lost twice. Nothing of it is stored; the other save stands.
     * Retry the save.
     */
    readonly stored_key_conflict: "stored_key_conflict";
    /**
     * 429 — the trialing user's daily house-key budget is exhausted (ADR 0017).
     * Carries `remaining: 0`, `resets_at`, `retry_after` + Retry-After. Distinct
     * from `data_keys_required` on purpose: this resets at the next UTC day; the
     * recovery action ("add your own free keys") is the same.
     */
    readonly trial_data_budget_exhausted: "trial_data_budget_exhausted";
    /**
     * Success-envelope WARNING (never an error status): ≥80% of today's trial
     * data budget is used. Carries `remaining` and `resets_at` so an agent can
     * finish its recipe and surface the BYOK nudge before the hard 429.
     */
    readonly trial_data_budget_low: "trial_data_budget_low";
    /**
     * 429 — a License holder's daily live data budget on the House keys is spent
     * (ADR 0026: 300 live calls per office per UTC day, and an allowance of drawing
     * pages). The same fields as `trial_data_budget_exhausted`, which a trialing user
     * keeps getting, plus `allowance` (`calls` | `drawing_pages`). The user's own key
     * for that office lifts the limit.
     */
    readonly live_data_budget_exhausted: "live_data_budget_exhausted";
    /**
     * 503 — the publication index (or the hosted US claims) is not configured on this
     * deployment: no database URL, or a host without the capability. Not retryable on the
     * same deployment. Never a raw database failure.
     */
    readonly publication_index_not_configured: "publication_index_not_configured";
    /** 429 — FlowLeap's own per-identity abuse limit. Carries Retry-After. */
    readonly rate_limited: "rate_limited";
    /** 429 — an UPSTREAM provider rate limit. Carries `service` and, when known, `retry_after` + Retry-After. */
    readonly rate_limit_exceeded: "rate_limit_exceeded";
    /**
     * 410 — the canonical retirement code. Emitted only by the shared helper in
     * ./retirement.ts, with optional structured `successor` and `reason`.
     */
    readonly endpoint_gone: "endpoint_gone";
    /**
     * SUPERSEDED by `endpoint_gone` — no emit site remains. Kept in the closed
     * registry so the name is never reused with a different meaning; stale
     * clients may still match it in old code paths.
     */
    readonly endpoint_retired: "endpoint_retired";
    /**
     * 404 — the endpoint is not switched on for this deployment: the hosted MCP
     * server with MCP_HOSTED_ENABLED off (#494), Remote Access with
     * REMOTE_ACCESS_ENABLED off. Not a retirement: it may exist later.
     */
    readonly endpoint_not_found: "endpoint_not_found";
    /** 503 — transient upstream failure; retry the same request (carries `service`, optional `retry_after`). */
    readonly upstream_unavailable: "upstream_unavailable";
    /**
     * 504 — a slow upstream search did not answer in its time, and the same request sent
     * again will probably time out again. Carries `service`, `retryable`, `timeout_seconds`
     * and `hint` (how to make the request narrower). First used by search_register.
     */
    readonly upstream_timeout: "upstream_timeout";
    /** 4xx/5xx passthrough — the upstream provider reported a failure. */
    readonly upstream_error: "upstream_error";
    /** 500 — unclassified server-side failure (fetch-with-retry catch-all). */
    readonly server_error: "server_error";
    /** Structured "no full text for this office/section" verdict from the fulltext router. */
    readonly FULLTEXT_UNAVAILABLE: "FULLTEXT_UNAVAILABLE";
    /** 503 — no USPTO ODP API key configured server-side and none forwarded. */
    readonly odp_api_key_missing: "odp_api_key_missing";
    /**
     * 503 — `read_application_document` downloaded the IFW document but no OCR
     * can read it: the host has no OCR capability, or its OCR has no key
     * (the backend without MISTRAL_API_KEY). Not retryable until the host is configured.
     */
    readonly ocr_unavailable: "ocr_unavailable";
    /**
     * 4xx/5xx passthrough — ODP reported a failure without its own code.
     * Carries `upstreamRequestIdentifier` when USPTO provided one.
     */
    readonly odp_upstream_error: "odp_upstream_error";
    /** 404 — ODP has no application with that applicationNumberText. */
    readonly application_not_found: "application_not_found";
    /** 404 — ODP has no granted patent with that patentNumber (may be unissued, withdrawn, or not yet ingested). */
    readonly patent_not_found: "patent_not_found";
    /** 422 — the tool input failed schema validation. Carries `issues`. */
    readonly INVALID_INPUT: "INVALID_INPUT";
    /** 404 — no tool by that name. Discovery: GET /v1/tools. */
    readonly UNKNOWN_TOOL: "UNKNOWN_TOOL";
    /** 422 (or upstream status) — the tool ran and failed. */
    readonly TOOL_EXECUTION_ERROR: "TOOL_EXECUTION_ERROR";
    /** 404 — the upstream provider has no such document. */
    readonly NOT_FOUND: "NOT_FOUND";
    /** 429 — upstream rate limit surfaced through a tool (legacy facade spelling). */
    readonly RATE_LIMITED: "RATE_LIMITED";
    /** 500 (or upstream status) — unexpected tool failure. */
    readonly INTERNAL_ERROR: "INTERNAL_ERROR";
    /** OCR-specific tool failure (Mistral Document AI reported an error). */
    readonly OCR_ERROR: "OCR_ERROR";
    /** 503 — the OCR backend is not configured/reachable. */
    readonly SERVICE_UNAVAILABLE: "SERVICE_UNAVAILABLE";
    /**
     * 400 — one or more events in the batch failed the strict activation-event
     * schema (unknown name, unknown/mistyped prop key, empty or oversized
     * batch). Carries `issues`. The batch is all-or-nothing: nothing is stored.
     */
    readonly invalid_activation_event: "invalid_activation_event";
    /**
     * 403 — the caller is not in the `ADMIN_CLERK_USER_IDS` allowlist (ADR 0019).
     * An unset/empty allowlist means nobody is admin, so every caller gets this.
     */
    readonly admin_required: "admin_required";
    /**
     * 403 — the caller has a valid session but `HOSTED_ALLOWLIST` has no entry
     * for their Clerk user id on this workspace (`user_x` or `user_x@<name>`).
     * An unset/empty allowlist admits nobody.
     */
    readonly hosted_not_allowlisted: "hosted_not_allowlisted";
    /**
     * 400 — a pair request body or query is malformed: a hostId that is not a
     * UUID, an empty or over-long label, or a proof that is not 16–256
     * characters of hex or base64. Carries `issues` (paths and messages only;
     * a value is never echoed, it may be a proof).
     */
    readonly invalid_remote_access_input: "invalid_remote_access_input";
    /**
     * 404 — no such pair for this account: unknown, expired, revoked, or
     * another user's. One answer for all four, so a pairId reveals nothing.
     */
    readonly remote_access_pair_not_found: "remote_access_pair_not_found";
    /** 409 — the pair was already claimed by a Viewer. Pair again on the Host. */
    readonly remote_access_pair_already_claimed: "remote_access_pair_already_claimed";
    /**
     * 403 — the claim's proof does not match the offer. Carries `attemptsLeft`;
     * the fifth failure removes the offer (`attemptsLeft: 0`, later claims 404).
     */
    readonly remote_access_proof_invalid: "remote_access_proof_invalid";
    /**
     * 426 — reserved for a future incompatible release: the client build is too
     * old for this server. Defined from day one so clients can implement the
     * branch; NO server code path emits it in PRD 0013.
     */
    readonly client_upgrade_required: "client_upgrade_required";
};
/** Any code from the closed registry. */
export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];
//# sourceMappingURL=error-codes.d.ts.map