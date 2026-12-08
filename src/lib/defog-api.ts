// Server side of Defog's owner sync (/api/me/defog/*). Pure functions over a D1-shaped database, so they can be tested
// against real SQLite. Every query is scoped by user_id, and page text is never logged.
import { MAX_TEXT, isBlank, isDay, isIso } from '../scripts/defog/pages';
import type { Db } from './planner-api';

/** A page as it travels between browser and server. `deleted` marks a removal (its text is empty). */
export interface WirePage {
	day: string;
	text: string;
	updatedAt: string;
	deleted?: true;
}

const DAY_MS = 86_400_000;
/** A day the browser may name: a real date, and not after tomorrow in UTC (the writer's time zone may be ahead). */
export const validDay = (day: unknown, now = Date.now()): day is string =>
	isDay(day) && day <= new Date(now + DAY_MS).toISOString().slice(0, 10);

/** A device clock far ahead would win every later edit; such a time is replaced by the server's. */
const sane = (iso: string, now: number) => (Date.parse(iso) > now + DAY_MS ? new Date(now).toISOString() : iso);

/** Validate a PUT body. Returns the cleaned page, or an error message. */
export function parsePut(day: string, body: unknown, now = Date.now()): WirePage | { error: string } {
	if (!validDay(day, now)) return { error: 'bad day' };
	const b = body as { text?: unknown; updatedAt?: unknown } | null;
	if (typeof b !== 'object' || b === null) return { error: 'bad body' };
	if (typeof b.text !== 'string' || isBlank(b.text)) return { error: 'text required (delete an empty page instead)' };
	if (b.text.length > MAX_TEXT) return { error: 'text too long' };
	if (!isIso(b.updatedAt)) return { error: 'bad updatedAt' };
	return { day, text: b.text, updatedAt: sane(b.updatedAt, now) };
}

/** Validate a DELETE (day from the path, updatedAt from the query). */
export function parseDelete(day: string, updatedAt: string | null, now = Date.now()): WirePage | { error: string } {
	if (!validDay(day, now)) return { error: 'bad day' };
	if (!isIso(updatedAt)) return { error: 'bad updatedAt' };
	return { day, text: '', updatedAt: sane(updatedAt, now), deleted: true };
}

interface Row {
	day: string;
	text: string;
	updated_at: string;
	deleted: number;
}

/** All of the user's pages, deletion markers included (other devices need them), oldest day first. */
export async function listPages(db: Db, userId: string): Promise<WirePage[]> {
	const { results } = await db.prepare('SELECT day, text, updated_at, deleted FROM defog_pages WHERE user_id = ?1 ORDER BY day').bind(userId).all<Row>();
	return results.map((r) => ({ day: r.day, text: r.deleted ? '' : r.text, updatedAt: r.updated_at, ...(r.deleted ? { deleted: true as const } : {}) }));
}

/** Store a page or a deletion, unless the server already holds a newer version of that day. */
export async function savePage(db: Db, userId: string, page: WirePage): Promise<void> {
	await db
		.prepare(
			`INSERT INTO defog_pages (user_id, day, text, updated_at, deleted) VALUES (?1, ?2, ?3, ?4, ?5)
			 ON CONFLICT (user_id, day) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at, deleted = excluded.deleted
			 WHERE excluded.updated_at > defog_pages.updated_at`,
		)
		.bind(userId, page.day, page.deleted ? '' : page.text, page.updatedAt, page.deleted ? 1 : 0)
		.run();
}
