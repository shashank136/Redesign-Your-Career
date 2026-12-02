/** The magazine's five departments. `page` is the decorative folio number: fixed, and the same on every page. */
export interface Department {
	key: 'toolkit' | 'features' | 'workshop' | 'field-log' | 'editor';
	/** Department name shown first ("Toolkit"). */
	dept: string;
	/** Plain name of what it is ("Planner"). */
	name: string;
	href: string;
	page: string;
}

export const DEPARTMENTS: Department[] = [
	{ key: 'toolkit', dept: 'Toolkit', name: 'Planner', href: '/planner/', page: '04' },
	{ key: 'features', dept: 'Features', name: 'Notes', href: '/blog/', page: '10' },
	{ key: 'workshop', dept: 'Workshop', name: 'Projects', href: '/projects/', page: '22' },
	{ key: 'field-log', dept: 'Field log', name: 'Expeditions', href: '/expeditions/', page: '30' },
	{ key: 'editor', dept: 'Editor', name: 'About', href: '/about/', page: '36' },
];

export const department = (key: Department['key']): Department => DEPARTMENTS.find((d) => d.key === key)!;

/** Which department a path belongs to (for the active nav item). */
export function departmentFor(pathname: string): Department['key'] | undefined {
	const first = pathname.split('/')[1];
	return DEPARTMENTS.find((d) => d.href.split('/')[1] === first)?.key;
}
