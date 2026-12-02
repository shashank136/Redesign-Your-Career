import { beforeEach, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:workers';
import { GET as activityRoute } from '../../pages/api/public/activity';
import { GET as listRoute } from '../../pages/api/public/expeditions/index';
import { GET as storyRoute } from '../../pages/api/public/expeditions/[slug]';
import { createExpedition, saveLog, setPublished, setReview, type NewExpedition } from '../expeditions';
import { applySync } from '../planner-api';
import { sqliteDb } from './sqlite-d1';

const NEW = (title: string, startDate: string): NewExpedition => ({ title, track: 'brain', goal: `goal of ${title}`, why: `private reason ${title}`, startDate, months: 1, routine: [], metric: null });
const ask = (h: unknown, params: object = {}, search = '') => (h as (c: never) => Promise<Response>)({ params, url: new URL(`https://x/api/public?${search}`) } as never);
const LOG = { did: 'did', slipped: 'slipped', worked: 'worked', lesson: 'lesson', nextFocus: ['f'], metricValue: null, hidden: false, status: 'saved' as const };

let publicId = '', privateId = '';
beforeEach(async () => {
	const db = sqliteDb('migrations/0003_planner_days.sql', 'migrations/0004_expeditions.sql');
	(env as { DB: unknown }).DB = db;
	const today = '2020-01-01';
	// one old, ended and published expedition; one old, ended but private; one running now
	const pub = await createExpedition(db, 'u1', NEW('Shared one', '2020-01-06'), today);
	const priv = await createExpedition(db, 'u1', NEW('Private one', '2020-01-06'), today);
	const now = new Date().toISOString().slice(0, 10);
	await createExpedition(db, 'u1', NEW('Running now', now), now);
	if ('error' in pub || 'error' in priv) throw new Error('setup');
	publicId = pub.expedition.id;
	privateId = priv.expedition.id;
	await saveLog(db, pub.expedition, 1, LOG);
	await setReview(db, 'u1', 'shared-one', 'my review', '2021-01-01');
	await setPublished(db, 'u1', 'shared-one', true, '2021-01-01');
	for (const [id, exp] of [[publicId, 'a'], [privateId, 'b']] as const)
		await applySync(db, 'u1', '2020-01-07', { tasks: [], blocks: [{ id: `blk-${exp}`, text: 'x', startMin: 540, durMin: 60, updatedAt: 5000, expeditionId: id, done: true } as never] });
});

describe('the public API', () => {
	it('lists only the published, finished expedition, and running ones as a bare number', async () => {
		const body = await (await ask(listRoute)).json();
		expect(body.expeditions.map((e: { slug: string }) => e.slug)).toEqual(['shared-one']);
		expect(body.running).toBe(1);
		const text = JSON.stringify(body);
		for (const secret of ['Private one', 'Running now', 'private reason', 'goal of']) expect(text).not.toContain(secret);
	});
	it('serves a story without the "why", and 404s for private, running and unknown slugs', async () => {
		const ok = await ask(storyRoute, { slug: 'shared-one' });
		expect(ok.status).toBe(200);
		const story = await ok.json();
		expect(story.goal).toBe('goal of Shared one');
		expect(story.review).toBe('my review');
		expect(JSON.stringify(story)).not.toContain('private reason');
		for (const slug of ['private-one', 'running-now', 'nope']) expect((await ask(storyRoute, { slug })).status, slug).toBe(404);
	});
	it('activity returns only date and count, and counts private expeditions too', async () => {
		const rows = await (await ask(activityRoute, {}, 'year=2020')).json();
		expect(rows).toEqual([{ date: '2020-01-07', count: 2 }]);
		expect((await ask(activityRoute, {}, 'year=abc')).status).toBe(400);
		expect((await ask(activityRoute, {}, 'year=1999')).status).toBe(400);
	});
	it('caches for five minutes, so a change shows up quickly', async () => {
		expect((await ask(listRoute)).headers.get('cache-control')).toBe('public, max-age=300');
	});
});
