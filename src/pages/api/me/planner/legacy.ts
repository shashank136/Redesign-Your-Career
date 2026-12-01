import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { legacyDoc } from '../../../../lib/planner-api';

export const prerender = false;

// The plan saved by the earlier planner sync under this account's email, or null. Read-only, for a one-time import.
export const GET: APIRoute = async ({ locals }) => {
	if (!locals.user) return Response.json({ error: 'unauthorized' }, { status: 401, headers: { 'cache-control': 'no-store' } });
	return Response.json({ doc: await legacyDoc(env.DB, locals.user.email) }, { headers: { 'cache-control': 'no-store' } });
};
