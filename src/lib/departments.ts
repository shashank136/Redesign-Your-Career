import defogImage from '../assets/projects/defog-card-square.jpg';
import plannerImage from '../assets/projects/planner.png';
import gameReviewImage from '../assets/covers/the-amateurs-mind-card.webp';

/** The magazine's five departments. `page` is the decorative folio number: fixed, and the same on every page. */
export interface Department {
	key: 'toolkit' | 'features' | 'workshop' | 'field-log' | 'editor';
	/** Department name shown first ("Toolkit"). */
	dept: string;
	/** Plain name of what it is ("Planner"). */
	name: string;
	href: string;
	page: string;
	/** The department's own pages (the tools), each with its own folio; they highlight the department in the nav. */
	more?: SubPage[];
}
export interface SubPage {
	name: string;
	href: string;
	page: string;
}

/** One tool in the Toolkit: the /tools/ page, the nav and the home page read this list. Add a tool by adding one entry. */
export interface Tool extends SubPage {
	/** One line: what it does, and where your data stays. */
	deck: string;
	/** A small picture for its card (src/assets). */
	image: ImageMetadata;
	alt: string;
}

export const PLANNER: Tool = {
	name: 'Planner',
	href: '/planner/',
	page: '04',
	deck: 'Sort what matters, block your day, print it. Saved on this device.',
	image: plannerImage,
	alt: 'The planner: a priority matrix with handwritten tasks in four boxes',
};
export const DEFOG: Tool = {
	name: 'Defog',
	href: '/defog/',
	page: '05',
	deck: 'Empty your mind, one page a night. Saved on this device.',
	image: defogImage,
	alt: 'A brush-drawn head in profile, a tangle of blue lines where the thoughts are',
};
export const GAME_REVIEW: Tool = {
	name: 'Game review',
	href: '/tools/game-review/',
	page: '06',
	deck: 'Find the three moments your chess game turned. Runs in your browser.',
	image: gameReviewImage,
	alt: "The cover of the note The Amateur's Mind",
};
export const TOOLS: Tool[] = [PLANNER, DEFOG, GAME_REVIEW];

/** The header shows one link per department; a tool's page highlights "Toolkit". */
export const DEPARTMENTS: Department[] = [
	{ key: 'toolkit', dept: 'Toolkit', name: 'Free tools', href: '/tools/', page: '03', more: TOOLS },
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
