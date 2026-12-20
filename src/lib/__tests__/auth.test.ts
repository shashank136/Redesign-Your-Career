import { beforeAll, describe, expect, it, vi } from 'vitest';
import { authenticate, guardMe, type AuthEnv } from '../auth';

const TEAM = 'https://team.cloudflareaccess.com';
const AUD = 'me-aud';
const enc = (o: unknown) => btoa(JSON.stringify(o)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
let pair: CryptoKeyPair;

async function token(payload: Record<string, unknown>) {
	const head = enc({ alg: 'RS256', kid: 'k1' });
	const body = enc(payload);
	const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${head}.${body}`));
	const s = btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
	return `${head}.${body}.${s}`;
}
const claims = (over: Record<string, unknown> = {}) => ({
	iss: TEAM, aud: [AUD], exp: Math.floor(Date.now() / 1000) + 600, email: 'Owner@Example.com', ...over,
});
const req = (path: string, jwt?: string, headers: Record<string, string> = {}) =>
	new Request(`https://themindtrail.com${path}`, { headers: { ...(jwt ? { 'cf-access-jwt-assertion': jwt } : {}), ...headers } });

/** A users table in memory, enough for the two statements auth.ts runs. */
function fakeDb() {
	const rows = new Map<string, { id: string; email: string }>();
	return {
		rows,
		prepare: (sql: string) => ({
			bind: (...v: unknown[]) => ({
				async run() {
					if (sql.startsWith('INSERT') && !rows.has(v[1] as string)) rows.set(v[1] as string, { id: v[0] as string, email: v[1] as string });
				},
				async first<T>() {
					return (rows.get(v[0] as string) ?? null) as T | null;
				},
			}),
		}),
	};
}
const mkEnv = (over: Partial<AuthEnv> = {}) => ({ DB: fakeDb(), ACCESS_TEAM_DOMAIN: TEAM, ME_ACCESS_AUD: AUD, ...over }) as AuthEnv & { DB: ReturnType<typeof fakeDb> };

beforeAll(async () => {
	pair = await crypto.subtle.generateKey(
		{ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
		true,
		['sign', 'verify'],
	);
	const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' };
	vi.stubGlobal('fetch', async () => Response.json({ keys: [jwk] }));
});

describe('authenticate', () => {
	it('creates the user once and returns the same id afterwards', async () => {
		const env = mkEnv();
		const a = await authenticate(req('/me/', await token(claims())), env);
		const b = await authenticate(req('/me/', await token(claims())), env);
		expect(a?.email).toBe('owner@example.com');
		expect(b?.id).toBe(a?.id);
		expect(env.DB.rows.size).toBe(1);
	});
	it('rejects a missing token, a forged email header, the wrong audience and an expired token', async () => {
		const env = mkEnv();
		expect(await authenticate(req('/me/'), env)).toBeNull();
		expect(await authenticate(req('/me/', undefined, { 'cf-access-authenticated-user-email': 'owner@example.com' }), env)).toBeNull();
		expect(await authenticate(req('/me/', await token(claims({ aud: ['other'] }))), env)).toBeNull();
		expect(await authenticate(req('/me/', await token(claims({ exp: 1 }))), env)).toBeNull();
		expect(env.DB.rows.size).toBe(0);
	});
	it('the dev email works only when dev is on', async () => {
		const env = mkEnv({ DEV_USER_EMAIL: 'Dev@Example.com' });
		expect((await authenticate(req('/me/'), env, true))?.email).toBe('dev@example.com');
		expect(await authenticate(req('/me/'), env, false)).toBeNull(); // a production build ignores it
	});
});

describe('guardMe', () => {
	it('answers 401 without a valid token on every /me and /api/me path', async () => {
		const env = mkEnv();
		for (const path of ['/me', '/me/', '/me/planner/', '/me/expeditions/new', '/api/me', '/api/me/whoami', '/api/me/anything/else', '/me/chess-game-review/', '/api/me/review']) {
			const r = await guardMe(req(path), env);
			expect(r && 'response' in r && r.response.status, path).toBe(401);
		}
		const api = await guardMe(req('/api/me/whoami'), env);
		expect(api && 'response' in api && (await api.response.json())).toEqual({ error: 'unauthorized' });
	});
	it('/api/me/review (the owner\'s AI review) is refused without a valid Access token, GET and POST, bad token too', async () => {
		for (const method of ['GET', 'POST']) {
			for (const jwt of [undefined, 'not.a.jwt']) {
				const r = await guardMe(new Request('https://themindtrail.com/api/me/review', { method, headers: jwt ? { 'cf-access-jwt-assertion': jwt } : {} }), mkEnv());
				expect(r && 'response' in r && r.response.status, `${method} ${jwt}`).toBe(401);
			}
		}
	});
	it('a bad token is a 401, not an error', async () => {
		const r = await guardMe(req('/me/', 'not.a.jwt'), mkEnv());
		expect(r && 'response' in r && r.response.status).toBe(401);
	});
	it('lets other paths through untouched, including look-alikes', async () => {
		const env = mkEnv();
		for (const path of ['/', '/planner/', '/memo/', '/me-too', '/api/planner', '/api/meeting', '/blog/me/']) {
			expect(await guardMe(req(path), env), path).toBeNull();
		}
	});
	it('returns the user for a valid token', async () => {
		const r = await guardMe(req('/api/me/whoami', await token(claims())), mkEnv());
		expect(r && 'user' in r && r.user.email).toBe('owner@example.com');
	});
	describe('writes', () => {
		const post = async (headers: Record<string, string>, method = 'POST') => {
			const r = await guardMe(
				new Request('https://themindtrail.com/api/me/planner/sync', { method, headers: { 'cf-access-jwt-assertion': await token(claims()), ...headers } }),
				mkEnv(),
			);
			return r && 'response' in r ? r.response.status : 'ok';
		};
		const json = { 'content-type': 'application/json' };
		it('allows same-origin JSON, with or without browser headers', async () => {
			expect(await post({ ...json, origin: 'https://themindtrail.com' })).toBe('ok');
			expect(await post({ ...json, 'sec-fetch-site': 'same-origin' })).toBe('ok');
			expect(await post({ 'content-type': 'application/json; charset=utf-8' })).toBe('ok');
			expect(await post({ ...json }, 'PUT')).toBe('ok');
			expect(await post({ origin: 'https://themindtrail.com' }, 'DELETE')).toBe('ok');
		});
		it('refuses cross-site writes', async () => {
			expect(await post({ ...json, origin: 'https://evil.example' })).toBe(403);
			expect(await post({ ...json, origin: 'null' })).toBe(403);
			expect(await post({ ...json, 'sec-fetch-site': 'cross-site' })).toBe(403);
			expect(await post({ ...json, 'sec-fetch-site': 'same-site' })).toBe(403);
			expect(await post({ origin: 'https://evil.example' }, 'DELETE')).toBe(403);
		});
		it('refuses a non-JSON body (what a cross-site form can send)', async () => {
			expect(await post({ origin: 'https://themindtrail.com', 'content-type': 'text/plain' })).toBe(403);
			expect(await post({ 'content-type': 'application/x-www-form-urlencoded' })).toBe(403);
			expect(await post({})).toBe(403);
		});
		it('does not touch reads or pages', async () => {
			const r = await guardMe(new Request('https://themindtrail.com/api/me/whoami', { headers: { 'cf-access-jwt-assertion': await token(claims()), origin: 'https://evil.example' } }), mkEnv());
			expect(r && 'user' in r).toBe(true);
			const page = await guardMe(new Request('https://themindtrail.com/me/', { method: 'POST', headers: { 'cf-access-jwt-assertion': await token(claims()) } }), mkEnv());
			expect(page && 'user' in page).toBe(true);
		});
		it('still answers 401 (not 403) when not signed in', async () => {
			const r = await guardMe(new Request('https://themindtrail.com/api/me/planner/sync', { method: 'POST', headers: { origin: 'https://evil.example' } }), mkEnv());
			expect(r && 'response' in r && r.response.status).toBe(401);
		});
	});
});
