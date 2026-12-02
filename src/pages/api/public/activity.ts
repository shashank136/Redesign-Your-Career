import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { activity } from '../../../lib/expeditions';

export const prerender = false;

// GET ?year=YYYY -> [{ date, count }]: per day, how many expeditions had a done session. Dates and numbers only.
export const GET: APIRoute = async ({ url }) => {
	const year = Number(url.searchParams.get('year') ?? new Date().getUTCFullYear());
	if (!Number.isInteger(year) || year < 2000 || year > 2100) return Response.json({ error: 'bad year' }, { status: 400 });
	const rows = await activity(env.DB, `${year}-01-01`, `${year}-12-31`);
	return Response.json(rows, { headers: { 'cache-control': 'public, max-age=300' } });
};
