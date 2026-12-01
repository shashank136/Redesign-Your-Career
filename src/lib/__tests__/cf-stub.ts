// Stands in for the Workers-only module `cloudflare:workers` in tests; a test sets `env.DB`.
export const env: { DB?: unknown } = {};
