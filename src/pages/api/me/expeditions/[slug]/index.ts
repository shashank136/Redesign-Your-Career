import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { json, unauthorized } from '../../../../../lib/api-util';
import { deleteExpedition } from '../../../../../lib/expeditions';

export const prerender = false;

// DELETE -> remove the expedition and its weekly logs. Time blocks stay (they just lose the expedition tag).
export const DELETE: APIRoute = async ({ locals, params }) => {
	if (!locals.user) return unauthorized();
	return (await deleteExpedition(env.DB, locals.user.id, params.slug ?? '')) ? json({ ok: true }) : json({ error: 'not found' }, 404);
};
