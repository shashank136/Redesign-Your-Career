import type { APIRoute } from 'astro';

export const prerender = false;

// The middleware has already checked the sign-in; this also refuses if it somehow did not run.
export const GET: APIRoute = ({ locals }) =>
	locals.user
		? Response.json(locals.user, { headers: { 'cache-control': 'no-store' } })
		: Response.json({ error: 'unauthorized' }, { status: 401, headers: { 'cache-control': 'no-store' } });
