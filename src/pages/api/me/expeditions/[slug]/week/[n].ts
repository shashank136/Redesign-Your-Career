import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { json, readJson, unauthorized } from '../../../../../../lib/api-util';
import { getExpedition, parseLogInput, saveLog } from '../../../../../../lib/expeditions';
import { todayFor } from '../../../../../../lib/today';

export const prerender = false;

// PUT -> save one weekly log (autosave sends status "draft", "Save week" sends "saved").
export const PUT: APIRoute = async ({ locals, request, params }) => {
	if (!locals.user) return unauthorized();
	const read = await readJson(request);
	if ('response' in read) return read.response;
	const input = parseLogInput(read.body);
	if ('error' in input) return json({ error: input.error }, 400);
	const exp = await getExpedition(env.DB, locals.user.id, params.slug ?? '', todayFor(request));
	if (!exp) return json({ error: 'not found' }, 404);
	const result = await saveLog(env.DB, exp, Number(params.n), input);
	return result === 'ok' ? json({ ok: true }) : json({ error: 'No such week.' }, 400);
};
