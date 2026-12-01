export type Quadrant = 'do' | 'plan' | 'hand' | 'drop';

export const QUADRANTS: readonly Quadrant[] = ['do', 'plan', 'hand', 'drop'];

export const QUADRANT_INFO: Record<Quadrant, { label: string; hint: string }> = {
	do: { label: 'Do now', hint: 'Urgent and important' },
	plan: { label: 'Plan it', hint: 'Important, not urgent' },
	hand: { label: 'Hand off', hint: 'Urgent, not important' },
	drop: { label: 'Drop it', hint: 'Neither — let it go' },
};

export interface Task {
	id: string; // crypto.randomUUID()
	q: Quadrant;
	text: string; // plain text, max 140 chars
	estMin: number; // 0 = no estimate
	star: boolean; // pinned to "Today's top 3" (max 3 starred)
	/** When it was starred; keeps the top-3 strip in the order starred. */
	starAt?: number;
	done: boolean;
	createdAt: number;
	updatedAt: number; // needed for Phase 2 sync (last-write-wins)
}

export interface Block {
	id: string;
	taskId?: string; // undefined = free-text block like "Lunch"
	text: string;
	startMin: number; // minutes from midnight, multiple of 30, 420..1290
	durMin: number; // multiple of 30, >= 30, startMin + durMin <= 1320
	/** Free-text blocks only; a block linked to a task follows the task's `done`. */
	done?: boolean;
	updatedAt: number;
}

export type HandFont =
	| 'Caveat'
	| 'Kalam'
	| 'Patrick Hand'
	| 'Gochi Hand'
	| 'Shadows Into Light Two'
	| 'Homemade Apple';

export type Ink = 'graphite' | 'blue' | 'amber';

export interface Prefs {
	font: HandFont;
	ink: Ink;
	buffer: boolean; // 1.5x buffer on estimates when scheduling (default true)
}

export interface PlannerState {
	version: 1;
	day: string; // 'YYYY-MM-DD' local date the blocks belong to
	tasks: Task[];
	blocks: Block[];
	prefs: Prefs;
	/** True while the example tasks are untouched; drives the "Example tasks" line. */
	showSeedNote?: boolean;
	/** Ids deleted on some device, with the time, so a synced copy elsewhere is deleted too (see merge.ts). */
	tombstones?: Record<string, number>;
}

export const INKS: Record<Ink, { label: string; color: string }> = {
	graphite: { label: 'Graphite', color: '#1F2A44' },
	blue: { label: 'Blue', color: '#1D4ED8' },
	amber: { label: 'Amber', color: '#B45309' },
};

/** Handwriting fonts. `cssVar` must match the entries in astro.config.mjs. */
export const HAND_FONTS = [
	{ name: 'Caveat', cssVar: '--f-hand-caveat' },
	{ name: 'Kalam', cssVar: '--f-hand-kalam' },
	{ name: 'Patrick Hand', cssVar: '--f-hand-patrick' },
	{ name: 'Gochi Hand', cssVar: '--f-hand-gochi' },
	{ name: 'Shadows Into Light Two', cssVar: '--f-hand-shadows' },
	{ name: 'Homemade Apple', cssVar: '--f-hand-apple' },
] as const satisfies ReadonlyArray<{ name: HandFont; cssVar: string }>;

export const DEFAULT_PREFS: Prefs = { font: 'Caveat', ink: 'graphite', buffer: true };
