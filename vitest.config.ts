import { defineConfig } from 'vitest/config';

// The package runs its tests on its own, with no setup file and no alias into
// the backend: a test here that needs anything from `src/` of the backend is a
// boundary violation, and the contract test (src/__tests__/contract.test.ts)
// proves the package works with a fake host alone.
export default defineConfig({
	test: {
		globals: true,
		environment: 'node',
		include: ['src/**/*.test.ts', 'cli/**/*.test.ts'],
		testTimeout: 10000,
	},
});
