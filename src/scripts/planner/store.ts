import {
	DEFAULT_PREFS,
	HAND_FONTS,
	INKS,
	QUADRANTS,
	normalizeInk,
	type Block,
	type PlannerState,
	type Task,
} from './types';
import { DAY_END, DAY_START, SLOT, localDay } from './time';
import { MAX_TEXT } from './parse';

export const STORAGE_KEY = 'mindtrail.planner.v1';

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

export const uid = (): string =>
	typeof crypto !== 'undefined' && 'randomUUID' in crypto
		? crypto.randomUUID()
		: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Example data for a first visit (same tasks as the prototype). */
export function seedState(day: string, now: number): PlannerState {
	const t = (q: Task['q'], text: string, estMin: number, star: boolean, n: number): Task => ({
		id: uid(),
		q,
		text,
		estMin,
		star,
		...(star ? { starAt: now + n } : {}),
		done: false,
		createdAt: now + n,
		updatedAt: now + n,
	});
	const tasks = [
		t('do', 'Fix flaky test in pricing service', 45, true, 0),
		t('do', 'Reply to design review comments', 30, true, 1),
		t('plan', 'Draft note: system design basics', 90, true, 2),
		t('plan', 'Read caching chapter', 45, false, 3),
		t('hand', 'Book meeting room for demo', 10, false, 4),
		t('drop', 'Reorganize bookmarks', 0, false, 5),
	];
	const first = tasks[0] as Task;
	return {
		version: 1,
		day,
		tasks,
		blocks: [
			{ id: uid(), taskId: first.id, text: first.text, startMin: 570, durMin: 90, updatedAt: now },
			{ id: uid(), text: 'Lunch', startMin: 750, durMin: 60, updatedAt: now },
		],
		prefs: { ...DEFAULT_PREFS },
		showSeedNote: true,
	};
}

/** Upgrade older saved data to the current shape: the "amber" ink became "red". */
export function migrate(raw: unknown): unknown {
	const prefs = (raw as { prefs?: { ink?: unknown } } | null)?.prefs;
	if (typeof prefs === 'object' && prefs !== null && prefs.ink === 'amber') {
		return { ...(raw as object), prefs: { ...prefs, ink: normalizeInk(prefs.ink) } };
	}
	return raw;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function validTask(t: unknown): t is Task {
	return (
		isObj(t) &&
		typeof t.id === 'string' &&
		QUADRANTS.includes(t.q as Task['q']) &&
		typeof t.text === 'string' &&
		t.text.length > 0 &&
		t.text.length <= MAX_TEXT &&
		isNum(t.estMin) &&
		t.estMin >= 0 &&
		typeof t.star === 'boolean' &&
		(t.starAt === undefined || isNum(t.starAt)) &&
		typeof t.done === 'boolean' &&
		isNum(t.createdAt) &&
		isNum(t.updatedAt)
	);
}

function validBlock(b: unknown): b is Block {
	return (
		isObj(b) &&
		typeof b.id === 'string' &&
		(b.taskId === undefined || typeof b.taskId === 'string') &&
		typeof b.text === 'string' &&
		isNum(b.startMin) &&
		isNum(b.durMin) &&
		(b.startMin - DAY_START) % SLOT === 0 &&
		b.durMin % SLOT === 0 &&
		b.startMin >= DAY_START &&
		b.durMin >= SLOT &&
		b.startMin + b.durMin <= DAY_END &&
		isNum(b.updatedAt)
	);
}

/** Returns the state if it is well-formed, otherwise null. */
export function validate(raw: unknown): PlannerState | null {
	if (!isObj(raw) || raw.version !== 1) return null;
	if (typeof raw.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.day)) return null;
	if (!Array.isArray(raw.tasks) || !raw.tasks.every(validTask)) return null;
	if (!Array.isArray(raw.blocks) || !raw.blocks.every(validBlock)) return null;
	if (raw.tasks.filter((t: Task) => t.star).length > 3) return null;
	const p = raw.prefs;
	if (
		!isObj(p) ||
		!HAND_FONTS.some((f) => f.name === p.font) ||
		!(typeof p.ink === 'string' && p.ink in INKS) ||
		typeof p.buffer !== 'boolean'
	)
		return null;
	if (raw.showSeedNote !== undefined && typeof raw.showSeedNote !== 'boolean') return null;
	return raw as unknown as PlannerState;
}

/** Parse saved text (localStorage value or an imported file). */
export function parseStored(text: string | null): PlannerState | null {
	if (text === null) return null;
	try {
		return validate(migrate(JSON.parse(text)));
	} catch {
		return null;
	}
}

export interface Store {
	get(): PlannerState;
	/** Edit a copy of the state; the copy becomes the new state. */
	update(fn: (draft: PlannerState) => void): void;
	replace(next: PlannerState): void;
	subscribe(fn: (s: PlannerState) => void): () => void;
	/** Save now instead of waiting for the debounce. */
	flush(): void;
	/** Re-read storage (another tab changed it). */
	reload(): void;
	/** False when the browser blocks storage, so the plan lives only in this tab. */
	readonly persistent: boolean;
}

export interface StoreOptions {
	storage?: StorageLike | null;
	now?: () => number;
	today?: () => string;
	debounceMs?: number;
}

function defaultStorage(): StorageLike | null {
	try {
		return globalThis.localStorage ?? null;
	} catch {
		return null;
	}
}

export function createStore(opts: StoreOptions = {}): Store {
	const now = opts.now ?? Date.now;
	const today = opts.today ?? (() => localDay(new Date()));
	const debounceMs = opts.debounceMs ?? 150;
	let storage = opts.storage === undefined ? defaultStorage() : opts.storage;
	const listeners = new Set<(s: PlannerState) => void>();
	let timer: ReturnType<typeof setTimeout> | undefined;
	let persistent = false;

	const read = (): string | null => {
		try {
			return storage ? storage.getItem(STORAGE_KEY) : null;
		} catch {
			return null;
		}
	};

	const write = (value: string): boolean => {
		if (!storage) return false;
		try {
			storage.setItem(STORAGE_KEY, value);
			return true;
		} catch {
			return false;
		}
	};

	// Probe once so a blocked or full storage shows the notice immediately.
	if (storage) {
		try {
			storage.setItem(`${STORAGE_KEY}.probe`, '1');
			persistent = true;
		} catch {
			persistent = false;
			storage = null;
		}
	}

	const raw = read();
	let state = parseStored(raw) ?? seedState(today(), now());
	if (raw !== null && parseStored(raw) === null && storage) {
		// Keep the unreadable data instead of silently overwriting it.
		try {
			storage.setItem(`${STORAGE_KEY}.backup`, raw);
		} catch {
			/* nothing more to do */
		}
	}
	if (persistent) persistent = write(JSON.stringify(state));

	const notify = () => listeners.forEach((fn) => fn(state));

	const flush = () => {
		clearTimeout(timer);
		timer = undefined;
		if (!storage) return;
		const ok = write(JSON.stringify(state));
		if (ok !== persistent) {
			persistent = ok;
			notify();
		}
	};

	const schedule = () => {
		clearTimeout(timer);
		timer = setTimeout(flush, debounceMs);
	};

	return {
		get: () => state,
		update(fn) {
			const draft = structuredClone(state);
			fn(draft);
			state = draft;
			notify();
			schedule();
		},
		replace(next) {
			state = next;
			notify();
			schedule();
		},
		subscribe(fn) {
			listeners.add(fn);
			return () => listeners.delete(fn);
		},
		flush,
		reload() {
			const next = parseStored(read());
			if (next && JSON.stringify(next) !== JSON.stringify(state)) {
				state = next;
				notify();
			}
		},
		get persistent() {
			return persistent;
		},
	};
}
