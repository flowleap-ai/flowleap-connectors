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
 * sets `XSRF-TOKEN`, and only then sends the login. A 401 or a 2xx without a
 * usable `XSRF-TOKEN` ends the sign-in as `sign_in_not_started` (with that
 * status): the account was never sent, so it is never `unauthorized`. Any other answer
 * (429, 5xx, 3xx, …) ends it with its error. Neither sends the login. That
 * the first call answers 401 is an assumption, to check with a real account.
 * `unauthorized` means only that INPI answered 401 to the login, which carried
 * the account; it is not proof that the keys are wrong (ADR 0043 decision 14:
 * INPI may require an identity). A 401 to the login ends the sign-in: no
 * third call.
 *
 * The base URL is fixed to `https://api-gateway.inpi.fr`. A host that must
 * reach the INPI double rewrites the URL in `host.fetch`, the sign-in
 * included; this client cannot see where a request goes.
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