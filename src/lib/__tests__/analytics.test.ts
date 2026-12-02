import { describe, expect, it } from 'vitest';
import { fetchAnalytics, percent } from '../analytics';

const env = { CF_ANALYTICS_TOKEN: 'tok', CF_ACCOUNT_ID: 'acc' };
const now = new Date('2026-12-02T12:00:00Z');
const reply = (data: unknown, status = 200) => async () => new Response(JSON.stringify(data), { status });

describe('fetchAnalytics', () => {
	it('refuses without a token or account', async () => {
		await expect(fetchAnalytics({}, 7, now, reply({}))).rejects.toThrow('not configured');
	});

	it('asks for real browsers on this site only, leaving /me out, over the window', async () => {
		let sent: { variables: { f: Record<string, unknown> } } | undefined;
		let auth = '';
		await fetchAnalytics(env, 7, now, async (_url, init) => {
			sent = JSON.parse(String(init?.body));
			auth = new Headers(init?.headers).get('authorization') ?? '';
			return new Response(JSON.stringify({ data: { viewer: { accounts: [{}] } } }));
		});
		expect(auth).toBe('Bearer tok');
		expect(sent?.variables.f).toMatchObject({ bot: 0, requestHost: 'themindtrail.com', requestPath_notlike: '/me%', datetime_geq: '2026-11-25T12:00:00.000Z' });
	});

	it('maps the groups and drops empty names', async () => {
		const r = await fetchAnalytics(
			env,
			30,
			now,
			reply({
				data: {
					viewer: {
						accounts: [
							{
								total: [{ count: 40, sum: { visits: 12 } }],
								devices: [{ count: 30, dimensions: { deviceType: 'desktop' } }],
								countries: [{ count: 25, dimensions: { countryName: 'US' } }, { count: 5, dimensions: { countryName: null } }],
								systems: [{ count: 18, dimensions: { userAgentOS: 'iOS' } }, { count: 2, dimensions: { userAgentOS: '' } }],
								pages: [{ count: 20, dimensions: { requestPath: '/planner/' } }],
								referrers: [{ count: 9, dimensions: { refererHost: 'themindtrail.com' } }, { count: 3, dimensions: { refererHost: 'www.linkedin.com' } }],
							},
						],
					},
				},
			}),
		);
		expect(r).toEqual({
			days: 30,
			visits: 12,
			loads: 40,
			devices: [{ name: 'desktop', loads: 30 }],
			countries: [{ name: 'US', loads: 25 }],
			systems: [
				{ name: 'iOS', loads: 18 },
				{ name: 'Unknown', loads: 2 },
			],
			pages: [{ name: '/planner/', loads: 20 }],
			referrers: [{ name: 'www.linkedin.com', loads: 3 }],
		});
	});

	it('reports empty data as zeros', async () => {
		const r = await fetchAnalytics(env, 7, now, reply({ data: { viewer: { accounts: [{ total: [] }] } } }));
		expect(r.visits).toBe(0);
		expect(r.pages).toEqual([]);
	});

	it('throws on an HTTP or GraphQL error', async () => {
		await expect(fetchAnalytics(env, 7, now, reply({}, 403))).rejects.toThrow('403');
		await expect(fetchAnalytics(env, 7, now, reply({ errors: [{ message: 'no access' }] }))).rejects.toThrow('no access');
	});
});

describe('percent', () => {
	it('rounds and guards zero', () => {
		expect(percent(1, 3)).toBe(33);
		expect(percent(5, 0)).toBe(0);
	});
});
