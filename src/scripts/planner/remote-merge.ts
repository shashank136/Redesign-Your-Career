// Pure helpers for the signed-in planner's sync: combine the server's copy of a day with changes not yet sent, and
// work out which items a local edit touched. No DOM, no network.
import type { Block, Task } from './types';

export type WireTask = Task & { deleted?: boolean };
export type WireBlock = Block & { deleted?: boolean };
export interface DayData {
	tasks: WireTask[];
	blocks: WireBlock[];
}

/** Per id the newest copy wins (a not-yet-sent local change wins a tie); deleted ones are dropped. */
function pick<T extends { id: string; updatedAt: number; deleted?: boolean }>(server: T[], pending: T[]): T[] {
	const byId = new Map<string, T>();
	for (const item of server) byId.set(item.id, item);
	for (const item of pending) {
		const cur = byId.get(item.id);
		if (!cur || item.updatedAt >= cur.updatedAt) byId.set(item.id, item);
	}
	return [...byId.values()].filter((x) => !x.deleted);
}

export function mergeDay(server: DayData, pending: DayData): { tasks: Task[]; blocks: Block[] } {
	const strip = <T extends { deleted?: boolean }>(x: T): T => {
		const { deleted: _d, ...rest } = x;
		return rest as T;
	};
	const tasks = pick(server.tasks, pending.tasks)
		.map(strip)
		.sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
	const ids = new Set(tasks.map((t) => t.id));
	const blocks = pick(server.blocks, pending.blocks)
		.map(strip)
		.filter((b) => !b.taskId || ids.has(b.taskId)) // a block of a deleted task goes with it
		.sort((a, b) => a.startMin - b.startMin || (a.id < b.id ? -1 : 1));
	return { tasks, blocks };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A linked block is done when its task is; a free-text block carries its own flag. */
const withDone = (b: Block, tasks: Task[]): Block => {
	const task = b.taskId ? tasks.find((t) => t.id === b.taskId) : undefined;
	const done = task ? task.done : !!b.done;
	const { done: _d, ...rest } = b;
	return done ? { ...rest, done: true } : rest;
};

/**
 * What changed between two states of one day: new or edited items as they are, removed items as deletion markers.
 * An edited item whose updatedAt did not move is stamped one step later so last-write-wins sees it as newer.
 */
export function diffDay(prev: { tasks: Task[]; blocks: Block[] }, next: { tasks: Task[]; blocks: Block[] }, now: number): DayData {
	const out: DayData = { tasks: [], blocks: [] };
	const stamp = <T extends { updatedAt: number }>(item: T, before?: T): T =>
		before && item.updatedAt <= before.updatedAt ? { ...item, updatedAt: Math.max(now, before.updatedAt + 1) } : item;

	const prevTasks = new Map(prev.tasks.map((t) => [t.id, t]));
	for (const t of next.tasks) {
		const before = prevTasks.get(t.id);
		if (!before || !same(before, t)) out.tasks.push(stamp(t, before));
	}
	const nextTaskIds = new Set(next.tasks.map((t) => t.id));
	for (const t of prev.tasks) if (!nextTaskIds.has(t.id)) out.tasks.push({ ...t, deleted: true, updatedAt: Math.max(now, t.updatedAt + 1) });

	const prevBlocks = new Map(prev.blocks.map((b) => [b.id, withDone(b, prev.tasks)]));
	for (const b of next.blocks) {
		const now_ = withDone(b, next.tasks);
		const before = prevBlocks.get(b.id);
		if (!before || !same(before, now_)) out.blocks.push(stamp(now_, before));
	}
	const nextBlockIds = new Set(next.blocks.map((b) => b.id));
	for (const b of prev.blocks) if (!nextBlockIds.has(b.id)) out.blocks.push({ ...withDone(b, prev.tasks), deleted: true, updatedAt: Math.max(now, b.updatedAt + 1) });
	return out;
}
