import { describe, expect, it } from 'vitest';
import { diffDay, mergeDay } from '../remote-merge';
import type { Block, Task } from '../types';

const T = (id: string, over: Partial<Task> = {}): Task => ({ id, q: 'do', text: id, estMin: 0, star: false, done: false, createdAt: 1, updatedAt: 10, ...over });
const B = (id: string, over: Partial<Block> = {}): Block => ({ id, text: id, startMin: 540, durMin: 60, updatedAt: 10, ...over });
const empty = { tasks: [], blocks: [] };

describe('mergeDay', () => {
	it('keeps the newer copy; a pending change wins a tie', () => {
		const server = { tasks: [T('a', { text: 'server', updatedAt: 20 })], blocks: [] };
		expect(mergeDay(server, { tasks: [T('a', { text: 'pending', updatedAt: 15 })], blocks: [] }).tasks[0]?.text).toBe('server');
		expect(mergeDay(server, { tasks: [T('a', { text: 'pending', updatedAt: 25 })], blocks: [] }).tasks[0]?.text).toBe('pending');
		expect(mergeDay(server, { tasks: [T('a', { text: 'tie', updatedAt: 20 })], blocks: [] }).tasks[0]?.text).toBe('tie');
	});
	it('drops deleted items, and a newer pending edit revives an older deletion', () => {
		const server = { tasks: [T('a', { updatedAt: 20, deleted: true } as never)], blocks: [] };
		expect(mergeDay(server, empty).tasks).toEqual([]);
		expect(mergeDay(server, { tasks: [T('a', { updatedAt: 30 })], blocks: [] }).tasks).toHaveLength(1);
	});
	it('a pending deletion hides what the server still has', () => {
		const server = { tasks: [T('a', { updatedAt: 10 })], blocks: [] };
		expect(mergeDay(server, { tasks: [{ ...T('a', { updatedAt: 20 }), deleted: true }], blocks: [] }).tasks).toEqual([]);
	});
	it('keeps creation order, and removes blocks whose task is gone', () => {
		const server = { tasks: [T('z', { createdAt: 5 }), T('a', { createdAt: 1 })], blocks: [B('b1', { taskId: 'z' }), B('b2', { taskId: 'gone' }), B('b3')] };
		const m = mergeDay(server, empty);
		expect(m.tasks.map((t) => t.id)).toEqual(['a', 'z']);
		expect(m.blocks.map((b) => b.id).sort()).toEqual(['b1', 'b3']);
	});
});

describe('diffDay', () => {
	it('reports new and edited items only', () => {
		const prev = { tasks: [T('a'), T('b')], blocks: [B('x')] };
		const next = { tasks: [T('a'), T('b', { text: 'edited', updatedAt: 99 }), T('c')], blocks: [B('x')] };
		const d = diffDay(prev, next, 1000);
		expect(d.tasks.map((t) => t.id).sort()).toEqual(['b', 'c']);
		expect(d.blocks).toEqual([]);
	});
	it('marks removed items as deleted with a newer stamp', () => {
		const d = diffDay({ tasks: [T('a', { updatedAt: 50 })], blocks: [B('x', { updatedAt: 60 })] }, empty, 40);
		expect(d.tasks[0]).toMatchObject({ id: 'a', deleted: true, updatedAt: 51 });
		expect(d.blocks[0]).toMatchObject({ id: 'x', deleted: true, updatedAt: 61 });
	});
	it('stamps an edit that forgot to bump updatedAt', () => {
		const d = diffDay({ tasks: [T('a', { updatedAt: 50 })], blocks: [] }, { tasks: [T('a', { text: 'edited', updatedAt: 50 })], blocks: [] }, 1000);
		expect(d.tasks[0]?.updatedAt).toBe(1000);
	});
	it('a linked block follows its task being done, a free block its own flag', () => {
		const prev = { tasks: [T('a')], blocks: [B('x', { taskId: 'a' }), B('free')] };
		const next = { tasks: [T('a', { done: true, updatedAt: 20 })], blocks: [B('x', { taskId: 'a' }), B('free')] };
		const d = diffDay(prev, next, 1000);
		expect(d.blocks.map((b) => [b.id, b.done])).toEqual([['x', true]]);
	});
	it('nothing changed -> nothing to send', () => {
		const s = { tasks: [T('a')], blocks: [B('x')] };
		expect(diffDay(s, structuredClone(s), 1000)).toEqual(empty);
	});
});
