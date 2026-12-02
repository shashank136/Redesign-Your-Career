// Reads Cloudflare Web Analytics for the owner's private /me/analytics page. It uses the "RUM" dataset (what the site's
// Web Analytics beacon records): real browsers only, bots left out by Cloudflare. It has no IP, so the owner's own
// visits cannot be removed; /me/* pages are left out instead.
export interface AnalyticsEnv {
	/** API token with Account Analytics: Read. A secret: `wrangler secret put CF_ANALYTICS_TOKEN`. */
	CF_ANALYTICS_TOKEN?: string;
	CF_ACCOUNT_ID?: string;
}

export interface Row {
	name: string;
	loads: number;
}
export interface Analytics {
	days: number;
	visits: number;
	loads: number;
	devices: Row[];
	countries: Row[];
	systems: Row[];
	pages: Row[];
	referrers: Row[];
}

const ENDPOINT = 'https://api.cloudflare.com/client/v4/graphql';
const HOST = 'themindtrail.com';

const group = (alias: string, dimension: string, limit: number) =>
	`${alias}:rumPageloadEventsAdaptiveGroups(limit:${limit},orderBy:[count_DESC],filter:$f){count dimensions{${dimension}}}`;

const QUERY = `query($acc:String!,$f:AccountRumPageloadEventsAdaptiveGroupsFilter_InputObject!){viewer{accounts(filter:{accountTag:$acc}){
	total:rumPageloadEventsAdaptiveGroups(limit:1,filter:$f){count sum{visits}}
	${group('devices', 'deviceType', 6)}
	${group('countries', 'countryName', 250)}
	${group('systems', 'userAgentOS', 8)}
	${group('pages', 'requestPath', 12)}
	${group('referrers', 'refererHost', 10)}
}}}`;

type Groups = { count: number; dimensions: Record<string, string | null> }[];
const rows = (groups: Groups | undefined, key: string, empty = ''): Row[] =>
	(groups ?? []).map((g) => ({ name: g.dimensions[key] || empty, loads: g.count })).filter((r) => r.name);

/** `days` back from now, ending now. Throws on a missing token, an HTTP error or a GraphQL error. */
export async function fetchAnalytics(env: AnalyticsEnv, days: number, now = new Date(), fetchFn: typeof fetch = fetch): Promise<Analytics> {
	if (!env.CF_ANALYTICS_TOKEN || !env.CF_ACCOUNT_ID) throw new Error('not configured');
	const filter = {
		datetime_geq: new Date(now.getTime() - days * 864e5).toISOString(),
		datetime_leq: now.toISOString(),
		requestHost: HOST,
		bot: 0,
		requestPath_notlike: '/me%',
	};
	const res = await fetchFn(ENDPOINT, {
		method: 'POST',
		headers: { authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, 'content-type': 'application/json' },
		body: JSON.stringify({ query: QUERY, variables: { acc: env.CF_ACCOUNT_ID, f: filter } }),
	});
	if (!res.ok) throw new Error(`Cloudflare answered ${res.status}`);
	const body = (await res.json()) as { data?: { viewer: { accounts: Record<string, unknown>[] } }; errors?: { message: string }[] | null };
	if (body.errors?.length) throw new Error(body.errors[0]!.message);
	const a = body.data?.viewer.accounts[0] as
		| { total?: { count: number; sum: { visits: number } }[]; devices?: Groups; countries?: Groups; systems?: Groups; pages?: Groups; referrers?: Groups }
		| undefined;
	const total = a?.total?.[0];
	return {
		days,
		visits: total?.sum.visits ?? 0,
		loads: total?.count ?? 0,
		devices: rows(a?.devices, 'deviceType'),
		countries: rows(a?.countries, 'countryName'),
		systems: rows(a?.systems, 'userAgentOS', 'Unknown'),
		pages: rows(a?.pages, 'requestPath'),
		// the site's own pages are not a source: moving between its pages would otherwise top the list
		referrers: rows(a?.referrers, 'refererHost').filter((r) => r.name !== HOST),
	};
}

/** Share of `total` as a whole percent, for bars. */
export const percent = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
