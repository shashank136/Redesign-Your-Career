// The site's own page-view counter: written by /api/hit (from src/scripts/hit.ts on every public page), read by
// /me/analytics. A view is counted only once the page has been visible for a few seconds in a real browser, so
// scrapers that never run the script and automated browsers drop out, and ad blockers don't block it (same site).
// No address is stored: visitors are told apart by a hash that is salted per UTC day (see migrations/0005).
import type { Db } from './planner-api';
import type { Row } from './analytics';

/** Set on the owner's browser by src/middleware.ts after a signed-in /me page, so their visits are never counted. */
export const OWNER_COOKIE = 'mt_owner=1; Path=/; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax';
export const isOwner = (request: Request) => /(?:^|;\s*)mt_owner=1(?:;|$)/.test(request.headers.get('cookie') ?? '');

/** Names bots give themselves, an empty browser string, and the old "iPhone OS 13_2_3" string scrapers copy. */
export const BOT_AGENT = /bot|crawl|spider|python|curl|headless|compatible|scrap|research|enricher|fetch|axios|iPhone OS 13_2_3/i;
export const isBot = (ua: string) => !ua || BOT_AGENT.test(ua);

/** Time on a page counts up to 30 minutes: a tab left open all day says nothing about reading. */
export const MAX_SECONDS = 1800;
/** More views than this from one visitor in a day is a script; the rest are ignored. */
export const MAX_VIEWS_PER_DAY = 100;

export function deviceOf(ua: string): { device: string; os: string } {
	const os = /iPhone|iPod/.test(ua)
		? 'iOS'
		: /iPad/.test(ua)
			? 'iPadOS'
			: /Android/.test(ua)
				? 'Android'
				: /CrOS/.test(ua)
					? 'ChromeOS'
					: /Windows/.test(ua)
						? 'Windows'
						: /Macintosh|Mac OS X/.test(ua)
							? 'macOS'
							: /Linux/.test(ua)
								? 'Linux'
								: 'Other';
	const device = /iPad/.test(ua) || (os === 'Android' && !/Mobile/.test(ua)) ? 'tablet' : /iPhone|iPod|Mobi/.test(ua) ? 'mobile' : 'desktop';
	return { device, os };
}

export type Hit = { t: 'v'; id: string; path: string; ref: string } | { t: 'l'; id: string; s: number };

/** The browser's message, checked. null = refuse. */
export function parseHit(body: unknown): Hit | null {
	if (typeof body !== 'object' || body === null) return null;
	const b = body as Record<string, unknown>;
	if (typeof b.id !== 'string' || !/^[a-z0-9-]{8,40}$/.test(b.id)) return null;
	if (b.t === 'v') {
		if (typeof b.path !== 'string' || !b.path.startsWith('/') || b.path.length > 200 || /^\/(api|me)(\/|$)/.test(b.path)) return null;
		const ref = typeof b.ref === 'string' && /^[a-z0-9.-]{1,100}$/i.test(b.ref) ? b.ref.toLowerCase() : '';
		return { t: 'v', id: b.id, path: b.path, ref };
	}
	if (b.t === 'l') {
		if (typeof b.s !== 'number' || !Number.isFinite(b.s) || b.s < 0) return null;
		return { t: 'l', id: b.id, s: Math.min(MAX_SECONDS, Math.round(b.s)) };
	}
	return null;
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** Today's salt, made on first use; yesterday's and older are deleted, so old hashes can't be recomputed. */
async function saltFor(db: Db, day: string): Promise<string> {
	await db.prepare('INSERT OR IGNORE INTO hit_salts (day, salt) VALUES (?1, ?2)').bind(day, hex(crypto.getRandomValues(new Uint8Array(16)).buffer)).run();
	await db.prepare('DELETE FROM hit_salts WHERE day < ?1').bind(day).run();
	const row = await db.prepare('SELECT salt FROM hit_salts WHERE day = ?1').bind(day).first<{ salt: string }>();
	if (!row) throw new Error('salt missing');
	return row.salt;
}

export async function visitorHash(salt: string, ip: string, ua: string): Promise<string> {
	return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}|${ip}|${ua}`))).slice(0, 16);
}

export interface Seen {
	ip: string;
	ua: string;
	country: string;
	ownHost: string;
}

/** Store a view, or the time spent on one. */
export async function recordHit(db: Db, hit: Hit, seen: Seen, now = new Date()): Promise<void> {
	if (hit.t === 'l') {
		// only a recent view can be updated, and time only grows (the page sends it each time it is hidden)
		await db.prepare('UPDATE page_views SET seconds = MAX(seconds, ?1) WHERE id = ?2 AND ts > ?3').bind(hit.s, hit.id, now.getTime() - 864e5).run();
		return;
	}
	const day = now.toISOString().slice(0, 10);
	const visitor = await visitorHash(await saltFor(db, day), seen.ip, seen.ua);
	const { device, os } = deviceOf(seen.ua);
	const country = /^[A-Z]{2}$/.test(seen.country) ? seen.country : '';
	const ref = hit.ref === seen.ownHost ? '' : hit.ref;
	await db
		.prepare(
			`INSERT OR IGNORE INTO page_views (id, ts, day, visitor, path, country, device, os, referrer)
			 SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
			 WHERE (SELECT COUNT(*) FROM page_views WHERE day = ?3 AND visitor = ?4) < ?10`,
		)
		.bind(hit.id, now.getTime(), day, visitor, hit.path, country, device, os, ref, MAX_VIEWS_PER_DAY)
		.run();
}

export interface PageRow extends Row {
	/** Average seconds visible, over views that reported a time. */
	seconds: number;
}
export interface Counter {
	/** Distinct visitors per UTC day, added up over the window. */
	visitors: number;
	views: number;
	/** Average seconds visible per view that reported a time; 0 when none did. */
	seconds: number;
	pages: PageRow[];
	countries: Row[];
	devices: Row[];
	systems: Row[];
	referrers: Row[];
}

export async function readCounter(db: Db, days: number, now = new Date()): Promise<Counter> {
	const since = now.getTime() - days * 864e5;
	const one = <T>(sql: string) => db.prepare(sql).bind(since).first<T>();
	const many = <T>(sql: string) => db.prepare(sql).bind(since).all<T>().then((r) => r.results);
	const top = (col: string, limit: number) =>
		many<Row>(`SELECT ${col} AS name, COUNT(*) AS loads FROM page_views WHERE ts >= ?1 AND ${col} != '' GROUP BY ${col} ORDER BY loads DESC, name LIMIT ${limit}`);
	const [totals, pages, countries, devices, systems, referrers] = await Promise.all([
		one<{ visitors: number; views: number; seconds: number | null }>(
			'SELECT COUNT(DISTINCT day || visitor) AS visitors, COUNT(*) AS views, AVG(NULLIF(seconds, 0)) AS seconds FROM page_views WHERE ts >= ?1',
		),
		many<PageRow & { seconds: number | null }>(
			'SELECT path AS name, COUNT(*) AS loads, AVG(NULLIF(seconds, 0)) AS seconds FROM page_views WHERE ts >= ?1 GROUP BY path ORDER BY loads DESC, name LIMIT 12',
		),
		top('country', 250),
		top('device', 4),
		top('os', 8),
		top('referrer', 10),
	]);
	return {
		visitors: totals?.visitors ?? 0,
		views: totals?.views ?? 0,
		seconds: Math.round(totals?.seconds ?? 0),
		pages: pages.map((p) => ({ ...p, seconds: Math.round(p.seconds ?? 0) })),
		countries,
		devices,
		systems,
		referrers,
	};
}

/** 0 -> "–", 45 -> "45s", 80 -> "1m 20s" */
export const duration = (s: number) => (s <= 0 ? '–' : s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${s % 60 ? ` ${s % 60}s` : ''}`);
