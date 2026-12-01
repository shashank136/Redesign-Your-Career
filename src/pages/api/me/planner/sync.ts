import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { applySync, parseSyncBody } from '../../../../lib/planner-api';

export const prerender = false;

const MAX_BYTES = 512 * 1024;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

// POST { day, tasks, blocks } -> saves the changed items for that day (newest updated_at wins per item).
export const POST: APIRoute = async ({ locals, request }) => {
	if (!locals.user) return json({ error: 'unauthorized' }, 401);
	const text = await request.text();
	if (text.length > MAX_BYTES) return json({ error: 'too large' }, 413);
	let body: unknown;
	try {
		body = JSON.parse(text);
	} catch {
		return json({ error: 'bad json' }, 400);
	}
	const parsed = parseSyncBody(body);
	if ('error' in parsed) return json({ error: parsed.error }, 400);
	await applySync(env.DB, locals.user.id, parsed.day, parsed.data);
	return json({ ok: true });
};
