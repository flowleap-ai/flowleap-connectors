import { describe, expect, it, vi } from 'vitest';
import { createFakeHost } from '../__tests__/fake-host.js';

/**
 * The cookie jar is bound to the INPI host (ADR 0043 decision 4). This file
 * simulates a client pointed at another host by mistake: the API client is
 * loaded with a look-alike host, while the session keeps its own check. The
 * requests that `host.fetch` receives must carry no INPI cookie or token.
 */
const LOOK_ALIKE = 'api-gateway.inpi.fr.example.test';
vi.mock('./session.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('./session.js')>()), INPI_HOST: LOOK_ALIKE }));

const { absorbSessionCookies, createInpiSession } = await import('./session.js');
const { createInpiApiClient, INPI_PATENTS_API } = await import('./api.js');
const { createSyntheticIdentity } = await import('./identity.js');

// Invented test values: not real tokens.
const SECRETS = ['xsrf-1', 'access-1', 'refresh-1'];

describe('the INPI cookies never leave for another host', () => {
	it('sends no request carrying an INPI cookie or token to a host other than INPI', async () => {
		expect(INPI_PATENTS_API).toContain(LOOK_ALIKE);
		const session = createInpiSession();
		absorbSessionCookies(
			session,
			'https://api-gateway.inpi.fr/auth/login',
			new Response('', {
				headers: [
					['set-cookie', 'XSRF-TOKEN=xsrf-1; Path=/'],
					['set-cookie', 'access_token=access-1; Path=/'],
					['set-cookie', 'refresh_token=refresh-1; Path=/'],
				],
			}),
			Date.now(),
		);
		expect(session.hasSession()).toBe(true);

		const fetch = vi.fn(async () => new Response('', { status: 404 }));
		const host = createFakeHost({ fetch });
		const identity = createSyntheticIdentity({ endpoint: 'double', runKind: 'test', address: '192.0.2.10' });
		const client = createInpiApiClient(host, session, () => identity);
		const results = [await client.getRecord('FR9990042'), await client.search({ collections: ['FR'], query: '[TIT=vanne]', position: 0, size: 20 })];

		for (const [input, init] of fetch.mock.calls as unknown as Array<[string, RequestInit]>) {
			const headers: string[] = [];
			new Headers(init.headers).forEach((value, name) => headers.push(`${name}: ${value}`));
			const sent = `${String(input)}\n${headers.join('\n')}\n${String(init.body ?? '')}`;
			for (const secret of SECRETS) expect(sent, `a request to ${new URL(String(input)).hostname}`).not.toContain(secret);
		}
		for (const result of results) expect(result).toMatchObject({ ok: false, error: { kind: 'no_session' } });
	});
});
