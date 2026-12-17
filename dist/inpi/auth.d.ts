/**
 * The INPI authentication client (ADR 0043 decision 14): only the two
 * documented calls of the sign-in (source 1, §3.6 and §3.7), and never
 * `x-forwarded-for`. It takes no identity. The test of the connection uses
 * only this client.
 *
 *   1. `GET …/services/uaa/api/authenticate` gives the `XSRF-TOKEN` cookie;
 *   2. `POST …/auth/login` with `X-XSRF-TOKEN` and the account gives
 *      `access_token` and `refresh_token`.
 *
 * The first call may answer 401: the client expects a 401 (or a 2xx) that
 * sets `XSRF-TOKEN`, and only then sends the login. A 401 without that cookie
 * ends the sign-in as `unauthorized`; any other answer (429, 5xx, 3xx, …)
 * ends it with its error; neither sends the login. That the first call
 * answers 401 is an assumption, to check with a real account. A 401 to the
 * login ends the sign-in: no third call.
 */
import type { ConnectorHost } from '../host.js';
import { type InpiSession } from './session.js';
import type { InpiExchangeResult } from './types.js';
export declare const INPI_AUTHENTICATE_URL = "https://api-gateway.inpi.fr/services/uaa/api/authenticate";
export declare const INPI_LOGIN_URL = "https://api-gateway.inpi.fr/auth/login";
export interface InpiAuthClient {
    /** Sign in with the firm's account: two exchanges at most. The session starts again from nothing. */
    signIn(): Promise<InpiExchangeResult<{
        readonly signedIn: true;
    }>>;
}
export declare function createInpiAuthClient(host: ConnectorHost, session: InpiSession): InpiAuthClient;
//# sourceMappingURL=auth.d.ts.map