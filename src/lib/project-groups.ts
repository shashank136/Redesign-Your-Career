// Workshop grouping: what a visitor can use today vs. what they can follow as it's built.
interface Groupable {
	data: { status: 'idea' | 'building' | 'live' | 'paused'; audience?: 'use' | 'follow' };
}

export const audienceOf = (p: Groupable): 'use' | 'follow' => p.data.audience ?? (p.data.status === 'live' ? 'use' : 'follow');

/** "01 · Use it today" and "02 · Follow the build", skipping a group with nothing in it (numbers follow what is shown). */
export function groupProjects<T extends Groupable>(projects: T[]) {
	const groups = [
		{ key: 'use' as const, title: 'Use it today', items: projects.filter((p) => audienceOf(p) === 'use') },
		{ key: 'follow' as const, title: 'Follow the build', items: projects.filter((p) => audienceOf(p) === 'follow') },
	].filter((g) => g.items.length > 0);
	return groups.map((g, i) => ({ ...g, num: String(i + 1).padStart(2, '0') }));
}
