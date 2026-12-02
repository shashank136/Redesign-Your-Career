// Display labels for the optional `category` frontmatter field.
export const CATEGORIES = {
	career: 'Career',
	systems: 'System Design',
	craft: 'How I Work',
	building: 'Building in Public',
	mind: "What's on My Mind",
} as const;

export type CategoryKey = keyof typeof CATEGORIES;

export const CATEGORY_KEYS = Object.keys(CATEGORIES) as [CategoryKey, ...CategoryKey[]];

export const categoryLabel = (key?: CategoryKey) => (key ? CATEGORIES[key] : 'Note');

/** One line about what an empty trail will hold, for the "Coming next on the trails" tiles. */
export const COMING_NEXT: Partial<Record<CategoryKey, string>> = {
	systems: 'System design, explained with real examples',
	craft: 'How I plan, read code and ship work',
};
