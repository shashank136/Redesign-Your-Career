// The Worker bindings the API routes use (wrangler.jsonc). Hand-written: the generated `wrangler types`
// file pulls in worker globals that clash with the DOM types the planner needs.
declare module 'cloudflare:workers' {
	interface D1Statement {
		bind(...values: unknown[]): D1Statement;
		first<T>(): Promise<T | null>;
		run(): Promise<{ meta: { changes: number } }>;
	}
	export const env: {
		DB: { prepare(sql: string): D1Statement };
		ACCESS_TEAM_DOMAIN: string;
		ACCESS_AUD: string;
	};
}
