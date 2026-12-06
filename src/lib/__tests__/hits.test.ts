import { beforeEach, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:workers';
import { POST } from '../../pages/api/hit';
import { deviceOf, duration, MAX_VIEWS_PER_DAY, parseHit, readCounter, recordHit, visitorHash } from '../hits';
import { sqliteDb } from './sqlite-d1';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const seen = (ip: string, ua = MAC, country = 'US') => ({ ip, ua, country, ownHost: 'themindtrail.com' });
const view = (id: string, path = '/', ref = '') => ({ t: 'v' as const, id, path, ref });
const at = (iso: string) => new Date(iso);

let db: ReturnType<typeof sqliteDb>;
beforeEach(() => {
	db = sqliteDb('migrations/0005_page_views.sql');
	(env as { DB: unknown }).DB = db;
});

describe('parseHit (what the browser may send)', () => {
	it('accepts a view and a leave, and clamps time to 30 minutes', () => {
		expect(parseHit({ t: 'v', id: 'abcdef12-3456', path: '/planner/', ref: 'WWW.LinkedIn.com' })).toEqual({ t: 'v', id: 'abcdef12-3456', path: '/planner/', ref: 'www.linkedin.com' });
		expect(parseHit({ t: 'l', id: 'abcdef12-3456', s: 99999 })).toEqual({ t: 'l', id: 'abcdef12-3456', s: 1800 });
	});
	it('refuses bad ids, paths outside the public site, and junk', () => {
		for (const bad of [null, 'x', { t: 'v', id: 'short', path: '/' }, { t: 'v', id: 'abcdef12', path: 'http://x' }, { t: 'v', id: 'abcdef12', path: '/me/planner/' }, { t: 'v', id: 'abcdef12', path: '/api/hit' }, { t: 'l', id: 'abcdef12', s: -1 }, { t: 'x', id: 'abcdef12' }])
			expect(parseHit(bad), JSON.stringify(bad)).toBeNull();
	});
	it('drops a referrer that is not a plain host name', () => {
		expect(parseHit({ t: 'v', id: 'abcdef12', path: '/', ref: '<script>' })).toMatchObject({ ref: '' });
	});
});

describe('deviceOf', () => {
	it('tells phones, tablets and computers apart', () => {
		expect(deviceOf(IPHONE)).toEqual({ device: 'mobile', os: 'iOS' });
		expect(deviceOf(MAC)).toEqual({ device: 'desktop', os: 'macOS' });
		expect(deviceOf('Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari')).toEqual({ device: 'mobile', os: 'Android' });
		expect(deviceOf('Mozilla/5.0 (Linux; Android 14; SM-X710) Safari')).toEqual({ device: 'tablet', os: 'Android' });
		expect(deviceOf('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)')).toEqual({ device: 'tablet', os: 'iPadOS' });
		expect(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toEqual({ device: 'desktop', os: 'Windows' });
	});
});

describe('recording and reading', () => {
	it('stores no address, only a daily hash, and keeps the same person apart from others within a day', async () => {
		const now = at('2026-12-06T10:00:00Z');
		await recordHit(db, view('aaaaaaaa-1'), seen('203.0.113.5'), now);
		await recordHit(db, view('aaaaaaaa-2', '/planner/'), seen('203.0.113.5'), now);
		await recordHit(db, view('bbbbbbbb-1'), seen('198.51.100.7', IPHONE, 'IN'), now);
		const rows = db.raw.prepare('SELECT * FROM page_views').all() as Record<string, unknown>[];
		expect(JSON.stringify(rows)).not.toContain('203.0.113.5');
		expect(new Set(rows.map((r) => r.visitor)).size).toBe(2);
		const c = await readCounter(db, 1, now);
		expect(c).toMatchObject({ visitors: 2, views: 3, countries: [{ name: 'US', loads: 2 }, { name: 'IN', loads: 1 }] });
		expect(c.devices).toEqual([{ name: 'desktop', loads: 2 }, { name: 'mobile', loads: 1 }]);
	});

	it('changes the salt every day and deletes the old one, so a hash cannot be recomputed later', async () => {
		await recordHit(db, view('aaaaaaaa-1'), seen('203.0.113.5'), at('2026-12-05T23:00:00Z'));
		const first = (db.raw.prepare('SELECT salt FROM hit_salts').get() as { salt: string }).salt;
		await recordHit(db, view('aaaaaaaa-2'), seen('203.0.113.5'), at('2026-12-06T01:00:00Z'));
		const salts = db.raw.prepare('SELECT day, salt FROM hit_salts').all() as { day: string; salt: string }[];
		expect(salts).toEqual([{ day: '2026-12-06', salt: expect.any(String) }]);
		expect(salts[0]!.salt).not.toBe(first);
		const visitors = db.raw.prepare('SELECT visitor FROM page_views ORDER BY ts').all() as { visitor: string }[];
		expect(visitors[0]!.visitor).not.toBe(visitors[1]!.visitor);
		expect(visitors[0]!.visitor).toBe(await visitorHash(first, '203.0.113.5', MAC));
		// over the two days the same person counts once per day
		expect((await readCounter(db, 7, at('2026-12-06T02:00:00Z'))).visitors).toBe(2);
	});

	it('records time on page, only ever upward, and averages it per page', async () => {
		const now = at('2026-12-06T10:00:00Z');
		await recordHit(db, view('aaaaaaaa-1', '/blog/x/'), seen('203.0.113.5'), now);
		await recordHit(db, view('bbbbbbbb-1', '/blog/x/'), seen('198.51.100.7'), now);
		await recordHit(db, { t: 'l', id: 'aaaaaaaa-1', s: 90 }, seen('203.0.113.5'), now);
		await recordHit(db, { t: 'l', id: 'aaaaaaaa-1', s: 30 }, seen('203.0.113.5'), now);
		await recordHit(db, { t: 'l', id: 'bbbbbbbb-1', s: 30 }, seen('198.51.100.7'), now);
		const c = await readCounter(db, 1, now);
		expect(c.seconds).toBe(60);
		expect(c.pages).toEqual([{ name: '/blog/x/', loads: 2, seconds: 60 }]);
	});

	it('ignores a leave for an old or unknown view', async () => {
		await recordHit(db, view('aaaaaaaa-1'), seen('203.0.113.5'), at('2026-12-01T10:00:00Z'));
		await recordHit(db, { t: 'l', id: 'aaaaaaaa-1', s: 50 }, seen('203.0.113.5'), at('2026-12-06T10:00:00Z'));
		expect((db.raw.prepare('SELECT seconds FROM page_views').get() as { seconds: number }).seconds).toBe(0);
	});

	it('ignores a repeated view id and a visitor past the daily cap', async () => {
		const now = at('2026-12-06T10:00:00Z');
		await recordHit(db, view('aaaaaaaa-1'), seen('203.0.113.5'), now);
		await recordHit(db, view('aaaaaaaa-1'), seen('203.0.113.5'), now);
		for (let i = 0; i < MAX_VIEWS_PER_DAY + 5; i++) await recordHit(db, view(`cccccccc-${i}`), seen('192.0.2.1'), now);
		const c = await readCounter(db, 1, now);
		expect(c.views).toBe(1 + MAX_VIEWS_PER_DAY);
	});

	it('leaves the site itself out of "came from", and reads only the window', async () => {
		await recordHit(db, view('aaaaaaaa-1', '/', 'themindtrail.com'), seen('203.0.113.5'), at('2026-12-06T10:00:00Z'));
		await recordHit(db, view('aaaaaaaa-2', '/', 'www.linkedin.com'), seen('203.0.113.5'), at('2026-12-06T10:00:00Z'));
		await recordHit(db, view('aaaaaaaa-3', '/', 'old.example'), seen('203.0.113.5'), at('2026-11-01T10:00:00Z'));
		const c = await readCounter(db, 1, at('2026-12-06T12:00:00Z'));
		expect(c.referrers).toEqual([{ name: 'www.linkedin.com', loads: 1 }]);
		expect(c.views).toBe(2);
	});

	it('formats time on page', () => {
		expect([duration(0), duration(45), duration(60), duration(80)]).toEqual(['–', '45s', '1m', '1m 20s']);
	});
});

describe('POST /api/hit', () => {
	const post = (body: unknown, headers: Record<string, string> = {}) =>
		(POST as (c: never) => Promise<Response>)({
			request: new Request('https://themindtrail.com/api/hit', {
				method: 'POST',
				body: typeof body === 'string' ? body : JSON.stringify(body),
				headers: { origin: 'https://themindtrail.com', 'user-agent': MAC, 'cf-connecting-ip': '203.0.113.5', 'cf-ipcountry': 'GB', ...headers },
			}),
		} as never);
	const count = () => (db.raw.prepare('SELECT COUNT(*) AS n FROM page_views').get() as { n: number }).n;

	it('counts a view from this site, with the country Cloudflare reports', async () => {
		expect((await post(view('aaaaaaaa-1', '/about/'))).status).toBe(204);
		expect(db.raw.prepare('SELECT path, country, device, os FROM page_views').get()).toEqual({ path: '/about/', country: 'GB', device: 'desktop', os: 'macOS' });
	});
	it('refuses other sites and bad bodies', async () => {
		expect((await post(view('aaaaaaaa-1'), { origin: 'https://evil.example' })).status).toBe(403);
		expect((await post('not json')).status).toBe(400);
		expect((await post(view('aaaaaaaa-1', '/me/'))).status).toBe(400);
		expect(count()).toBe(0);
	});
	it("skips the owner's browser and bots, without telling them", async () => {
		expect((await post(view('aaaaaaaa-1'), { cookie: 'a=b; mt_owner=1' })).status).toBe(204);
		expect((await post(view('aaaaaaaa-2'), { 'user-agent': 'Mozilla/5.0 (compatible; bingbot/2.0)' })).status).toBe(204);
		expect((await post(view('aaaaaaaa-3'), { 'user-agent': '' })).status).toBe(204);
		expect(count()).toBe(0);
	});
	it('still answers 204 when the database fails, so a page never breaks', async () => {
		(env as { DB: unknown }).DB = sqliteDb();
		expect((await post(view('aaaaaaaa-1'))).status).toBe(204);
	});
});
