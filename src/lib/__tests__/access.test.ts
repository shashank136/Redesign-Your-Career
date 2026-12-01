import { beforeAll, describe, expect, it, vi } from 'vitest';
import { verifyAccess } from '../access';

const TEAM = 'https://team.cloudflareaccess.com';
const env = { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: 'aud123' };
const enc = (o: unknown) => btoa(JSON.stringify(o)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
let pair: CryptoKeyPair;

async function token(payload: Record<string, unknown>, kid = 'k1', key?: CryptoKey) {
	const head = enc({ alg: 'RS256', kid });
	const body = enc(payload);
	const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key ?? pair.privateKey, new TextEncoder().encode(`${head}.${body}`));
	const s = btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
	return `${head}.${body}.${s}`;
}
const req = (jwt?: string) => new Request('https://x/api/planner', { headers: jwt ? { 'cf-access-jwt-assertion': jwt } : {} });
const good = { iss: TEAM, aud: ['aud123'], exp: Math.floor(Date.now() / 1000) + 600, email: 'Me@Example.com' };

beforeAll(async () => {
	pair = await crypto.subtle.generateKey(
		{ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
		true,
		['sign', 'verify'],
	);
	const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' };
	vi.stubGlobal('fetch', async () => Response.json({ keys: [jwk] }));
});

describe('verifyAccess', () => {
	it('returns the lower-cased email for a valid token', async () => {
		expect(await verifyAccess(req(await token(good)), env)).toBe('me@example.com');
	});
	it('rejects a missing token, and a forged email header on its own', async () => {
		expect(await verifyAccess(req(), env)).toBeNull();
		const r = new Request('https://x', { headers: { 'cf-access-authenticated-user-email': 'me@example.com' } });
		expect(await verifyAccess(r, env)).toBeNull();
	});
	it('rejects wrong audience, issuer, expired and unconfigured', async () => {
		expect(await verifyAccess(req(await token({ ...good, aud: ['other'] })), env)).toBeNull();
		expect(await verifyAccess(req(await token({ ...good, iss: 'https://evil.example' })), env)).toBeNull();
		expect(await verifyAccess(req(await token({ ...good, exp: 1 })), env)).toBeNull();
		expect(await verifyAccess(req(await token(good)), { ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '' })).toBeNull();
	});
	it('rejects a token signed with another key', async () => {
		const other = await crypto.subtle.generateKey(
			{ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
			true,
			['sign'],
		);
		expect(await verifyAccess(req(await token(good, 'k1', other.privateKey)), env)).toBeNull();
	});
});
