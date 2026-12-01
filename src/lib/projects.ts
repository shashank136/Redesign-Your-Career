import { getCollection, type CollectionEntry } from 'astro:content';

/** Published projects: lower `order` first, then newest `started`. */
export async function getProjects() {
	const all = await getCollection('projects', ({ data }) => !data.draft);
	return all.sort((a, b) => a.data.order - b.data.order || b.data.started.valueOf() - a.data.started.valueOf());
}

const STATUS = { idea: 'Idea', building: 'Building', live: 'Live', paused: 'Paused' } as const;

/** "Building · TestFlight" */
export const statusLabel = ({ data }: CollectionEntry<'projects'>) =>
	[STATUS[data.status], data.statusNote].filter(Boolean).join(' · ');
