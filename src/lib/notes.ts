import { getCollection } from 'astro:content';

/** Published notes, newest first. Drafts are left out everywhere through this one function. */
export async function getNotes() {
	const posts = await getCollection('blog', ({ data }) => !data.draft);
	return posts.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}
