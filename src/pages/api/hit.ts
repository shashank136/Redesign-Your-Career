import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { isBot, isOwner, parseHit, recordHit } from '../../lib/hits';

export const prerender = false;

const done = (status = 204) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });

// POST from src/scripts/hit.ts (navigator.sendBeacon, text/plain JSON): a page view, or the time spent on one.
// Answers 204 whether it was counted or skipped (owner, bot), so the page learns nothing it doesn't need.
export const POST: APIRoute = async ({ request }) => {
	if (request.headers.get('origin') !== new URL(request.url).origin) return done(403);
	const text = await request.text();
	if (text.length > 1000) return done(413);
	let hit;
	try {
		hit = parseHit(JSON.parse(text));
	} catch {
		hit = null;
	}
	if (!hit) return done(400);
	const ua = request.headers.get('user-agent') ?? '';
	if (isOwner(request) || isBot(ua)) return done();
	const cf = (request as { cf?: { country?: string } }).cf;
	try {
		await recordHit(env.DB, hit, {
			ip: request.headers.get('cf-connecting-ip') ?? '',
			ua,
			country: cf?.country ?? request.headers.get('cf-ipcountry') ?? '',
			ownHost: new URL(request.url).hostname,
		});
	} catch (e) {
		// counting must never break a page; the error stays in the Worker log
		console.error('hit not recorded', e);
	}
	return done();
};
