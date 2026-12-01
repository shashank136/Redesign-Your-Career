import { describe, expect, it } from 'vitest';
import { GET } from '../../pages/api/me/whoami';

const call = (locals: object) => GET({ locals } as Parameters<typeof GET>[0]) as Promise<Response> | Response;

describe('/api/me/whoami', () => {
	it('refuses with 401 when no user was set, even if the middleware did not run', async () => {
		const r = await call({});
		expect(r.status).toBe(401);
	});
	it('returns the signed-in user', async () => {
		const r = await call({ user: { id: 'u1', email: 'owner@example.com' } });
		expect(r.status).toBe(200);
		expect(await r.json()).toEqual({ id: 'u1', email: 'owner@example.com' });
	});
});
