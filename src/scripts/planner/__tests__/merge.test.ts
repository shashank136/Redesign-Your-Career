import { describe, expect, it } from 'vitest';
import { canon, mergeStates, toDoc, trackDeletes } from '../merge';
import type { PlannerState, Task } from '../types';
import { DEFAULT_PREFS } from '../types';

const task = (id: string, over: Partial<Task> = {}): Task => ({
	id, q: 'do', text: id, estMin: 0, star: false, done: false, createdAt: 1, updatedAt: 1, ...over,
});
const state = (tasks: Task[], over: Partial<PlannerState> = {}): PlannerState => ({
	version: 1, day: '2026-12-01', tasks, blocks: [], prefs: { ...DEFAULT_PREFS }, ...over,
});

describe('mergeStates', () => {
	it('keeps the newest copy of a task', () => {
		const local = state([task('a', { text: 'old', updatedAt: 5 })]);
		const remote = toDoc(state([task('a', { text: 'new', updatedAt: 9 })]));
		expect(mergeStates(local, remote, 100).tasks[0]?.text).toBe('new');
	});
	it('unions tasks added on both devices', () => {
		const m = mergeStates(state([task('a')]), toDoc(state([task('b')])), 100);
		expect(m.tasks.map((t) => t.id).sort()).toEqual(['a', 'b']);
	});
	it('a newer deletion removes the task, an edit after the deletion keeps it', () => {
		const remote = { ...toDoc(state([])), tombstones: { a: 10 } };
		expect(mergeStates(state([task('a', { updatedAt: 5 })]), remote, 100).tasks).toEqual([]);
		const kept = mergeStates(state([task('a', { updatedAt: 20 })]), remote, 100);
		expect(kept.tasks).toHaveLength(1);
		expect(kept.tombstones?.a).toBeUndefined();
	});
	it('drops blocks of a deleted task', () => {
		const local = state([], { blocks: [{ id: 'b', taskId: 'a', text: 'a', startMin: 420, durMin: 30, updatedAt: 1 }] });
		const remote = { ...toDoc(state([])), tombstones: { a: 10 } };
		expect(mergeStates(local, remote, 100).blocks).toEqual([]);
	});
	it('the newer day owns the blocks', () => {
		const blk = (id: string) => ({ id, text: id, startMin: 420, durMin: 30, updatedAt: 1 });
		const local = state([], { day: '2026-12-01', blocks: [blk('x')] });
		const remote = toDoc(state([], { day: '2026-12-02', blocks: [blk('y')] }));
		const m = mergeStates(local, remote, 100);
		expect(m.day).toBe('2026-12-02');
		expect(m.blocks.map((b) => b.id)).toEqual(['y']);
	});
	it('keeps at most three stars, the most recent', () => {
		const star = (id: string, at: number) => task(id, { star: true, starAt: at });
		const m = mergeStates(state([star('a', 1), star('b', 2)]), toDoc(state([star('c', 3), star('d', 4)])), 100);
		expect(m.tasks.filter((t) => t.star).map((t) => t.id).sort()).toEqual(['b', 'c', 'd']);
	});
	it('a device with untouched example tasks adopts the saved plan', () => {
		const m = mergeStates(state([task('seed')], { showSeedNote: true }), toDoc(state([task('real')])), 100);
		expect(m.tasks.map((t) => t.id)).toEqual(['real']);
		expect(m.showSeedNote).toBe(false);
	});
	it('does not change its inputs and keeps local prefs', () => {
		const local = state([task('a')]);
		const before = canon(local);
		const m = mergeStates(local, toDoc(state([task('b')])), 100);
		expect(canon(local)).toBe(before);
		expect(m.prefs).toEqual(local.prefs);
	});
});

describe('trackDeletes', () => {
	it('records a deletion', () => {
		const out = trackDeletes(state([task('a')]), state([]), 50);
		expect(out?.tombstones).toEqual({ a: 50 });
	});
	it('Undo clears the tombstone and stamps the task newer', () => {
		const deleted = trackDeletes(state([task('a', { updatedAt: 5 })]), state([]), 50) as PlannerState;
		const back = trackDeletes(deleted, { ...deleted, tasks: [task('a', { updatedAt: 5 })] }, 60);
		expect(back?.tombstones).toEqual({});
		expect(back?.tasks[0]?.updatedAt).toBe(60);
	});
	it('returns null when nothing was deleted', () => {
		expect(trackDeletes(state([task('a')]), state([task('a'), task('b')]), 50)).toBeNull();
	});
});
