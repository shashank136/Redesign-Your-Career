import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { json, readJson, unauthorized } from '../../../../../lib/api-util';
import { getExpedition, setWeekHidden } from '../../../../../lib/expeditions';
import { todayFor } from '../../../../../lib/today';

export const prerender = false;

// POST { week, hidden } -> hide or show one logged week on the published page.
export const POST: APIRoute = async ({ locals, request, params }) => {
	if (!locals.user) return unauthorized();
	const read = await readJson(request, 1024);
	if ('response' in read) return read.response;
	const b = read.body as { week?: unknown; hidden?: unknown };
	if (!Number.isInteger(b.week) || typeof b.hidden !== 'boolean') return json({ error: 'bad body' }, 400);
	const exp = await getExpedition(env.DB, locals.user.id, params.slug ?? '', todayFor(request));
	if (!exp) return json({ error: 'not found' }, 404);
	return (await setWeekHidden(env.DB, exp, b.week as number, b.hidden)) ? json({ ok: true }) : json({ error: 'That week has no log yet.' }, 404);
};
