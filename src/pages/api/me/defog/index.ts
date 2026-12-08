import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { json, unauthorized } from '../../../../lib/api-util';
import { listPages } from '../../../../lib/defog-api';

export const prerender = false;

// GET -> { pages: [{ day, text, updatedAt, deleted? }] }: all of the signed-in user's Defog pages, deletions included.
export const GET: APIRoute = async ({ locals }) => {
	if (!locals.user) return unauthorized();
	return json({ pages: await listPages(env.DB, locals.user.id) });
};
