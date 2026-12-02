import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';
import { POST as create } from '../../pages/api/me/expeditions/index';
import { PUT as saveWeek } from '../../pages/api/me/expeditions/[slug]/week/[n]';
import { POST as hide } from '../../pages/api/me/expeditions/[slug]/hidden';
import { POST as publish } from '../../pages/api/me/expeditions/[slug]/publish';
import { PUT as review } from '../../pages/api/me/expeditions/[slug]/review';
import { DELETE as remove } from '../../pages/api/me/expeditions/[slug]/index';
import { sqliteDb } from './sqlite-d1';

const user = { id: 'u1', email: 'owner@example.com' };
const other = { id: 'u2', email: 'other@example.com' };
type Handler = (c: never) => Response | Promise<Response>;
/** `today` fixes both the server clock and the browser's date cookie, as on a real request. */
const call = (h: unknown, locals: object, body?: unknown, params: object = {}, today = '2026-02-20') => {
	vi.setSystemTime(new Date(`${today}T12:00:00Z`));
	return (h as Handler)({
		locals, params,
		request: new Request('https://x/api', { method: 'POST', headers: { cookie: `mt_today=${today}` }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }),
	} as never);
};
const NEW = { title: 'Chess', track: 'brain', goal: 'g', why: 'w', startDate: '2026-02-09', months: 1, routine: [{ when: 'evenings', what: 'play', minutes: 45 }], metric: null };
const LOG = { did: 'd', slipped: 's', worked: 'w', lesson: 'l', nextFocus: ['f'], metricValue: null, hidden: false, status: 'saved' };

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	(env as { DB: unknown }).DB = sqliteDb('migrations/0003_planner_days.sql', 'migrations/0004_expeditions.sql');
});
afterEach(() => vi.useRealTimers());

describe('every /api/me/expeditions route answers 401 without a signed-in user', () => {
	it('create, save week, hide, publish and review', async () => {
		const p = { slug: 'chess', n: '1' };
		for (const [name, h] of [['create', create], ['saveWeek', saveWeek], ['hide', hide], ['publish', publish], ['review', review], ['remove', remove]] as const) {
			expect((await call(h, {}, {}, p)).status, name).toBe(401);
		}
	});
});

describe('with a signed-in user', () => {
	it('starts an expedition and refuses a fourth with a friendly message', async () => {
		for (const t of ['One', 'Two', 'Three']) expect((await call(create, { user }, { ...NEW, title: t })).status).toBe(201);
		const made = await (await call(create, { user: other }, NEW)).json();
		expect(made).toMatchObject({ slug: 'chess' });
		expect(typeof made.id).toBe('string');
		const fourth = await call(create, { user }, { ...NEW, title: 'Four' });
		expect(fourth.status).toBe(409);
		expect((await fourth.json()).message).toMatch(/3 expeditions running/);
	});
	it('rejects bad input, bad JSON and oversized bodies', async () => {
		expect((await call(create, { user }, { ...NEW, months: 99 })).status).toBe(400);
		expect((await call(create, { user }, 'not json')).status).toBe(400);
		expect((await call(create, { user }, 'x'.repeat(70_000))).status).toBe(413);
	});
	it('saves a weekly log only for an existing week of the user\'s own expedition', async () => {
		await call(create, { user }, NEW);
		expect((await call(saveWeek, { user }, LOG, { slug: 'chess', n: '2' })).status).toBe(200);
		expect((await call(saveWeek, { user }, LOG, { slug: 'chess', n: '9' })).status).toBe(400);
		expect((await call(saveWeek, { user }, { ...LOG, lesson: 'x'.repeat(400) }, { slug: 'chess', n: '1' })).status).toBe(400);
		expect((await call(saveWeek, { user: other }, LOG, { slug: 'chess', n: '2' })).status).toBe(404);
		expect((await call(saveWeek, { user }, LOG, { slug: 'nope', n: '1' })).status).toBe(404);
	});
	it('publishes only after the end, and only for the owner', async () => {
		await call(create, { user }, NEW);
		expect((await call(publish, { user }, { publish: true }, { slug: 'chess' })).status).toBe(409); // still running on 2026-02-20
		expect((await call(publish, { user }, { publish: true }, { slug: 'chess' }, '2026-03-09')).status).toBe(200);
		expect((await call(publish, { user: other }, { publish: true }, { slug: 'chess' }, '2026-03-09')).status).toBe(404);
		expect((await call(publish, { user }, { publish: 'yes' }, { slug: 'chess' })).status).toBe(400);
		expect((await call(publish, { user }, { publish: false }, { slug: 'chess' })).status).toBe(200);
	});
	it('hides a logged week and refuses one with no log', async () => {
		await call(create, { user }, NEW);
		await call(saveWeek, { user }, LOG, { slug: 'chess', n: '1' });
		expect((await call(hide, { user }, { week: 1, hidden: true }, { slug: 'chess' })).status).toBe(200);
		expect((await call(hide, { user }, { week: 3, hidden: true }, { slug: 'chess' })).status).toBe(404);
		expect((await call(hide, { user }, { week: 'x', hidden: true }, { slug: 'chess' })).status).toBe(400);
	});
	it('deletes only the signed-in user\'s own expedition', async () => {
		await call(create, { user }, NEW);
		expect((await call(remove, { user: other }, undefined, { slug: 'chess' })).status).toBe(404);
		expect((await call(remove, { user }, undefined, { slug: 'chess' })).status).toBe(200);
		expect((await call(remove, { user }, undefined, { slug: 'chess' })).status).toBe(404);
		expect((await call(saveWeek, { user }, LOG, { slug: 'chess', n: '1' })).status).toBe(404);
	});
	it('the review opens only when the expedition has ended', async () => {
		await call(create, { user }, NEW);
		expect((await call(review, { user }, { review: 'text' }, { slug: 'chess' })).status).toBe(409);
		expect((await call(review, { user }, { review: 'text' }, { slug: 'chess' }, '2026-03-09')).status).toBe(200);
	});
});
