import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { json, readJson, unauthorized } from '../../../../lib/api-util';
import { createExpedition, parseNewExpedition } from '../../../../lib/expeditions';
import { todayFor } from '../../../../lib/today';

export const prerender = false;

// POST -> start an expedition. At most three can be running; the message says so kindly.
export const POST: APIRoute = async ({ locals, request }) => {
	if (!locals.user) return unauthorized();
	const read = await readJson(request);
	if ('response' in read) return read.response;
	const input = parseNewExpedition(read.body);
	if ('error' in input) return json({ error: input.error }, 400);
	const result = await createExpedition(env.DB, locals.user.id, input, todayFor(request));
	if ('error' in result) return json(result, 409);
	return json({ id: result.expedition.id, slug: result.expedition.slug }, 201);
};
