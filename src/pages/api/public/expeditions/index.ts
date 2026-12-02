import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { publicCards, runningCount } from '../../../../lib/expeditions';

export const prerender = false;

// GET -> published (and ended) expeditions as cards, plus how many are running as a bare number.
export const GET: APIRoute = async () => {
	const today = new Date().toISOString().slice(0, 10);
	const [expeditions, running] = await Promise.all([publicCards(env.DB, today), runningCount(env.DB, today)]);
	return Response.json({ running, expeditions }, { headers: { 'cache-control': 'public, max-age=300' } });
};
