import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { publicStory } from '../../../../lib/expeditions';

export const prerender = false;

// GET -> one published expedition's story (weeks that are saved and not hidden), or 404.
export const GET: APIRoute = async ({ params }) => {
	const story = await publicStory(env.DB, params.slug ?? '', new Date().toISOString().slice(0, 10));
	return story
		? Response.json(story, { headers: { 'cache-control': 'public, max-age=300' } })
		: Response.json({ error: 'not found' }, { status: 404 });
};
