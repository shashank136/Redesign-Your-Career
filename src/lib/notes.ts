import type { ImageMetadata } from 'astro';
import { getCollection } from 'astro:content';

/** Published notes, newest first. Drafts are left out everywhere through this one function. */
export async function getNotes() {
	const posts = await getCollection('blog', ({ data }) => !data.draft);
	return posts.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

/** Reading time at 230 words a minute, rounded up (code blocks and markdown marks are not counted). */
export const readingMinutes = (body = '') =>
	Math.max(1, Math.ceil(body.replace(/```[\s\S]*?```/g, ' ').split(/\s+/).filter((w) => /\w/.test(w)).length / 230));

/** Card picture: coverCard, then cover (both kept in colour), then the old grayscale heroImage. */
export const cardImage = ({ data }: { data: { coverCard?: ImageMetadata; cover?: ImageMetadata; heroImage?: ImageMetadata } }) => {
	const image = data.coverCard ?? data.cover;
	return image ? { image, color: true } : { image: data.heroImage, color: false };
};
