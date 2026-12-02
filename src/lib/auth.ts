// Server-side sign-in check for /me and /api/me. Cloudflare Access sits in front, but the Worker verifies the
// signed token itself and never trusts the plain email header.
import { verifyAccess } from './access';

export interface User {
	id: string;
	email: string;
}

interface Db {
	prepare(sql: string): {
		bind(...values: unknown[]): { first<T>(): Promise<T | null>; run(): Promise<unknown> };
	};
}

export interface AuthEnv {
	DB: Db;
	ACCESS_TEAM_DOMAIN: string;
	/** AUD tag of the Access application that covers /me/* and /api/me/*. */
	ME_ACCESS_AUD: string;
	/** Local development only (`astro dev`): sign in as this email without a token. */
	DEV_USER_EMAIL?: string;
}

async function findOrCreateUser(db: Db, email: string): Promise<User> {
	await db
		.prepare('INSERT INTO users (id, email, created_at) VALUES (?1, ?2, ?3) ON CONFLICT(email) DO NOTHING')
		.bind(crypto.randomUUID(), email, new Date().toISOString())
		.run();
	const user = await db.prepare('SELECT id, email FROM users WHERE email = ?1').bind(email).first<User>();
	if (!user) throw new Error('user row missing');
	return user;
}

/** The signed-in user, or null. `dev` must come from the build (`import.meta.env.DEV`), never from a request. */
export async function authenticate(request: Request, env: AuthEnv, dev = false): Promise<User | null> {
	const email =
		dev && env.DEV_USER_EMAIL
			? env.DEV_USER_EMAIL.toLowerCase()
			: await verifyAccess(request, { ACCESS_TEAM_DOMAIN: env.ACCESS_TEAM_DOMAIN, ACCESS_AUD: env.ME_ACCESS_AUD });
	return email ? findOrCreateUser(env.DB, email) : null;
}

const isPrivate = (path: string) => /^\/(api\/)?me(\/|$)/.test(path);
const isApi = (path: string) => path.startsWith('/api/');

/**
 * Cross-site request protection for state-changing API calls (the Access cookie rides along on cross-site requests).
 * Writes must come from this site and carry JSON, which a plain cross-site form can't send. Non-browser clients send
 * neither Origin nor Sec-Fetch-Site and can't be tricked into it, so they pass.
 */
function writeRefusal(request: Request): string | null {
	if (request.method === 'GET' || request.method === 'HEAD') return null;
	const origin = request.headers.get('origin');
	const site = request.headers.get('sec-fetch-site');
	if (origin !== null ? origin !== new URL(request.url).origin : site !== null && site !== 'same-origin' && site !== 'none') return 'cross-site request refused';
	if (request.method !== 'DELETE' && !/^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '')) return 'content-type must be application/json';
	return null;
}

/**
 * Called for every request. null = not a private path. Otherwise either the user or a 401 response.
 * One place decides, so a new /me or /api/me route can't forget the check.
 */
export async function guardMe(
	request: Request,
	env: AuthEnv,
	dev = false,
): Promise<null | { user: User } | { response: Response }> {
	const path = new URL(request.url).pathname;
	if (!isPrivate(path)) return null;
	const user = await authenticate(request, env, dev).catch(() => null);
	const headers = { 'cache-control': 'no-store' };
	if (user) {
		const blocked = isApi(path) && writeRefusal(request);
		return blocked ? { response: Response.json({ error: blocked }, { status: 403, headers }) } : { user };
	}
	return {
		response: isApi(path)
			? Response.json({ error: 'unauthorized' }, { status: 401, headers })
			: new Response('Sign-in required.', { status: 401, headers: { ...headers, 'content-type': 'text/plain' } }),
	};
}
