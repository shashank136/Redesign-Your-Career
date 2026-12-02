import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { env } from 'cloudflare:workers';
import { SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { publishedFeedItems } from '../lib/expeditions';
import { getNotes } from '../lib/notes';

// Rendered on request: notes plus the expeditions the owner has published ("Expedition: Chess — the full story").
export const prerender = false;

export async function GET(context: APIContext) {
	const [posts, expeditions] = await Promise.all([getNotes(), publishedFeedItems(env.DB, new Date().toISOString().slice(0, 10)).catch(() => [])]);
	const response = await rss({
		title: SITE_TITLE,
		description: SITE_DESCRIPTION,
		site: context.site ?? 'https://themindtrail.com',
		items: [
			...posts.map((post) => ({ title: post.data.title, description: post.data.description, pubDate: post.data.pubDate, link: `/blog/${post.id}/` })),
			...expeditions.map((e) => ({ title: `Expedition: ${e.title} — the full story`, description: e.goal || `The full story of ${e.title}.`, pubDate: new Date(e.publishedAt), link: `/expeditions/${e.slug}/` })),
		].sort((a, b) => b.pubDate.valueOf() - a.pubDate.valueOf()),
	});
	response.headers.set('cache-control', 'public, max-age=300');
	return response;
}
