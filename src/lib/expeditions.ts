// Expeditions on the database. Pure rules live in expedition-logic.ts; every query here is scoped by user_id, and the
// public functions return only fields that are safe to show (published, ended, saved and not hidden).
import {
	MAX_RUNNING,
	TRACKS,
	canPublish,
	canStartAnother,
	combinedCounts,
	currentWeek,
	effectiveStatus,
	endDate,
	isDay,
	mondayOf,
	sessionDays,
	slugify,
	totalWeeks,
	uniqueSlug,
	weekStart,
	type SessionBlock,
	type Track,
} from './expedition-logic';
import type { Db } from './planner-api';

export interface Routine {
	when: string;
	what: string;
	minutes: number;
}
export interface Metric {
	name: string;
	unit: string;
	start: number | null;
	target: number | null;
}
export interface Expedition {
	id: string;
	slug: string;
	title: string;
	track: Track;
	goal: string;
	why: string;
	startDate: string;
	months: number;
	endDate: string;
	routine: Routine[];
	metric: Metric | null;
	/** worked out from today, not stored */
	status: 'running' | 'ended';
	published: boolean;
	publishedAt: string | null;
	review: string | null;
}
export interface WeeklyLog {
	week: number;
	weekStart: string;
	did: string;
	slipped: string;
	worked: string;
	lesson: string;
	nextFocus: string[];
	metricValue: number | null;
	hidden: boolean;
	status: 'draft' | 'saved';
}

interface ExpRow {
	id: string; slug: string; title: string; track: Track; goal: string; why: string; start_date: string; months: number;
	end_date: string; routine_json: string; metric_name: string | null; metric_unit: string | null; metric_start: number | null;
	metric_target: number | null; published: number; published_at: string | null; review_md: string | null;
}
interface LogRow {
	week: number; week_start: string; did_md: string; slipped_md: string; worked_md: string; lesson: string;
	next_focus_json: string; metric_value: number | null; hidden: number; status: 'draft' | 'saved';
}

const COLS = 'id, slug, title, track, goal, why, start_date, months, end_date, routine_json, metric_name, metric_unit, metric_start, metric_target, published, published_at, review_md';
const LOG_COLS = 'week, week_start, did_md, slipped_md, worked_md, lesson, next_focus_json, metric_value, hidden, status';

const json = <T>(text: string, fallback: T): T => {
	try {
		return JSON.parse(text) as T;
	} catch {
		return fallback;
	}
};

const toExpedition = (r: ExpRow, today: string): Expedition => ({
	id: r.id, slug: r.slug, title: r.title, track: r.track, goal: r.goal, why: r.why, startDate: r.start_date,
	months: r.months, endDate: r.end_date, routine: json<Routine[]>(r.routine_json, []),
	metric: r.metric_name ? { name: r.metric_name, unit: r.metric_unit ?? '', start: r.metric_start, target: r.metric_target } : null,
	status: effectiveStatus(r.end_date, today), published: !!r.published, publishedAt: r.published_at, review: r.review_md,
});
const toLog = (r: LogRow): WeeklyLog => ({
	week: r.week, weekStart: r.week_start, did: r.did_md, slipped: r.slipped_md, worked: r.worked_md, lesson: r.lesson,
	nextFocus: json<string[]>(r.next_focus_json, []), metricValue: r.metric_value, hidden: !!r.hidden, status: r.status,
});

// ---------- input checks (the trust boundary) ----------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number, min = 0): v is string => typeof v === 'string' && v.trim().length >= min && v.length <= max;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e9;

export interface NewExpedition {
	title: string; track: Track; goal: string; why: string; startDate: string; months: number; routine: Routine[]; metric: Metric | null;
}

export function parseNewExpedition(b: unknown): NewExpedition | { error: string } {
	if (!isObj(b)) return { error: 'bad body' };
	if (!str(b.title, 80, 1)) return { error: 'Give it a title (up to 80 characters).' };
	if (!TRACKS.includes(b.track as Track)) return { error: 'Pick a track: body, brain or build.' };
	if (!str(b.goal ?? '', 500) || !str(b.why ?? '', 1000)) return { error: 'The goal or the reason is too long.' };
	if (!isDay(b.startDate)) return { error: 'Pick a start date.' };
	if (typeof b.months !== 'number' || !Number.isInteger(b.months) || b.months < 1 || b.months > 12) return { error: 'Length must be 1 to 12 months.' };
	const rows = b.routine ?? [];
	if (!Array.isArray(rows) || rows.length > 7) return { error: 'A routine has at most 7 rows.' };
	const routine: Routine[] = [];
	for (const r of rows) {
		if (!isObj(r) || !str(r.when ?? '', 40) || !str(r.what, 80, 1) || typeof r.minutes !== 'number' || !Number.isInteger(r.minutes) || r.minutes < 5 || r.minutes > 480)
			return { error: 'Each routine row needs what you do and 5 to 480 minutes.' };
		routine.push({ when: String(r.when ?? '').trim(), what: r.what.trim(), minutes: r.minutes });
	}
	let metric: Metric | null = null;
	if (b.metric !== undefined && b.metric !== null) {
		const m = b.metric;
		if (!isObj(m) || !str(m.name, 40, 1) || !str(m.unit ?? '', 12) || (m.start != null && !num(m.start)) || (m.target != null && !num(m.target)))
			return { error: 'The measure needs a name, and numbers for start and target.' };
		metric = { name: m.name.trim(), unit: String(m.unit ?? '').trim(), start: (m.start as number | null) ?? null, target: (m.target as number | null) ?? null };
	}
	return { title: b.title.trim(), track: b.track as Track, goal: String(b.goal ?? '').trim(), why: String(b.why ?? '').trim(), startDate: b.startDate, months: b.months, routine, metric };
}

export interface LogInput {
	did: string; slipped: string; worked: string; lesson: string; nextFocus: string[]; metricValue: number | null; hidden: boolean; status: 'draft' | 'saved';
}
export function parseLogInput(b: unknown): LogInput | { error: string } {
	if (!isObj(b)) return { error: 'bad body' };
	if (!str(b.did ?? '', 8000) || !str(b.slipped ?? '', 8000) || !str(b.worked ?? '', 8000)) return { error: 'One of the boxes is too long.' };
	if (!str(b.lesson ?? '', 300)) return { error: 'The lesson is too long (300 characters).' };
	const focus = b.nextFocus ?? [];
	if (!Array.isArray(focus) || focus.length > 3 || !focus.every((f) => str(f, 160))) return { error: 'Up to three focus lines, 160 characters each.' };
	if (b.metricValue != null && !num(b.metricValue)) return { error: 'The measure must be a number.' };
	if (b.status !== 'draft' && b.status !== 'saved') return { error: 'bad status' };
	return {
		did: String(b.did ?? ''), slipped: String(b.slipped ?? ''), worked: String(b.worked ?? ''), lesson: String(b.lesson ?? '').trim(),
		nextFocus: (focus as string[]).map((f) => f.trim()).filter(Boolean), metricValue: (b.metricValue as number | null) ?? null,
		hidden: b.hidden === true, status: b.status,
	};
}

// ---------- owner: expeditions ----------

export async function listExpeditions(db: Db, userId: string, today: string): Promise<Expedition[]> {
	const { results } = await db.prepare(`SELECT ${COLS} FROM expeditions WHERE user_id = ?1 ORDER BY start_date DESC, id`).bind(userId).all<ExpRow>();
	return results.map((r) => toExpedition(r, today));
}

export async function getExpedition(db: Db, userId: string, slug: string, today: string): Promise<Expedition | null> {
	const r = await db.prepare(`SELECT ${COLS} FROM expeditions WHERE user_id = ?1 AND slug = ?2`).bind(userId, slug).first<ExpRow>();
	return r ? toExpedition(r, today) : null;
}

export async function createExpedition(
	db: Db, userId: string, input: NewExpedition, today: string, now = new Date(),
): Promise<{ expedition: Expedition } | { error: 'max-running'; message: string }> {
	const running = await db.prepare('SELECT count(*) AS n FROM expeditions WHERE user_id = ?1 AND end_date >= ?2').bind(userId, today).first<{ n: number }>();
	if (!canStartAnother(running?.n ?? 0))
		return { error: 'max-running', message: `You have ${MAX_RUNNING} expeditions running. Finish one before starting another.` };
	const { results } = await db.prepare('SELECT slug FROM expeditions WHERE user_id = ?1').bind(userId).all<{ slug: string }>();
	const slug = uniqueSlug(slugify(input.title), new Set(results.map((r) => r.slug)));
	const end = endDate(input.startDate, input.months);
	const id = crypto.randomUUID();
	await db
		.prepare(`INSERT INTO expeditions (id, user_id, slug, title, track, goal, why, start_date, months, end_date, routine_json, metric_name, metric_unit, metric_start, metric_target, status, updated_at)
			VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, 'running', ?16)`)
		.bind(id, userId, slug, input.title, input.track, input.goal, input.why, input.startDate, input.months, end, JSON.stringify(input.routine),
			input.metric?.name ?? null, input.metric?.unit ?? null, input.metric?.start ?? null, input.metric?.target ?? null, now.toISOString())
		.run();
	const expedition = await getExpedition(db, userId, slug, today);
	if (!expedition) throw new Error('expedition missing after insert');
	return { expedition };
}

/** Publish (only once the expedition has ended) or unpublish (any time). */
export async function setPublished(
	db: Db, userId: string, slug: string, publish: boolean, today: string, now = new Date(),
): Promise<'ok' | 'not-found' | 'not-ended'> {
	const exp = await getExpedition(db, userId, slug, today);
	if (!exp) return 'not-found';
	if (publish && !canPublish(exp.endDate, today)) return 'not-ended';
	await db
		.prepare('UPDATE expeditions SET published = ?3, published_at = ?4, status = ?5, updated_at = ?6 WHERE user_id = ?1 AND slug = ?2')
		.bind(userId, slug, +publish, publish ? now.toISOString() : null, exp.status, now.toISOString())
		.run();
	return 'ok';
}

export async function setReview(db: Db, userId: string, slug: string, markdown: string, today: string, now = new Date()): Promise<'ok' | 'not-found' | 'not-ended' | 'too-long'> {
	if (markdown.length > 20_000) return 'too-long';
	const exp = await getExpedition(db, userId, slug, today);
	if (!exp) return 'not-found';
	if (exp.status !== 'ended') return 'not-ended';
	await db.prepare('UPDATE expeditions SET review_md = ?3, updated_at = ?4 WHERE user_id = ?1 AND slug = ?2').bind(userId, slug, markdown, now.toISOString()).run();
	return 'ok';
}

/**
 * Delete an expedition and its weekly logs for good. Time blocks stay: they just stop being sessions of it (the tag is
 * cleared, and the block is stamped newer so other devices drop the tag too). Returns false if it is not the user's.
 */
export async function deleteExpedition(db: Db, userId: string, slug: string, now = new Date()): Promise<boolean> {
	const row = await db.prepare('SELECT id FROM expeditions WHERE user_id = ?1 AND slug = ?2').bind(userId, slug).first<{ id: string }>();
	if (!row) return false;
	await db.batch([
		db.prepare('DELETE FROM weekly_logs WHERE expedition_id = ?1').bind(row.id),
		db.prepare('UPDATE blocks SET expedition_id = NULL, updated_at = ?3 WHERE user_id = ?1 AND expedition_id = ?2').bind(userId, row.id, now.toISOString()),
		db.prepare('DELETE FROM expeditions WHERE id = ?1 AND user_id = ?2').bind(row.id, userId),
	]);
	return true;
}

// ---------- owner: sessions and logs ----------

interface BlockRow { expedition_id: string; day: string; start_min: number; end_min: number; done: number; deleted: number }
const toSession = (r: BlockRow): SessionBlock => ({ day: r.day, startMin: r.start_min, endMin: r.end_min, done: !!r.done, deleted: !!r.deleted });

/** Every tagged block of the user, grouped by expedition id. */
export async function sessionBlocks(db: Db, userId: string): Promise<Map<string, SessionBlock[]>> {
	const { results } = await db
		.prepare('SELECT expedition_id, day, start_min, end_min, done, deleted FROM blocks WHERE user_id = ?1 AND expedition_id IS NOT NULL')
		.bind(userId)
		.all<BlockRow>();
	const out = new Map<string, SessionBlock[]>();
	for (const r of results) out.set(r.expedition_id, [...(out.get(r.expedition_id) ?? []), toSession(r)]);
	return out;
}

export async function listLogs(db: Db, expeditionId: string): Promise<WeeklyLog[]> {
	const { results } = await db.prepare(`SELECT ${LOG_COLS} FROM weekly_logs WHERE expedition_id = ?1 ORDER BY week`).bind(expeditionId).all<LogRow>();
	return results.map(toLog);
}

export async function getLog(db: Db, expeditionId: string, week: number): Promise<WeeklyLog | null> {
	const r = await db.prepare(`SELECT ${LOG_COLS} FROM weekly_logs WHERE expedition_id = ?1 AND week = ?2`).bind(expeditionId, week).first<LogRow>();
	return r ? toLog(r) : null;
}

/** Save one week. A saved week stays saved when a later autosave sends a draft. */
export async function saveLog(db: Db, exp: Expedition, week: number, input: LogInput, now = new Date()): Promise<'ok' | 'bad-week'> {
	if (!Number.isInteger(week) || week < 1 || week > totalWeeks(exp.startDate, exp.endDate)) return 'bad-week';
	await db
		.prepare(`INSERT INTO weekly_logs (id, expedition_id, week, week_start, did_md, slipped_md, worked_md, lesson, next_focus_json, metric_value, hidden, status, updated_at)
			VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
			ON CONFLICT(expedition_id, week) DO UPDATE SET did_md = excluded.did_md, slipped_md = excluded.slipped_md, worked_md = excluded.worked_md,
				lesson = excluded.lesson, next_focus_json = excluded.next_focus_json, metric_value = excluded.metric_value, hidden = excluded.hidden,
				status = CASE WHEN weekly_logs.status = 'saved' OR excluded.status = 'saved' THEN 'saved' ELSE 'draft' END, updated_at = excluded.updated_at`)
		.bind(crypto.randomUUID(), exp.id, week, weekStart(exp.startDate, week), input.did, input.slipped, input.worked, input.lesson,
			JSON.stringify(input.nextFocus), input.metricValue, +input.hidden, input.status, now.toISOString())
		.run();
	return 'ok';
}

export async function setWeekHidden(db: Db, exp: Expedition, week: number, hidden: boolean, now = new Date()): Promise<boolean> {
	const r = await db.prepare('UPDATE weekly_logs SET hidden = ?3, updated_at = ?4 WHERE expedition_id = ?1 AND week = ?2').bind(exp.id, week, +hidden, now.toISOString()).run();
	return (r.meta?.changes ?? 0) > 0;
}

export const thisWeek = (exp: Expedition, today: string) => currentWeek(exp.startDate, exp.endDate, today);

// ---------- activity and the public side ----------

/** Per day, how many different expeditions had a done session. Any expedition counts: running, ended, private or public. */
export async function activity(db: Db, from: string, to: string): Promise<Array<{ date: string; count: number }>> {
	const { results } = await db
		.prepare(`SELECT b.expedition_id AS expedition_id, b.day AS day, b.start_min, b.end_min, b.done, b.deleted
			FROM blocks b JOIN expeditions e ON e.id = b.expedition_id AND e.user_id = b.user_id
			WHERE b.expedition_id IS NOT NULL AND b.done = 1 AND b.deleted = 0 AND b.day >= ?1 AND b.day <= ?2`)
		.bind(from, to)
		.all<BlockRow>();
	return combinedCounts(results.map((r) => ({ ...toSession(r), expeditionId: r.expedition_id })));
}

/** How many expeditions are running: a bare number, never names. */
export async function runningCount(db: Db, today: string): Promise<number> {
	return (await db.prepare('SELECT count(*) AS n FROM expeditions WHERE end_date >= ?1').bind(today).first<{ n: number }>())?.n ?? 0;
}

export interface PublicCard {
	slug: string; title: string; track: Track; months: number; startDate: string; endDate: string; days: string[]; finalLesson: string;
}
export interface PublicStory extends PublicCard {
	goal: string;
	routine: Routine[];
	metric: Metric | null;
	review: string | null;
	publishedAt: string | null;
	weeks: Array<Pick<WeeklyLog, 'week' | 'weekStart' | 'did' | 'slipped' | 'worked' | 'lesson' | 'nextFocus' | 'metricValue'>>;
}

/** Published and finished, with each expedition's done days. Nothing else about the account. */
async function publishedRows(db: Db, today: string, slug?: string): Promise<Array<ExpRow & { user_id: string }>> {
	const sql = `SELECT ${COLS}, user_id FROM expeditions WHERE published = 1 AND end_date < ?1${slug ? ' AND slug = ?2' : ''} ORDER BY end_date DESC, id`;
	const stmt = slug ? db.prepare(sql).bind(today, slug) : db.prepare(sql).bind(today);
	return (await stmt.all<ExpRow & { user_id: string }>()).results;
}

async function visibleWeeks(db: Db, expeditionId: string): Promise<PublicStory['weeks']> {
	const { results } = await db
		.prepare(`SELECT ${LOG_COLS} FROM weekly_logs WHERE expedition_id = ?1 AND status = 'saved' AND hidden = 0 ORDER BY week`)
		.bind(expeditionId)
		.all<LogRow>();
	return results.map(toLog).map(({ week, weekStart: ws, did, slipped, worked, lesson, nextFocus, metricValue }) => ({ week, weekStart: ws, did, slipped, worked, lesson, nextFocus, metricValue }));
}

async function doneDays(db: Db, userId: string, expeditionId: string): Promise<string[]> {
	const { results } = await db
		.prepare('SELECT expedition_id, day, start_min, end_min, done, deleted FROM blocks WHERE user_id = ?1 AND expedition_id = ?2')
		.bind(userId, expeditionId)
		.all<BlockRow>();
	return sessionDays(results.map(toSession));
}

async function card(db: Db, r: ExpRow & { user_id: string }): Promise<PublicCard & { id: string }> {
	const weeks = await visibleWeeks(db, r.id);
	return {
		id: r.id, slug: r.slug, title: r.title, track: r.track, months: r.months, startDate: r.start_date, endDate: r.end_date,
		days: await doneDays(db, r.user_id, r.id), finalLesson: [...weeks].reverse().find((w) => w.lesson)?.lesson ?? '',
	};
}

export async function publicCards(db: Db, today: string): Promise<PublicCard[]> {
	const out: PublicCard[] = [];
	for (const r of await publishedRows(db, today)) {
		const { id: _id, ...rest } = await card(db, r);
		out.push(rest);
	}
	return out;
}

export async function publicStory(db: Db, slug: string, today: string): Promise<PublicStory | null> {
	const [row] = await publishedRows(db, today, slug);
	if (!row) return null;
	const { id, ...rest } = await card(db, row);
	return {
		...rest, goal: row.goal, routine: json<Routine[]>(row.routine_json, []),
		metric: row.metric_name ? { name: row.metric_name, unit: row.metric_unit ?? '', start: row.metric_start, target: row.metric_target } : null,
		review: row.review_md, publishedAt: row.published_at, weeks: await visibleWeeks(db, id),
	};
}

export { mondayOf };

/** For the RSS feed: published, finished expeditions with the public goal line. Nothing private. */
export async function publishedFeedItems(db: Db, today: string): Promise<Array<{ slug: string; title: string; goal: string; publishedAt: string }>> {
	const { results } = await db
		.prepare('SELECT slug, title, goal, published_at FROM expeditions WHERE published = 1 AND end_date < ?1 AND published_at IS NOT NULL ORDER BY published_at DESC')
		.bind(today)
		.all<{ slug: string; title: string; goal: string; published_at: string }>();
	return results.map((r) => ({ slug: r.slug, title: r.title, goal: r.goal, publishedAt: r.published_at }));
}
