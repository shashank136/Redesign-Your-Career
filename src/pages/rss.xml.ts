import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { env } from 'cloudflare:workers';
import { SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { publishedFeedItems } from '../lib/expeditions';
import { getNotes } from '../lib/notes';

// Rendered on request: notes plus the expeditions the owner has published ("Expedition: Chess — the full story").
export const prerender = false;

/** Root-relative links and images (/planner/, /images/…) made absolute, since feed readers show the HTML elsewhere. */
const absolute = (html: string, site: URL) => html.replace(/(\s(?:href|src)=")\/(?!\/)/g, `$1${site.origin}/`);

export async function GET(context: APIContext) {
	const site = new URL(context.site ?? 'https://themindtrail.com');
	const [posts, expeditions] = await Promise.all([getNotes(), publishedFeedItems(env.DB, new Date().toISOString().slice(0, 10)).catch(() => [])]);
	const response = await rss({
		title: SITE_TITLE,
		description: SITE_DESCRIPTION,
		site,
		items: [
			...posts.map((post) => ({
				title: post.data.title,
				description: post.data.description,
				pubDate: post.data.pubDate,
				link: `/blog/${post.id}/`,
				// the whole note, as rendered from its Markdown (content:encoded)
				...(post.rendered?.html ? { content: absolute(post.rendered.html, site) } : {}),
			})),
			...expeditions.map((e) => ({ title: `Expedition: ${e.title} — the full story`, description: e.goal || `The full story of ${e.title}.`, pubDate: new Date(e.publishedAt), link: `/expeditions/${e.slug}/` })),
		].sort((a, b) => b.pubDate.valueOf() - a.pubDate.valueOf()),
	});
	response.headers.set('cache-control', 'public, max-age=300');
	return response;
}
