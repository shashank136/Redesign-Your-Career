// POST /api/review: the AI polish for the Imbalance Review. Secrets come only from the Worker env and never leave
// this file: not logged, not returned. Every failure answers { fallback: <code> } and the page keeps its
// rule-based review.
import { buildFacts } from './review/facts';
import { buildPrompt } from './review/prompt';
import type { Review } from './review/templates';
import { MAX_BODY, parseAiReviews, parseReviewRequest, type ReviewRequest } from './review/validate';

export interface KV {
	get(key: string): Promise<string | null>;
	put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}

export interface ReviewEnv {
	OPENROUTER_API_KEY?: string;
	TURNSTILE_SECRET_KEY?: string;
	TURNSTILE_SITE_KEY?: string;
	AI_MODELS?: string;
	/** Cloudflare Workers AI: the binding and the model id ("@cf/…"), tried before OpenRouter */
	AI?: { run(model: string, inputs: Record<string, unknown>): Promise<unknown> };
	WORKERS_AI_MODEL?: string;
	AI_DAILY_GLOBAL_CAP?: string;
	AI_DAILY_PER_IP?: string;
	/** the signed-in owner's own daily AI reviews (/api/me/review), counted apart from the public cap */
	AI_DAILY_OWNER_CAP?: string;
	REVIEW_KV?: KV;
}

export type Fallback = 'ai_off' | 'bot_check' | 'quota' | 'bad_request' | 'ai_error' | 'ai_busy' | 'failed_checks';

const OPENROUTER = 'https://openrouter.ai/api/v1/chat/completions';
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TWO_DAYS = 2 * 24 * 60 * 60;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
/** One line per outcome for Workers Logs / `wrangler tail`: codes, statuses and model ids only; never keys, headers or text. */
type Log = (fields: Record<string, unknown>) => void;
const logFor = (route: string): Log => (fields) => console.log(JSON.stringify({ route, ...fields }));
const log = logFor('api/review');
const fallback = (code: Fallback, status = 200, detail: Record<string, unknown> = {}, extra: Record<string, unknown> = {}, to: Log = log) => {
	to({ fallback: code, ...detail });
	return json({ fallback: code, ...extra }, status);
};

/** Only free models, so a typo in the config can never cost money. */
export const freeModels = (list = '') =>
	list
		.split(',')
		.map((m) => m.trim())
		.filter((m) => /^[\w.~/-]+:free$/.test(m));

/** The Workers AI model, when the binding is there and the id looks like one of Cloudflare's. */
const workersModel = (env: ReviewEnv) => (env.AI && /^@cf\/[\w.\/-]+$/.test(env.WORKERS_AI_MODEL ?? '') ? env.WORKERS_AI_MODEL! : null);

const cap = (v: string | undefined) => (/^\d+$/.test(v ?? '') ? Number(v) : 0);

/** The AI is on only when every secret, setting and binding it needs is there. */
export function reviewConfig(env: ReviewEnv): { enabled: boolean; siteKey: string | null } {
	const model = !!(env.OPENROUTER_API_KEY && freeModels(env.AI_MODELS).length) || !!workersModel(env);
	const enabled = !!(model && env.TURNSTILE_SECRET_KEY && env.TURNSTILE_SITE_KEY && env.REVIEW_KV && cap(env.AI_DAILY_GLOBAL_CAP) && cap(env.AI_DAILY_PER_IP));
	return { enabled, siteKey: enabled ? env.TURNSTILE_SITE_KEY! : null };
}

/** The owner's page: no Turnstile, only a model, the KV counter and the owner's own cap. */
export function ownerReviewConfig(env: ReviewEnv): { enabled: boolean; cap: number } {
	const model = !!(env.OPENROUTER_API_KEY && freeModels(env.AI_MODELS).length) || !!workersModel(env);
	const owner = cap(env.AI_DAILY_OWNER_CAP);
	return { enabled: !!(model && env.REVIEW_KV && owner), cap: owner };
}

const ownerKey = (now: Date) => `owner:${now.toISOString().slice(0, 10)}`;

/** GET /api/me/review: whether the AI is on for the owner, and how many of today's owner reviews are left. */
export async function ownerReviewStatus(env: ReviewEnv, now = new Date()) {
	const config = ownerReviewConfig(env);
	if (!config.enabled) return { enabled: false, left: 0, cap: 0 };
	const used = Number(await env.REVIEW_KV!.get(ownerKey(now))) || 0;
	return { enabled: true, left: Math.max(0, config.cap - used), cap: config.cap };
}

/**
 * POST /api/me/review: the same AI step for the signed-in owner. Only reachable behind Cloudflare Access and guardMe()
 * (src/middleware.ts; the route refuses again without a user). No Turnstile and no per-IP cap; its own daily counter, which
 * nothing on /api/review reads or writes, and it does not count toward the public cap.
 */
export async function handleOwnerReview(request: Request, env: ReviewEnv, fetcher: typeof fetch = fetch, now = new Date()): Promise<Response> {
	const olog = logFor('api/me/review');
	if (request.headers.get('origin') !== new URL(request.url).origin) return json({ error: 'forbidden' }, 403);
	const config = ownerReviewConfig(env);
	if (!config.enabled) return fallback('ai_off', 200, {}, {}, olog);
	const input = await readInput(request, true);
	if (input instanceof Response) return input;
	const kv = env.REVIEW_KV!;
	const key = ownerKey(now);
	const used = Number(await kv.get(key)) || 0;
	if (used >= config.cap) return fallback('quota', 200, { cap: 'owner' }, { left: 0, cap: config.cap }, olog);
	await kv.put(key, String(used + 1), { expirationTtl: TWO_DAYS });
	const left = { left: config.cap - used - 1, cap: config.cap };
	const body = await polishCards(input, env, fetcher, olog);
	return 'fallback' in body ? fallback(body.fallback, 200, body.detail, left, olog) : json({ ...body, ...left });
}

/** The request body, parsed and checked, or the refusal. */
async function readInput(request: Request, owner = false) {
	const bad = (status: number) => fallback('bad_request', status, {}, {}, logFor(owner ? 'api/me/review' : 'api/review'));
	const text = await request.text();
	if (text.length > MAX_BODY) return bad(413);
	let body: unknown;
	try {
		body = JSON.parse(text);
	} catch {
		return bad(400);
	}
	return parseReviewRequest(body, owner) ?? bad(400);
}

async function sha256(text: string) {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

export async function handleReview(request: Request, env: ReviewEnv, fetcher: typeof fetch = fetch, now = new Date()): Promise<Response> {
	if (request.headers.get('origin') !== new URL(request.url).origin) return json({ error: 'forbidden' }, 403);
	if (!reviewConfig(env).enabled) return fallback('ai_off');

	const input = await readInput(request);
	if (input instanceof Response) return input;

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

	await Promise.all([kv.put(ipKey, String(ipCount + 1), { expirationTtl: TWO_DAYS }), kv.put(globalKey, String(globalCount + 1), { expirationTtl: TWO_DAYS })]);
	const body = await polishCards(input, env, fetcher, log);
	return 'fallback' in body ? fallback(body.fallback, 200, body.detail) : json(body);
}

/** The AI step shared by both routes: the server-built prompt, Workers AI then the free models, and the per-card move checks. */
async function polishCards(input: ReviewRequest, env: ReviewEnv, fetcher: typeof fetch, log: Log): Promise<{ fallback: Fallback; detail?: Record<string, unknown> } | { provider: string; reviews: ({ id: number } & Review)[] }> {
	const facts = input.positions.map(buildFacts);
	const { system, user } = buildPrompt({ side: input.side, positions: facts }, true);
	// one model at a time, fastest first: each gets START_MS to start answering, all of them TOTAL_MS
	const deadline = Date.now() + TOTAL_MS;
	let answer: string | null = null;
	let provider = '';
	let busy = false;
	const cf = workersModel(env);
	if (cf) {
		const tried = await askWorkersAi(env.AI!, cf, system, user, maxTokens(facts.length), deadline);
		log({ provider: 'workers-ai', model: cf, ms: tried.ms, outcome: tried.outcome, ...tried.usage });
		if (tried.content !== undefined) [answer, provider] = [tried.content, 'Cloudflare Workers AI'];
	}
	for (const model of answer === null && env.OPENROUTER_API_KEY ? freeModels(env.AI_MODELS) : []) {
		if (deadline - Date.now() < 2_000) break;
		const tried = await ask(fetcher, env.OPENROUTER_API_KEY!, model, system, user, maxTokens(facts.length), deadline);
		log({ model, ttfb_ms: tried.ttfb, outcome: tried.outcome });
		if (tried.content !== undefined) {
			[answer, provider] = [tried.content, 'OpenRouter'];
			break;
		}
		busy ||= tried.outcome === 'no_start' || tried.outcome === 'cut' || tried.outcome === 'http_429';
	}
	if (answer === null) return { fallback: busy ? 'ai_busy' : 'ai_error' };
	const checked = parseAiReviews(answer, facts);
	if (typeof checked === 'string') return { fallback: 'failed_checks', detail: { reason: checked } };
	// card, check and move only: never the AI's text
	for (const f of checked.failed) log({ card: f.id, check: f.check, ...(f.move ? { move: f.move } : {}) });
	if (!checked.reviews.size) return { fallback: 'failed_checks' };
	log({ ok: true, provider, cards: checked.reviews.size, of: facts.length });
	return { provider, reviews: [...checked.reviews].map(([id, review]) => ({ id, ...review })) };
}

/** How long a model may take to start answering, and the whole AI step. */
export const START_MS = 15_000;
export const TOTAL_MS = 44_000;
/** Room for the answer: six short fields per card (about 450 tokens of JSON), plus a little reasoning the models may still do. */
export const maxTokens = (cards: number) => 600 * cards + 400;

/** Workers AI, not streamed (it answers in about a second): its whole answer, and the neurons and tokens it reports. */
async function askWorkersAi(ai: NonNullable<ReviewEnv['AI']>, model: string, system: string, user: string, max: number, deadline: number) {
	const started = Date.now();
	let timer = 0 as unknown as ReturnType<typeof setTimeout>;
	const late = new Promise<'late'>((r) => (timer = setTimeout(() => r('late'), Math.min(WORKERS_AI_MS, deadline - started - 15_000))));
	try {
		const res = (await Promise.race([
			ai.run(model, { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: max, reasoning_effort: 'low', response_format: { type: 'json_object' } }),
			late,
		])) as 'late' | { response?: unknown; choices?: { message?: { content?: unknown }; finish_reason?: unknown }[]; usage?: { neurons?: number; prompt_tokens?: number; completion_tokens?: number } };
		const ms = Date.now() - started;
		if (res === 'late') return { ms, outcome: 'timeout' };
		const usage = { neurons: res.usage?.neurons === undefined ? undefined : Math.round(res.usage.neurons), tokens_in: res.usage?.prompt_tokens, tokens_out: res.usage?.completion_tokens };
		const raw = res.choices?.[0]?.message?.content ?? res.response;
		const content = typeof raw === 'string' ? raw : raw && typeof raw === 'object' ? JSON.stringify(raw) : '';
		if (res.choices?.[0]?.finish_reason === 'length') return { ms, outcome: 'length', usage };
		return content ? { ms, outcome: 'answered', usage, content } : { ms, outcome: 'empty', usage };
	} catch {
		return { ms: Date.now() - started, outcome: 'error' };
	} finally {
		clearTimeout(timer);
	}
}

/** Workers AI's own limit, leaving 15 s for one OpenRouter model after it. */
export const WORKERS_AI_MS = 20_000;

type Attempt = { ttfb: number | null; outcome: string; content?: string };

/** One model, streamed: the time to its first data chunk, and its whole answer if it finished before `deadline`. */
async function ask(fetcher: typeof fetch, key: string, model: string, system: string, user: string, max: number, deadline: number): Promise<Attempt> {
	const started = Date.now();
	const stop = new AbortController();
	let timer = setTimeout(() => stop.abort(), Math.min(START_MS, deadline - started));
	let ttfb: number | null = null;
	try {
		const res = await fetcher(OPENROUTER, {
			method: 'POST',
			headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'HTTP-Referer': 'https://themindtrail.com', 'X-Title': 'The Mindtrail imbalance review' },
			body: JSON.stringify({
				model,
				stream: true,
				response_format: { type: 'json_object' },
				reasoning: { effort: 'low', exclude: true },
				max_tokens: max,
				messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
			}),
			signal: stop.signal,
		});
		if (!res.ok || !res.body) return { ttfb: Date.now() - started, outcome: `http_${res.status}` };
		const reader = res.body.getReader();
		const decoder = new TextDecoder();
		let buffer = '';
		let content = '';
		let finish: unknown = null;
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			buffer += decoder.decode(value, { stream: true });
			let nl: number;
			while ((nl = buffer.indexOf('\n')) >= 0) {
				const line = buffer.slice(0, nl).trim();
				buffer = buffer.slice(nl + 1);
				// ": OPENROUTER PROCESSING" keep-alives are comments, not an answer starting
				if (!line.startsWith('data:')) continue;
				const data = line.slice(5).trim();
				if (ttfb === null) {
					ttfb = Date.now() - started;
					clearTimeout(timer);
					timer = setTimeout(() => stop.abort(), deadline - Date.now());
				}
				if (data === '[DONE]') continue;
				let chunk: { choices?: { delta?: { content?: string }; finish_reason?: unknown }[]; error?: unknown };
				try {
					chunk = JSON.parse(data);
				} catch {
					continue;
				}
				const parsed = chunk;
				if (parsed.error) return { ttfb, outcome: 'error' };
				content += parsed.choices?.[0]?.delta?.content ?? '';
				finish = parsed.choices?.[0]?.finish_reason ?? finish;
			}
		}
		if (finish === 'length') return { ttfb, outcome: 'length' };
		return content ? { ttfb, outcome: 'answered', content } : { ttfb, outcome: 'empty' };
	} catch {
		return { ttfb, outcome: stop.signal.aborted ? (ttfb === null ? 'no_start' : 'cut') : 'unreachable' };
	} finally {
		clearTimeout(timer);
	}
}
