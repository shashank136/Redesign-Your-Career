// The Worker bindings the API routes use (wrangler.jsonc). Hand-written: the generated `wrangler types`
// file pulls in worker globals that clash with the DOM types the planner needs.
declare module 'cloudflare:workers' {
	interface D1Statement {
		bind(...values: unknown[]): D1Statement;
		first<T>(): Promise<T | null>;
		all<T>(): Promise<{ results: T[] }>;
		run(): Promise<{ meta: { changes: number } }>;
	}
	export const env: {
		DB: { prepare(sql: string): D1Statement; batch(statements: D1Statement[]): Promise<unknown[]> };
		ACCESS_TEAM_DOMAIN: string;
		ME_ACCESS_AUD: string;
		DEV_USER_EMAIL?: string;
		/** For /me/analytics: an API token (secret) and the account id. Both optional: the page says it is not connected. */
		CF_ANALYTICS_TOKEN?: string;
		CF_ACCOUNT_ID?: string;
		CF_ZONE_ID?: string;
		/** Imbalance Review AI (src/lib/review-api.ts): two secrets, plain vars and a KV binding. All optional: missing means the AI is off. */
		OPENROUTER_API_KEY?: string;
		TURNSTILE_SECRET_KEY?: string;
		TURNSTILE_SITE_KEY?: string;
		AI_MODELS?: string;
		AI_DAILY_GLOBAL_CAP?: string;
		AI_DAILY_PER_IP?: string;
		REVIEW_KV?: import('./lib/review-api').KV;
	};
}

declare namespace App {
	interface Locals {
		/** Set by src/middleware.ts on /me and /api/me requests. */
		user?: { id: string; email: string };
	}
}
