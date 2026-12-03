import { beforeEach, describe, expect, it } from 'vitest';
import { applySync, hasAnyTask, legacyDoc, parseSyncBody, previousUnfinished, readDay, type Db, type WireBlock, type WireTask } from '../planner-api';
import { sqliteDb } from './sqlite-d1';

const MIGRATIONS = ['migrations/0003_planner_days.sql'];
let db: Db & { raw: ReturnType<typeof sqliteDb>['raw'] };
beforeEach(() => {
	db = sqliteDb(...MIGRATIONS);
});

const T = (id: string, over: Partial<WireTask> = {}): WireTask => ({
	id, q: 'do', text: id, estMin: 30, star: false, done: false, createdAt: 1000, updatedAt: 5000, ...over,
});
const B = (id: string, over: Partial<WireBlock> = {}): WireBlock => ({
	id, text: id, startMin: 540, durMin: 60, updatedAt: 5000, ...over,
});

describe('save and read a day', () => {
	it('round-trips tasks and blocks exactly', async () => {
		const task = T('a', { star: true, starAt: 777, done: true, estMin: 45 });
		const block = B('b', { taskId: 'a', done: true });
		await applySync(db, 'u1', '2026-12-01', { tasks: [task], blocks: [block] });
		expect(await readDay(db, 'u1', '2026-12-01')).toEqual({ tasks: [task], blocks: [block] });
	});
	it('keeps the expedition tag on a block', async () => {
		const block = B('b', { expeditionId: 'exp-1', done: true });
		await applySync(db, 'u1', '2026-12-01', { tasks: [], blocks: [block] });
		expect((await readDay(db, 'u1', '2026-12-01')).blocks[0]).toEqual(block);
		expect('error' in parseSyncBody({ day: '2026-12-01', tasks: [], blocks: [B('b', { expeditionId: '' })] }, 10_000)).toBe(true);
	});
	it('keeps days apart and every day is kept', async () => {
		await applySync(db, 'u1', '2026-12-01', { tasks: [T('a')], blocks: [] });
		await applySync(db, 'u1', '2026-12-02', { tasks: [T('b')], blocks: [] });
		expect((await readDay(db, 'u1', '2026-12-01')).tasks.map((t) => t.id)).toEqual(['a']);
		expect((await readDay(db, 'u1', '2026-12-02')).tasks.map((t) => t.id)).toEqual(['b']);
	});
	it('returns tasks in creation order', async () => {
		await applySync(db, 'u1', 'd'.replace('d', '2026-12-01'), { tasks: [T('z', { createdAt: 3 }), T('a', { createdAt: 9 }), T('m', { createdAt: 5 })], blocks: [] });
		expect((await readDay(db, 'u1', '2026-12-01')).tasks.map((t) => t.id)).toEqual(['z', 'm', 'a']);
	});
});

describe('newest change wins', () => {
	it('a newer update replaces, an older one is ignored', async () => {
		await applySync(db, 'u1', '2026-12-01', { tasks: [T('a', { text: 'v2', updatedAt: 9000 })], blocks: [] });
		await applySync(db, 'u1', '2026-12-01', { tasks: [T('a', { text: 'old', updatedAt: 4000 })], blocks: [] });
		expect((await readDay(db, 'u1', '2026-12-01')).tasks[0]?.text).toBe('v2');
		await applySync(db, 'u1', '2026-12-01', { tasks: [T('a', { text: 'v3', updatedAt: 9500 })], blocks: [] });
		expect((await readDay(db, 'u1', '2026-12-01')).tasks[0]?.text).toBe('v3');
	});
	it('a deletion marker is kept and wins over an older edit coming from another device', async () => {
		await applySync(db, 'u1', '2026-12-01', { tasks: [T('a', { updatedAt: 6000 })], blocks: [] });
		await applySync(db, 'u1', '2026-12-01', { tasks: [T('a', { updatedAt: 8000, deleted: true })], blocks: [] });
		await applySync(db, 'u1', '2026-12-01', { tasks: [T('a', { text: 'resurrect', updatedAt: 7000 })], blocks: [] });
		const t = (await readDay(db, 'u1', '2026-12-01')).tasks[0];
		expect(t?.deleted).toBe(true);
		expect(t?.text).toBe('a');
	});
	it('also for blocks', async () => {
		await applySync(db, 'u1', '2026-12-01', { tasks: [], blocks: [B('b', { startMin: 600, updatedAt: 9000 })] });
		await applySync(db, 'u1', '2026-12-01', { tasks: [], blocks: [B('b', { startMin: 480, updatedAt: 1000 })] });
		expect((await readDay(db, 'u1', '2026-12-01')).blocks[0]?.startMin).toBe(600);
	});
});

describe('one user never sees or changes another user\'s rows', () => {
	it('reads are scoped by user', async () => {
		await applySync(db, 'u1', '2026-12-01', { tasks: [T('secret')], blocks: [B('sb')] });
		expect(await readDay(db, 'u2', '2026-12-01')).toEqual({ tasks: [], blocks: [] });
		expect(await hasAnyTask(db, 'u2')).toBe(false);
		expect(await hasAnyTask(db, 'u1')).toBe(true);
	});
	it('writing the same id as another user changes nothing of theirs', async () => {
		await applySync(db, 'u1', '2026-12-01', { tasks: [T('a', { text: 'mine' })], blocks: [B('b', { text: 'mine' })] });
		await applySync(db, 'u2', '2026-12-01', { tasks: [T('a', { text: 'theirs', updatedAt: 99999 })], blocks: [B('b', { text: 'theirs', updatedAt: 99999 })] });
		const u1 = await readDay(db, 'u1', '2026-12-01');
		expect(u1.tasks[0]?.text).toBe('mine');
		expect(u1.blocks[0]?.text).toBe('mine');
		expect(await readDay(db, 'u2', '2026-12-01')).toEqual({ tasks: [], blocks: [] });
	});
	it('a push cannot move an item to another day', async () => {
		await applySync(db, 'u1', '2026-12-01', { tasks: [T('a', { text: 'day1' })], blocks: [] });
		await applySync(db, 'u1', '2026-12-09', { tasks: [T('a', { text: 'moved', updatedAt: 99999 })], blocks: [] });
		expect((await readDay(db, 'u1', '2026-12-01')).tasks[0]?.text).toBe('day1');
	});
});

describe('carry over and import', () => {
	it('offers the unfinished tasks of the latest earlier day only', async () => {
		await applySync(db, 'u1', '2026-11-28', { tasks: [T('old', { text: 'old' })], blocks: [] });
		await applySync(db, 'u1', '2026-11-30', {
			tasks: [T('open'), T('finished', { done: true }), T('gone', { deleted: true })],
			blocks: [],
		});
		const carry = await previousUnfinished(db, 'u1', '2026-12-01');
		expect(carry?.day).toBe('2026-11-30');
		expect(carry?.tasks.map((t) => t.id)).toEqual(['open']);
		expect(await previousUnfinished(db, 'u1', '2026-11-28')).toBeNull();
		expect(await previousUnfinished(db, 'u2', '2026-12-01')).toBeNull();
	});
	it('reads the earlier synced copy by email', async () => {
		db.raw.prepare('INSERT INTO planner_docs (owner, version, doc, updated_at) VALUES (?, ?, ?, ?)').run('me@example.com', 3, '{"day":"2026-11-30","tasks":[],"blocks":[]}', 1);
		expect(await legacyDoc(db, 'me@example.com')).toEqual({ day: '2026-11-30', tasks: [], blocks: [] });
		expect(await legacyDoc(db, 'other@example.com')).toBeNull();
	});
});

describe('parseSyncBody (the trust boundary)', () => {
	const ok = { day: '2026-12-01', tasks: [T('a')], blocks: [B('b')] };
	const bad = (over: object) => parseSyncBody({ ...ok, ...over }, 10_000);
	it('accepts a well-formed body', () => {
		expect('error' in parseSyncBody(ok, 10_000)).toBe(false);
	});
	it('rejects bad days, shapes and sizes', () => {
		expect(bad({ day: '12/01/2026' })).toEqual({ error: 'bad day' });
		expect(bad({ tasks: 'x' })).toEqual({ error: 'bad body' });
		expect(bad({ tasks: Array.from({ length: 501 }, (_, i) => T(String(i))) })).toEqual({ error: 'too many items' });
		expect(parseSyncBody(null)).toEqual({ error: 'bad day' });
	});
	it('rejects invalid tasks and blocks', () => {
		for (const t of [T('a', { q: 'nope' as never }), T('a', { text: '' }), T('a', { text: 'x'.repeat(500) }), T('a', { estMin: -1 }), T('a', { id: '' }), T('a', { updatedAt: 1e15 })])
			expect(bad({ tasks: [t] }), JSON.stringify(t)).toEqual({ error: 'bad item' });
		for (const b of [B('b', { startMin: 400 }), B('b', { startMin: 545 }), B('b', { durMin: 15 }), B('b', { startMin: 1410, durMin: 60 }), B('b', { startMin: 330 }), B('b', { durMin: 0 })])
			expect(bad({ blocks: [b] }), JSON.stringify(b)).toEqual({ error: 'bad item' });
	});
	it('drops unknown fields', () => {
		const r = parseSyncBody({ ...ok, tasks: [{ ...T('a'), user_id: 'someone-else', evil: 1 }] }, 10_000);
		expect('error' in r ? null : Object.keys(r.data.tasks[0]!)).not.toContain('user_id');
	});
});
