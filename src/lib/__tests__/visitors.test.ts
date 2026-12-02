import { describe, expect, it } from 'vitest';
import { estimateVisitors, fetchVisitors, type PageHit } from '../visitors';

const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
const hit = (ip: string, country: string, over: Partial<PageHit> = {}): PageHit => ({ ip, country, userAgent: CHROME, loads: 3, ...over });
const styled = (...ips: string[]) => new Set(ips);

describe('estimateVisitors', () => {
	it('counts an address that opened a page and loaded the stylesheet', () => {
		const v = estimateVisitors([hit('1', 'US'), hit('2', 'US'), hit('3', 'IN')], styled('1', '2', '3'), new Set(), 1);
		expect(v).toEqual({ visitors: 3, seen: 3, countries: [{ name: 'US', loads: 2 }, { name: 'IN', loads: 1 }] });
	});

	it('leaves out addresses that never loaded the stylesheet', () => {
		const v = estimateVisitors([hit('1', 'US'), hit('2', 'RU')], styled('1'), new Set(), 1);
		expect(v.visitors).toBe(1);
		expect(v.seen).toBe(2);
	});

	it('leaves out bots by name, empty and old-iPhone browser strings', () => {
		const agents = ['Mozilla/5.0 (compatible; bingbot/2.0)', 'python-requests/2.34', '', 'Mozilla/5.0 (iPhone; CPU iPhone OS 13_2_3 like Mac OS X)', 'HeadlessChrome/120'];
		const hits = agents.map((userAgent, i) => hit(`b${i}`, 'US', { userAgent }));
		expect(estimateVisitors(hits, styled(...hits.map((h) => h.ip)), new Set(), 1).visitors).toBe(0);
	});

	it('leaves out an address that loads pages at a robot pace, scaled by the window', () => {
		const h = [hit('1', 'SG', { loads: 74 })];
		expect(estimateVisitors(h, styled('1'), new Set(), 1).visitors).toBe(0);
		expect(estimateVisitors(h, styled('1'), new Set(), 7).visitors).toBe(1);
	});

	it('leaves out the owner everywhere, even from the "seen" total', () => {
		const v = estimateVisitors([hit('me', 'US'), hit('2', 'US')], styled('me', '2'), new Set(['me']), 1);
		expect(v).toMatchObject({ visitors: 1, seen: 1 });
	});

	it('treats one address with several browser strings as a bot if any is a bot', () => {
		const v = estimateVisitors([hit('1', 'US'), hit('1', 'US', { userAgent: 'curl/8.7' })], styled('1'), new Set(), 1);
		expect(v.visitors).toBe(0);
	});
});

describe('fetchVisitors', () => {
	const env = { CF_ANALYTICS_TOKEN: 'tok', CF_ZONE_ID: 'zone' };
	const reply = (data: unknown, status = 200) => async () => new Response(JSON.stringify(data), { status });

	it('refuses without a token or zone', async () => {
		await expect(fetchVisitors({}, 7, new Date(), reply({}))).rejects.toThrow('not configured');
	});

	it('maps the answer, taking the owner from the /api/me callers', async () => {
		const g = (ip: string, extra = {}) => ({ count: 3, dimensions: { clientIP: ip, clientCountryName: 'US', userAgent: CHROME, ...extra } });
		const v = await fetchVisitors(
			env,
			1,
			new Date('2026-12-02T12:00:00Z'),
			reply({ data: { viewer: { zones: [{ pages: [g('me'), g('a'), g('b')], styles: [g('me'), g('a')], owner: [g('me')] }] } } }),
		);
		expect(v).toEqual({ visitors: 1, seen: 2, countries: [{ name: 'US', loads: 1 }] });
	});

	it('throws on an HTTP or GraphQL error (for example a missing permission)', async () => {
		await expect(fetchVisitors(env, 1, new Date(), reply({}, 403))).rejects.toThrow('403');
		await expect(fetchVisitors(env, 1, new Date(), reply({ errors: [{ message: 'not authorized' }] }))).rejects.toThrow('not authorized');
	});
});
