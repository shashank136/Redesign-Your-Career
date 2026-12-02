import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { json, readJson, unauthorized } from '../../../../../lib/api-util';
import { setReview } from '../../../../../lib/expeditions';
import { todayFor } from '../../../../../lib/today';

export const prerender = false;

// PUT { review } -> the end-of-expedition review (only once it has ended).
export const PUT: APIRoute = async ({ locals, request, params }) => {
	if (!locals.user) return unauthorized();
	const read = await readJson(request, 40 * 1024);
	if ('response' in read) return read.response;
	const b = read.body as { review?: unknown };
	if (typeof b.review !== 'string') return json({ error: 'bad body' }, 400);
	const r = await setReview(env.DB, locals.user.id, params.slug ?? '', b.review, todayFor(request));
	if (r === 'not-found') return json({ error: 'not found' }, 404);
	if (r === 'not-ended') return json({ error: 'The review opens when the expedition ends.' }, 409);
	if (r === 'too-long') return json({ error: 'The review is too long.' }, 400);
	return json({ ok: true });
};
