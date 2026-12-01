import { beforeEach, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:workers';
import { GET as getDay } from '../../pages/api/me/planner/day';
import { GET as getLegacy } from '../../pages/api/me/planner/legacy';
import { POST as postSync } from '../../pages/api/me/planner/sync';
import { sqliteDb } from './sqlite-d1';

const user = { id: 'u1', email: 'owner@example.com' };
type Ctx = Parameters<typeof getDay>[0];
const ctx = (extra: object): Ctx => extra as Ctx;
const post = (body: unknown) => new Request('https://x/api/me/planner/sync', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
const task = { id: 'a', q: 'do', text: 'a', estMin: 30, star: false, done: false, createdAt: 1000, updatedAt: 5000 };

beforeEach(() => {
	(env as { DB: unknown }).DB = sqliteDb('migrations/0003_planner_days.sql');
});

describe('every /api/me/planner route refuses without a signed-in user', () => {
	it('GET day, POST sync and GET legacy answer 401', async () => {
		expect((await getDay(ctx({ locals: {}, url: new URL('https://x/?day=2026-12-01') }))).status).toBe(401);
		expect((await postSync(ctx({ locals: {}, request: post({ day: '2026-12-01', tasks: [], blocks: [] }) }))).status).toBe(401);
		expect((await getLegacy(ctx({ locals: {} }))).status).toBe(401);
	});
});

describe('with a signed-in user', () => {
	it('saves through sync and reads back through day', async () => {
		const saved = await postSync(ctx({ locals: { user }, request: post({ day: '2026-12-01', tasks: [task], blocks: [] }) }));
		expect(saved.status).toBe(200);
		const res = await getDay(ctx({ locals: { user }, url: new URL('https://x/api/me/planner/day?day=2026-12-01') }));
		const body = await res.json();
		expect(body.tasks).toHaveLength(1);
		expect(body.hasAny).toBe(true);
		expect(body.carry).toBeNull();
	});
	it('offers carry-over on an empty day after a day with unfinished tasks', async () => {
		await postSync(ctx({ locals: { user }, request: post({ day: '2026-11-30', tasks: [task], blocks: [] }) }));
		const body = await (await getDay(ctx({ locals: { user }, url: new URL('https://x/?day=2026-12-01') }))).json();
		expect(body.tasks).toHaveLength(0);
		expect(body.carry.day).toBe('2026-11-30');
		expect(body.carry.tasks).toHaveLength(1);
	});
	it('another user sees none of it', async () => {
		await postSync(ctx({ locals: { user }, request: post({ day: '2026-12-01', tasks: [task], blocks: [] }) }));
		const other = { id: 'u2', email: 'other@example.com' };
		const body = await (await getDay(ctx({ locals: { user: other }, url: new URL('https://x/?day=2026-12-01') }))).json();
		expect(body.tasks).toHaveLength(0);
		expect(body.hasAny).toBe(false);
	});
	it('rejects bad input with 400 and oversized bodies with 413', async () => {
		expect((await getDay(ctx({ locals: { user }, url: new URL('https://x/?day=nope') }))).status).toBe(400);
		expect((await postSync(ctx({ locals: { user }, request: post('not json') }))).status).toBe(400);
		expect((await postSync(ctx({ locals: { user }, request: post({ day: '2026-12-01', tasks: [{ ...task, q: 'x' }], blocks: [] }) }))).status).toBe(400);
		expect((await postSync(ctx({ locals: { user }, request: post('x'.repeat(600_000)) }))).status).toBe(413);
	});
});
