import type { Block, PlannerState, Task } from './types';

/** What is shared between devices. Preferences (font, ink) stay per device. */
export interface SyncDoc {
	day: string;
	tasks: Task[];
	blocks: Block[];
	tombstones: Record<string, number>;
}

const MAX_STARS = 3;
// shortcut: a device that stays offline longer than this can bring back things deleted elsewhere; fine for one person.
const KEEP_TOMBSTONES_MS = 30 * 86_400_000;

export const toDoc = (s: PlannerState): SyncDoc => ({
	day: s.day,
	tasks: s.tasks,
	blocks: s.blocks,
	tombstones: s.tombstones ?? {},
});

/** Stable text for comparing two docs (key order does not matter). */
export const canon = (v: unknown): string =>
	JSON.stringify(v, (_k, x) =>
		x && typeof x === 'object' && !Array.isArray(x)
			? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
			: x,
	);

/** Newest copy of each id wins; an id whose deletion is as new as its latest copy stays deleted. */
function mergeItems<T extends { id: string; updatedAt: number }>(a: T[], b: T[], dead: Record<string, number>): T[] {
	const byId = new Map<string, T>();
	for (const it of [...a, ...b]) {
		const cur = byId.get(it.id);
		if (!cur || it.updatedAt > cur.updatedAt) byId.set(it.id, it);
	}
	return [...byId.values()].filter((it) => (dead[it.id] ?? -1) < it.updatedAt);
}

/** Combine this device's plan with the saved copy. Returns a new state; neither input is changed. */
export function mergeStates(local: PlannerState, remote: SyncDoc, now: number): PlannerState {
	// A device still showing the untouched example tasks takes the saved plan as is, so examples are not duplicated.
	if (local.showSeedNote) {
		return { ...local, ...structuredClone(remote), showSeedNote: false };
	}
	const dead: Record<string, number> = { ...remote.tombstones };
	for (const [id, t] of Object.entries(local.tombstones ?? {})) dead[id] = Math.max(dead[id] ?? 0, t);
	for (const id of Object.keys(dead)) if (now - (dead[id] as number) > KEEP_TOMBSTONES_MS) delete dead[id];

	const tasks = mergeItems(local.tasks, remote.tasks, dead);
	const ids = new Set(tasks.map((t) => t.id));
	const day = local.day >= remote.day ? local.day : remote.day;
	// Blocks belong to one day: the newer day wins; the same day is merged block by block.
	let blocks =
		local.day === remote.day
			? mergeItems(local.blocks, remote.blocks, dead)
			: local.day > remote.day
				? local.blocks
				: remote.blocks;
	blocks = blocks.filter((b) => !b.taskId || ids.has(b.taskId));

	// Two devices may each have starred a different task; keep the three starred most recently.
	const starred = tasks.filter((t) => t.star).sort((a, b) => (b.starAt ?? b.createdAt) - (a.starAt ?? a.createdAt));
	const extra = new Set(starred.slice(MAX_STARS).map((t) => t.id));
	const fixed = extra.size
		? tasks.map((t) => (extra.has(t.id) ? { ...t, star: false, starAt: undefined, updatedAt: now } : t))
		: tasks;
	for (const x of [...fixed, ...blocks]) delete dead[x.id]; // survivors are newer than their tombstone
	return structuredClone({ ...local, day, tasks: fixed, blocks, tombstones: dead });
}

/**
 * Keep the deletion list in step with local edits. Anything that disappeared between `prev` and `next` gets a
 * tombstone; anything that came back (Undo) loses it and is stamped newer so it wins over the old deletion.
 * Returns null when nothing needs recording.
 */
export function trackDeletes(prev: PlannerState, next: PlannerState, now: number): PlannerState | null {
	const dead = { ...(prev.tombstones ?? {}), ...(next.tombstones ?? {}) };
	const here = new Set([...next.tasks, ...next.blocks].map((x) => x.id));
	let changed = false;
	for (const x of [...prev.tasks, ...prev.blocks]) {
		if (!here.has(x.id) && dead[x.id] === undefined) {
			dead[x.id] = now;
			changed = true;
		}
	}
	// An id that is present again: Undo brought it back (older than the deletion, so stamp it newer),
	// or it was edited after the deletion (the tombstone is stale). Either way the tombstone goes.
	const revive = <T extends { id: string; updatedAt: number }>(list: T[]): T[] =>
		list.map((x) => {
			const t = dead[x.id];
			if (t === undefined) return x;
			delete dead[x.id];
			changed = true;
			return x.updatedAt > t ? x : { ...x, updatedAt: now };
		});
	const tasks = revive(next.tasks);
	const blocks = revive(next.blocks);
	return changed ? { ...next, tasks, blocks, tombstones: dead } : null;
}
