/** The magazine's five departments. `page` is the decorative folio number: fixed, and the same on every page. */
export interface Department {
	key: 'toolkit' | 'features' | 'workshop' | 'field-log' | 'editor';
	/** Department name shown first ("Toolkit"). */
	dept: string;
	/** Plain name of what it is ("Planner"). */
	name: string;
	href: string;
	page: string;
	/** More pages of the same department, listed after the main one (Toolkit · Planner · Defog), each with its own folio. */
	more?: SubPage[];
}
export interface SubPage {
	name: string;
	href: string;
	page: string;
}

/** Defog: in the Toolkit beside the planner, on its own folio page. */
export const DEFOG: SubPage = { name: 'Defog', href: '/defog/', page: '05' };
/** Game review: the Imbalance Review on its own page, also in the Toolkit. */
export const GAME_REVIEW: SubPage = { name: 'Game review', href: '/tools/game-review/', page: '06' };

export const DEPARTMENTS: Department[] = [
	{ key: 'toolkit', dept: 'Toolkit', name: 'Planner', href: '/planner/', page: '04', more: [DEFOG, GAME_REVIEW] },
	{ key: 'features', dept: 'Features', name: 'Notes', href: '/blog/', page: '10' },
	{ key: 'workshop', dept: 'Workshop', name: 'Projects', href: '/projects/', page: '22' },
	{ key: 'field-log', dept: 'Field log', name: 'Expeditions', href: '/expeditions/', page: '30' },
	{ key: 'editor', dept: 'Editor', name: 'About', href: '/about/', page: '36' },
];

export const department = (key: Department['key']): Department => DEPARTMENTS.find((d) => d.key === key)!;

/** Which department a path belongs to (for the active nav item). */
export function departmentFor(pathname: string): Department['key'] | undefined {
	const first = pathname.split('/')[1];
	return DEPARTMENTS.find((d) => [d.href, ...(d.more ?? []).map((m) => m.href)].some((href) => href.split('/')[1] === first))?.key;
}
