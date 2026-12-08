import { beforeEach, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:workers';
import { GET } from '../../pages/api/me/defog/index';
import { DELETE, PUT } from '../../pages/api/me/defog/[day]';
import { listPages, parsePut, savePage } from '../defog-api';
import { sqliteDb } from './sqlite-d1';

const user = { id: 'u1', email: 'owner@example.com' };
const other = { id: 'u2', email: 'someone@example.com' };
type Ctx = Parameters<typeof GET>[0];
const ctx = (extra: object) => extra as Ctx;
const put = (day: string, body: unknown, who: object | null = user) =>
	PUT(ctx({ locals: { user: who ?? undefined }, params: { day }, request: new Request(`https://x/api/me/defog/${day}`, { method: 'PUT', body: typeof body === 'string' ? body : JSON.stringify(body) }) }));
const del = (day: string, updatedAt: string, who: object | null = user) =>
	DELETE(ctx({ locals: { user: who ?? undefined }, params: { day }, url: new URL(`https://x/api/me/defog/${day}?updatedAt=${encodeURIComponent(updatedAt)}`) }));
const list = async (who: object = user) => (await (await GET(ctx({ locals: { user: who ?? undefined } }))).json()).pages;

const T1 = '2026-12-08T20:00:00.000Z';
const T2 = '2026-12-08T21:00:00.000Z';
let db: ReturnType<typeof sqliteDb>;
beforeEach(() => {
	db = sqliteDb('migrations/0006_defog_pages.sql');
	(env as { DB: unknown }).DB = db;
});

describe('/api/me/defog', () => {
	it('refuses without a signed-in user', async () => {
		expect((await GET(ctx({ locals: {} }))).status).toBe(401);
		expect((await put('2026-12-08', { text: 'x', updatedAt: T1 }, null)).status).toBe(401);
		expect((await del('2026-12-08', T1, null)).status).toBe(401);
	});

	it('saves, lists and deletes a page; the deletion stays as a marker', async () => {
		expect((await put('2026-12-08', { text: 'a busy head', updatedAt: T1 })).status).toBe(200);
		expect(await list()).toEqual([{ day: '2026-12-08', text: 'a busy head', updatedAt: T1 }]);
		expect((await del('2026-12-08', T2)).status).toBe(200);
		expect(await list()).toEqual([{ day: '2026-12-08', text: '', updatedAt: T2, deleted: true }]);
		expect((db.raw.prepare('SELECT text FROM defog_pages').get() as { text: string }).text).toBe('');
	});

	it('keeps the newest version: an older page cannot bring a deleted one back', async () => {
		await del('2026-12-08', T2);
		await put('2026-12-08', { text: 'stale device', updatedAt: T1 });
		expect((await list())[0]).toMatchObject({ deleted: true, updatedAt: T2 });
		await put('2026-12-09', { text: 'new', updatedAt: T2 });
		await put('2026-12-09', { text: 'old', updatedAt: T1 });
		expect((await list())[1]).toMatchObject({ text: 'new' });
	});

	it("never shows or changes another user's pages", async () => {
		await put('2026-12-08', { text: 'mine', updatedAt: T1 });
		await put('2026-12-08', { text: 'theirs', updatedAt: T2 }, other);
		await del('2026-12-08', T2, other);
		expect(await list()).toEqual([{ day: '2026-12-08', text: 'mine', updatedAt: T1 }]);
	});

	it('validates the day, the text and the time', async () => {
		expect((await put('2026-02-31', { text: 'x', updatedAt: T1 })).status).toBe(400);
		expect((await put('../x', { text: 'x', updatedAt: T1 })).status).toBe(400);
		expect((await put('2026-12-08', { text: '   ', updatedAt: T1 })).status).toBe(400);
		expect((await put('2026-12-08', { text: 'x', updatedAt: 'yesterday' })).status).toBe(400);
		expect((await put('2026-12-08', { text: 'x'.repeat(100_001), updatedAt: T1 })).status).toBe(413);
		expect((await put('2026-12-08', 'not json')).status).toBe(400);
		expect((await del('2026-12-08', 'nope')).status).toBe(400);
		expect((await put('2026-12-08', { text: 'x'.repeat(100_000), updatedAt: T1 })).status).toBe(200);
		expect(await list()).toHaveLength(1);
	});
});

describe('defog-api', () => {
	const now = Date.parse('2026-12-08T12:00:00.000Z');
	it('refuses days after tomorrow (UTC) and pulls a far-future clock back to now', () => {
		expect(parsePut('2026-12-09', { text: 'x', updatedAt: T1 }, now)).not.toHaveProperty('error');
		expect(parsePut('2026-12-10', { text: 'x', updatedAt: T1 }, now)).toEqual({ error: 'bad day' });
		expect(parsePut('2026-12-08', { text: 'x', updatedAt: '2030-01-01T00:00:00.000Z' }, now)).toMatchObject({ updatedAt: '2026-12-08T12:00:00.000Z' });
	});
	it('keeps text exactly as written', async () => {
		const text = "  <script>alert('x')</script>\n\n'; DROP TABLE defog_pages; --  ";
		await savePage(db, 'u1', { day: '2026-12-08', text, updatedAt: T1 });
		expect((await listPages(db, 'u1'))[0]!.text).toBe(text);
	});
});
