import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { json, readJson, unauthorized } from '../../../../../lib/api-util';
import { setPublished } from '../../../../../lib/expeditions';
import { todayFor } from '../../../../../lib/today';

export const prerender = false;

// POST { publish: boolean } -> publish (only once ended) or take it back to private.
export const POST: APIRoute = async ({ locals, request, params }) => {
	if (!locals.user) return unauthorized();
	const read = await readJson(request, 1024);
	if ('response' in read) return read.response;
	const b = read.body as { publish?: unknown };
	if (typeof b.publish !== 'boolean') return json({ error: 'bad body' }, 400);
	const r = await setPublished(env.DB, locals.user.id, params.slug ?? '', b.publish, todayFor(request));
	if (r === 'not-found') return json({ error: 'not found' }, 404);
	if (r === 'not-ended') return json({ error: 'You can publish once the expedition has ended.' }, 409);
	return json({ ok: true, published: b.publish });
};
