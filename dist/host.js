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
/** The office of a provider, for events and the typed key errors. */
export function officeOf(provider) {
    return provider === 'epoOps' ? 'epo' : 'uspto';
}
//# sourceMappingURL=host.js.map