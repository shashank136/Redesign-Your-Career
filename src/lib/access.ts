// Verifies the Cloudflare Access login token (the cf-access-jwt-assertion header) and returns the signed-in email.
// The plain email header is not trusted: only a token signed by our Access team and issued for this app passes.

interface AccessEnv {
	ACCESS_TEAM_DOMAIN: string; // https://<team>.cloudflareaccess.com
	ACCESS_AUD: string; // the Access application's AUD tag
}

interface Jwk extends JsonWebKey {
	kid?: string;
}

let keys: { at: number; list: Jwk[] } | undefined;

const b64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function getKeys(team: string, refresh = false): Promise<Jwk[]> {
	if (!refresh && keys && Date.now() - keys.at < 3600_000) return keys.list;
	const res = await fetch(`${team}/cdn-cgi/access/certs`);
	if (!res.ok) throw new Error('certs');
	const { keys: list } = (await res.json()) as { keys: Jwk[] };
	keys = { at: Date.now(), list };
	return list;
}

export async function verifyAccess(request: Request, env: AccessEnv): Promise<string | null> {
	const token = request.headers.get('cf-access-jwt-assertion');
	if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
	const [h, p, s] = token.split('.');
	if (!h || !p || !s) return null;
	try {
		const header = JSON.parse(new TextDecoder().decode(b64(h)));
		const payload = JSON.parse(new TextDecoder().decode(b64(p)));
		if (header.alg !== 'RS256') return null;
		let jwk = (await getKeys(env.ACCESS_TEAM_DOMAIN)).find((k) => k.kid === header.kid);
		jwk ??= (await getKeys(env.ACCESS_TEAM_DOMAIN, true)).find((k) => k.kid === header.kid); // key rotated
		if (!jwk) return null;
		const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
		const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64(s), new TextEncoder().encode(`${h}.${p}`));
		const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
		const valid =
			ok &&
			payload.iss === env.ACCESS_TEAM_DOMAIN &&
			aud.includes(env.ACCESS_AUD) &&
			payload.exp * 1000 > Date.now() &&
			typeof payload.email === 'string';
		return valid ? payload.email.toLowerCase() : null;
	} catch {
		return null;
	}
}
