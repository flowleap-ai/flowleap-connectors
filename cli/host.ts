/**
 * The host of the test CLI: the keys come from the environment, the network
 * from `fetch`. The package itself reads no environment; this host does.
 */
import type { ConnectorHost, ConnectorProvider, CredentialLookup, ConnectorCredentialMap } from '../src/index.js';

export type Env = Readonly<Record<string, string | undefined>>;
export type Fetch = (input: string | URL, init?: RequestInit) => Promise<Response>;

/** The environment variables of each provider. The names match the backend and the Go DPMA client. */
export const KEY_VARIABLES: Readonly<Record<ConnectorProvider, readonly string[]>> = {
	epoOps: ['EPO_CLIENT_ID', 'EPO_CLIENT_SECRET'],
	usptoOdp: ['USPTO_ODP_API_KEY'],
	semanticScholar: ['SEMANTIC_SCHOLAR_API_KEY'],
	mistral: ['MISTRAL_API_KEY'],
	dpma: ['DPMA_CONNECT_PLUS_USERNAME', 'DPMA_CONNECT_PLUS_PASSWORD'],
	inpi: ['INPI_USERNAME', 'INPI_PASSWORD'],
};

function value(env: Env, name: string): string | undefined {
	const text = env[name]?.trim();
	return text ? text : undefined;
}

/** True when the environment holds every variable of the provider. */
export function hasKeys(env: Env, provider: ConnectorProvider): boolean {
	return KEY_VARIABLES[provider].every((name) => value(env, name) !== undefined);
}

function fromEnv<P extends ConnectorProvider>(env: Env, provider: P): ConnectorCredentialMap[P] | undefined {
	if (!hasKeys(env, provider)) return undefined;
	const [first, second] = KEY_VARIABLES[provider].map((name) => value(env, name) as string);
	const byProvider: { [K in ConnectorProvider]: () => ConnectorCredentialMap[K] } = {
		epoOps: () => ({ consumerKey: first, consumerSecret: second }),
		usptoOdp: () => ({ apiKey: first }),
		semanticScholar: () => ({ apiKey: first }),
		mistral: () => ({ apiKey: first }),
		dpma: () => ({ username: first, password: second }),
		inpi: () => ({ username: first, password: second }),
	};
	return byProvider[provider]() as ConnectorCredentialMap[P];
}

export interface CliHostOptions {
	readonly env: Env;
	readonly fetch: Fetch;
	/** Write a log line of the clients; absent: warnings and errors only. */
	readonly log: (line: string) => void;
	readonly verbose?: boolean;
	/** Credentials that the mock mode gives in place of the environment. */
	readonly mockCredentials?: Partial<ConnectorCredentialMap>;
}

export function createCliHost(options: CliHostOptions): ConnectorHost {
	const { env, fetch, log, verbose, mockCredentials } = options;
	const line = (level: string, message: string, rest: unknown[]) => log(`${level}: ${[message, ...rest.map((part) => (typeof part === 'string' ? part : JSON.stringify(part)))].join(' ')}\n`);
	return {
		fetch,
		async credentials<P extends ConnectorProvider>(provider: P): Promise<CredentialLookup<P>> {
			const mocked = mockCredentials?.[provider] as ConnectorCredentialMap[P] | undefined;
			const credentials = mocked ?? fromEnv(env, provider);
			if (provider === 'semanticScholar' && !credentials) {
				// Semantic Scholar answers with no key, at a lower rate.
				return { status: 'available', credentials: {} as ConnectorCredentialMap[P], owner: 'user' };
			}
			return credentials ? { status: 'available', credentials, owner: 'user' } : { status: 'missing' };
		},
		logger: {
			info: (message, ...rest) => {
				if (verbose) line('info', message, rest);
			},
			warn: (message, ...rest) => line('warn', message, rest),
			error: (message, ...rest) => line('error', message, rest),
		},
		now: () => Date.now(),
	};
}
