import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { json, readJson, unauthorized } from '../../../../lib/api-util';
import { parseDelete, parsePut, savePage } from '../../../../lib/defog-api';
import { MAX_TEXT } from '../../../../scripts/defog/pages';

export const prerender = false;

// JSON escaping can make text up to 6x longer (\u0000-style escapes); anything bigger can't be a valid page.
const MAX_BODY = MAX_TEXT * 6 + 1000;

// PUT { text, updatedAt } -> saves the day's page unless the server holds a newer version.
export const PUT: APIRoute = async ({ locals, params, request }) => {
	if (!locals.user) return unauthorized();
	const read = await readJson(request, MAX_BODY);
	if ('response' in read) return read.response;
	const page = parsePut(params.day ?? '', read.body);
	if ('error' in page) return json({ error: page.error }, page.error === 'text too long' ? 413 : 400);
	await savePage(env.DB, locals.user.id, page);
	return json({ ok: true });
};

// DELETE ?updatedAt=ISO -> deletes the day's page on every device (kept as a marker), unless the server's is newer.
export const DELETE: APIRoute = async ({ locals, params, url }) => {
	if (!locals.user) return unauthorized();
	const page = parseDelete(params.day ?? '', url.searchParams.get('updatedAt'));
	if ('error' in page) return json({ error: page.error }, 400);
	await savePage(env.DB, locals.user.id, page);
	return json({ ok: true });
};
