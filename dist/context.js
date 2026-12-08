/*---------------------------------------------------------------------------------------------
 *  The per-instance context (ADR 0019 C1).
 *
 *  `createConnectors(host)` makes one of these and binds every client function
 *  to it. It carries the host and the state the clients keep per instance —
 *  state that used to be module-global in the backend and must not be shared
 *  between two hosts in one process: the OPS access-token cache (one entry per
 *  credential), the OPS throttle buckets (one scope per credential), and the
 *  ODP citation search's request spacing.
 *
 *  Every client function takes the context as its FIRST parameter. That keeps
 *  each module a set of plain functions a test can replace by file path, and
 *  keeps the instance explicit instead of ambient.
 *--------------------------------------------------------------------------------------------*/
export function createContext(host) {
    return {
        host,
        state: {
            ops: { tokens: new Map(), throttleScopes: new Map() },
            odp: { lastCitationRequestAt: 0 },
        },
    };
}
//# sourceMappingURL=context.js.map