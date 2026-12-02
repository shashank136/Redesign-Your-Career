// An estimate of real visitors from Cloudflare's own request statistics (the edge sees every request, so unlike the
// Web Analytics script it is not blinded by ad blockers). A "visitor" is one network address that opened a page AND
// loaded the site's stylesheet (real browsers always do, scrapers mostly don't), is not an obvious bot, did not load
// pages at a robot's pace, and is not the owner. Only totals leave this file: no address is shown or stored.
import type { Row } from './analytics';

export interface VisitorsEnv {
	CF_ANALYTICS_TOKEN?: string;
	/** The zone's id (not a secret). */
	CF_ZONE_ID?: string;
}

export interface Visitors {
	/** Likely real visitors. */
	visitors: number;
	/** Every address that opened a page, bots included. */
	seen: number;
	countries: Row[];
}

export interface PageHit {
	ip: string;
	country: string;
	userAgent: string;
	loads: number;
}

// Names bots give themselves, an empty browser string, and the old "iPhone OS 13_2_3" string scrapers copy.
const BOT_AGENT = /bot|crawl|spider|python|curl|headless|compatible|scrap|research|enricher|fetch|iPhone OS 13_2_3/i;
/** More page loads per day than a person opens is a script. */
const MAX_LOADS_PER_DAY = 40;

export function estimateVisitors(hits: PageHit[], styleIps: Set<string>, ownerIps: Set<string>, days: number): Visitors {
	const byIp = new Map<string, { country: string; loads: number; bot: boolean }>();
	for (const h of hits) {
		const v = byIp.get(h.ip) ?? { country: h.country, loads: 0, bot: false };
		v.loads += h.loads;
		v.bot ||= !h.userAgent || BOT_AGENT.test(h.userAgent);
		byIp.set(h.ip, v);
	}
	const countries = new Map<string, number>();
	let visitors = 0;
	let seen = 0;
	for (const [ip, v] of byIp) {
		if (ownerIps.has(ip)) continue;
		seen++;
		if (v.bot || !styleIps.has(ip) || v.loads > MAX_LOADS_PER_DAY * days) continue;
		visitors++;
		countries.set(v.country, (countries.get(v.country) ?? 0) + 1);
	}
	return {
		visitors,
		seen,
		countries: [...countries].map(([name, loads]) => ({ name, loads })).filter((r) => r.name).sort((a, b) => b.loads - a.loads),
	};
}

const ENDPOINT = 'https://api.cloudflare.com/client/v4/graphql';
const FROM = (kind: string) =>
	`datetime_geq:$s,datetime_leq:$e,requestSource:"eyeball",edgeResponseStatus:200,clientRequestHTTPMethodName:"GET",edgeResponseContentTypeName:"${kind}"`;
const QUERY = `query($z:String!,$s:Time!,$e:Time!){viewer{zones(filter:{zoneTag:$z}){
	pages:httpRequestsAdaptiveGroups(limit:5000,filter:{${FROM('html')}}){count dimensions{clientIP clientCountryName userAgent}}
	styles:httpRequestsAdaptiveGroups(limit:5000,filter:{${FROM('css')}}){dimensions{clientIP}}
	owner:httpRequestsAdaptiveGroups(limit:200,filter:{datetime_geq:$s,datetime_leq:$e,edgeResponseStatus:200,clientRequestPath_like:"/api/me/%"}){dimensions{clientIP}}
}}}`;

type G<D> = { count: number; dimensions: D }[];

/** The owner is whoever called the sign-in-only /api/me routes in the window, so no address needs to be kept in the repo. */
export async function fetchVisitors(env: VisitorsEnv, days: number, now = new Date(), fetchFn: typeof fetch = fetch): Promise<Visitors> {
	if (!env.CF_ANALYTICS_TOKEN || !env.CF_ZONE_ID) throw new Error('not configured');
	const res = await fetchFn(ENDPOINT, {
		method: 'POST',
		headers: { authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, 'content-type': 'application/json' },
		body: JSON.stringify({ query: QUERY, variables: { z: env.CF_ZONE_ID, s: new Date(now.getTime() - days * 864e5).toISOString(), e: now.toISOString() } }),
	});
	if (!res.ok) throw new Error(`Cloudflare answered ${res.status}`);
	const body = (await res.json()) as {
		data?: { viewer: { zones: { pages?: G<{ clientIP: string; clientCountryName: string; userAgent: string }>; styles?: G<{ clientIP: string }>; owner?: G<{ clientIP: string }> }[] } };
		errors?: { message: string }[] | null;
	};
	if (body.errors?.length) throw new Error(body.errors[0]!.message);
	const z = body.data?.viewer.zones[0];
	const hits = (z?.pages ?? []).map((g) => ({ ip: g.dimensions.clientIP, country: g.dimensions.clientCountryName, userAgent: g.dimensions.userAgent, loads: g.count }));
	return estimateVisitors(
		hits,
		new Set((z?.styles ?? []).map((g) => g.dimensions.clientIP)),
		new Set((z?.owner ?? []).map((g) => g.dimensions.clientIP)),
		days,
	);
}
