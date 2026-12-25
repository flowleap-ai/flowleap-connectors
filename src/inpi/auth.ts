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
import { exchange, failureOfStatus, refusalFailure } from './exchange.js';
import { absorbSessionCookies, INPI_HOST, sessionCookie, sessionCookieHeader, type InpiSession } from './session.js';
import type { InpiExchangeResult } from './types.js';

export const INPI_AUTHENTICATE_URL = `https://${INPI_HOST}/services/uaa/api/authenticate`;
export const INPI_LOGIN_URL = `https://${INPI_HOST}/auth/login`;

export interface InpiAuthClient {
	/** Sign in with the firm's account: two exchanges at most. The session starts again from nothing. */
	signIn(): Promise<InpiExchangeResult<{ readonly signedIn: true }>>;
}

export function createInpiAuthClient(host: ConnectorHost, session: InpiSession): InpiAuthClient {
	return {
		async signIn() {
			const lookup = await host.credentials('inpi');
			if (lookup.status === 'missing') return { ok: false, error: { kind: 'not_configured', message: 'No INPI account is configured.' } };
			if (lookup.status === 'required') return { ok: false, error: { kind: 'keys_required', message: 'The host does not give its INPI account to this caller.' } };
			session.clear();

			const first = await exchange(host, { url: INPI_AUTHENTICATE_URL, method: 'GET', headers: { Accept: 'application/json' } });
			if (!first.ok) return first;
			// Only a 2xx, or a 401 (sign_in_not_started until a usable XSRF-TOKEN says otherwise), may lead to the login.
			const firstFailure = failureOfStatus(first.response, host.now(), 'sign_in_not_started');
			if (firstFailure && firstFailure.kind !== 'sign_in_not_started') return { ok: false, error: firstFailure };
			absorbSessionCookies(session, INPI_AUTHENTICATE_URL, first.response, host.now());
			const xsrf = sessionCookie(session, 'XSRF-TOKEN', host.now());
			// The account was never sent: whatever the status, this is not a refused account.
			if (!xsrf) return { ok: false, error: refusalFailure('sign_in_not_started', first.response.status) };

			const cookie = sessionCookieHeader(session, INPI_LOGIN_URL, [['XSRF-TOKEN', 'XSRF-TOKEN']], host.now());
			const second = await exchange(host, {
				url: INPI_LOGIN_URL,
				method: 'POST',
				headers: {
					Accept: 'application/json',
					'Content-Type': 'application/json',
					'X-XSRF-TOKEN': xsrf,
					...(cookie ? { Cookie: cookie } : {}),
				},
				body: JSON.stringify({ username: lookup.credentials.username, password: lookup.credentials.password, rememberMe: true }),
			});
			if (!second.ok) return second;
			absorbSessionCookies(session, INPI_LOGIN_URL, second.response, host.now());
			const failure = failureOfStatus(second.response, host.now(), 'unauthorized');
			if (failure) {
				session.clear();
				return { ok: false, error: failure };
			}
			if (!session.hasSession()) return { ok: false, error: { kind: 'malformed', message: 'INPI accepted the sign-in but gave no access token.' } };
			return { ok: true, data: { signedIn: true } };
		},
	};
}
