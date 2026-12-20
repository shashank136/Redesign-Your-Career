// POST /api/review: the AI polish for the Imbalance Review. Secrets come only from the Worker env and never leave
// this file: not logged, not returned. Every failure answers { fallback: <code> } and the page keeps its
// rule-based review.
import { buildFacts } from './review/facts';
import { buildPrompt } from './review/prompt';
import { MAX_BODY, parseAiReviews, parseReviewRequest } from './review/validate';

export interface KV {
	get(key: string): Promise<string | null>;
	put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}

export interface ReviewEnv {
	OPENROUTER_API_KEY?: string;
	TURNSTILE_SECRET_KEY?: string;
	TURNSTILE_SITE_KEY?: string;
	AI_MODELS?: string;
	AI_DAILY_GLOBAL_CAP?: string;
	AI_DAILY_PER_IP?: string;
	REVIEW_KV?: KV;
}

export type Fallback = 'ai_off' | 'bot_check' | 'quota' | 'bad_request' | 'ai_error' | 'failed_checks';

const OPENROUTER = 'https://openrouter.ai/api/v1/chat/completions';
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TWO_DAYS = 2 * 24 * 60 * 60;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
/** One line per outcome for Workers Logs / `wrangler tail`: codes, statuses and model ids only; never keys, headers or text. */
const log = (fields: Record<string, unknown>) => console.log(JSON.stringify({ route: 'api/review', ...fields }));
const fallback = (code: Fallback, status = 200, detail: Record<string, unknown> = {}) => {
	log({ fallback: code, ...detail });
	return json({ fallback: code }, status);
};

/** Only free models, so a typo in the config can never cost money. */
export const freeModels = (list = '') =>
	list
		.split(',')
		.map((m) => m.trim())
		.filter((m) => /^[\w.~/-]+:free$/.test(m));

const cap = (v: string | undefined) => (/^\d+$/.test(v ?? '') ? Number(v) : 0);

/** The AI is on only when every secret, setting and binding it needs is there. */
export function reviewConfig(env: ReviewEnv): { enabled: boolean; siteKey: string | null } {
	const enabled = !!(env.OPENROUTER_API_KEY && env.TURNSTILE_SECRET_KEY && env.TURNSTILE_SITE_KEY && env.REVIEW_KV && freeModels(env.AI_MODELS).length && cap(env.AI_DAILY_GLOBAL_CAP) && cap(env.AI_DAILY_PER_IP));
	return { enabled, siteKey: enabled ? env.TURNSTILE_SITE_KEY! : null };
}

async function sha256(text: string) {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

export async function handleReview(request: Request, env: ReviewEnv, fetcher: typeof fetch = fetch, now = new Date()): Promise<Response> {
	if (request.headers.get('origin') !== new URL(request.url).origin) return json({ error: 'forbidden' }, 403);
	if (!reviewConfig(env).enabled) return fallback('ai_off');

	const text = await request.text();
	if (text.length > MAX_BODY) return fallback('bad_request', 413);
	let body: unknown;
	try {
		body = JSON.parse(text);
	} catch {
		return fallback('bad_request', 400);
	}
	const input = parseReviewRequest(body);
	if (!input) return fallback('bad_request', 400);

	const ip = request.headers.get('cf-connecting-ip') ?? '';
	const verify = await fetcher(SITEVERIFY, { method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY!, response: input.token, remoteip: ip }) }).catch(() => null);
	const verdict = verify?.ok ? ((await verify.json().catch(() => null)) as { success?: boolean } | null) : null;
	if (!verdict?.success) return fallback('bot_check', 200, { siteverify: verify?.status ?? 'unreachable' });

	// Daily caps. The IP is stored hashed. shortcut: KV is eventually consistent, so a burst can overshoot a cap by a few calls; use a Durable Object if that ever matters.
	const kv = env.REVIEW_KV!;
	const day = now.toISOString().slice(0, 10);
	const ipKey = `ip:${await sha256(ip)}:${day}`;
	const globalKey = `global:${day}`;
	const [ipCount, globalCount] = (await Promise.all([kv.get(ipKey), kv.get(globalKey)])).map((v) => Number(v) || 0);
	if (ipCount >= cap(env.AI_DAILY_PER_IP)) return fallback('quota', 200, { cap: 'ip' });
	if (globalCount >= cap(env.AI_DAILY_GLOBAL_CAP)) return fallback('quota', 200, { cap: 'global' });

	const facts = input.positions.map(buildFacts);
	const { system, user } = buildPrompt({ side: input.side, positions: facts });
	await Promise.all([kv.put(ipKey, String(ipCount + 1), { expirationTtl: TWO_DAYS }), kv.put(globalKey, String(globalCount + 1), { expirationTtl: TWO_DAYS })]);
	const started = Date.now();
	const res = await fetcher(OPENROUTER, {
		method: 'POST',
		headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY}`, 'content-type': 'application/json', 'HTTP-Referer': 'https://themindtrail.com', 'X-Title': 'The Mindtrail imbalance review' },
		// The free models all reason before answering, and reasoning counts against max_tokens: keep it short and
		// leave room for the JSON (1200 tokens once ran out before any answer: finish "length", no content).
		body: JSON.stringify({
			models: freeModels(env.AI_MODELS),
			response_format: { type: 'json_object' },
			reasoning: { effort: 'low', exclude: true },
			max_tokens: 6000,
			messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
		}),
		signal: AbortSignal.timeout(40_000),
	}).catch((e: Error) => ({ failed: e?.name === 'TimeoutError' ? 'timeout' : 'unreachable' }) as const);
	if ('failed' in res) return fallback('ai_error', 200, { upstream: res.failed, ms: Date.now() - started });
	if (!res.ok) return fallback(res.status === 429 ? 'quota' : 'ai_error', 200, { upstream: res.status, ms: Date.now() - started });
	let read = 'ok';
	const data = (await res.json().catch((e: Error) => ((read = e?.name === 'TimeoutError' ? 'timeout' : 'unreadable'), null))) as { model?: unknown; choices?: { finish_reason?: unknown; message?: { content?: unknown } }[] } | null;
	const content = data?.choices?.[0]?.message?.content;
	const checked = typeof content === 'string' ? parseAiReviews(content, facts) : 'no_content';
	const meta = { model: data?.model, finish: data?.choices?.[0]?.finish_reason, body: read, ms: Date.now() - started };
	if (typeof checked === 'string') return fallback('failed_checks', 200, { reason: checked, ...meta });
	log({ ok: true, ...meta });
	return json({ reviews: [...checked].map(([id, review]) => ({ id, ...review })) });
}
