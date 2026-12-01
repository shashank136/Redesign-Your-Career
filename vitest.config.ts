import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: { include: ['src/**/__tests__/**/*.test.ts'] },
	// the API routes import the Workers-only module; tests use a stand-in whose `env.DB` a test sets
	resolve: { alias: { 'cloudflare:workers': fileURLToPath(new URL('./src/lib/__tests__/cf-stub.ts', import.meta.url)) } },
});
