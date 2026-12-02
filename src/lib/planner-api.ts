// Server side of the signed-in planner (/api/me/planner/*). Pure functions over a D1-shaped database so they can be
// tested against real SQLite. Every query is scoped by user_id.
import { MAX_TEXT } from '../scripts/planner/parse';
import { DAY_END, DAY_START, SLOT } from '../scripts/planner/time';
import type { Block, Quadrant, Task } from '../scripts/planner/types';
import { QUADRANTS } from '../scripts/planner/types';

export interface Stmt {
	bind(...values: unknown[]): Stmt;
	run(): Promise<{ meta?: { changes?: number } }>;
	first<T>(): Promise<T | null>;
	all<T>(): Promise<{ results: T[] }>;
}
export interface Db {
	prepare(sql: string): Stmt;
	batch(statements: Stmt[]): Promise<unknown[]>;
}

/** A task or block as it travels between browser and server. `deleted` marks a removal. */
export type WireTask = Task & { deleted?: boolean };
export type WireBlock = Block & { deleted?: boolean };
export interface DayData {
	tasks: WireTask[];
	blocks: WireBlock[];
}

export const MAX_ITEMS = 500;
export const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

// ---------- validation (the trust boundary) ----------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number =>
	typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;
const DAY_MS = 86_400_000;

function parseTask(t: unknown, now: number): WireTask | null {
	if (!isObj(t)) return null;
	if (!isId(t.id) || !QUADRANTS.includes(t.q as Quadrant)) return null;
	if (typeof t.text !== 'string' || t.text.length === 0 || t.text.length > MAX_TEXT) return null;
	if (!isInt(t.estMin, 0, 1440) || typeof t.star !== 'boolean' || typeof t.done !== 'boolean') return null;
	if (!isInt(t.createdAt, 1) || !isInt(t.updatedAt, 1, now + DAY_MS)) return null;
	if (t.starAt !== undefined && !isInt(t.starAt, 1)) return null;
	if (t.deleted !== undefined && typeof t.deleted !== 'boolean') return null;
	return {
		id: t.id, q: t.q as Quadrant, text: t.text, estMin: t.estMin, star: t.star, done: t.done,
		createdAt: t.createdAt, updatedAt: t.updatedAt,
		...(t.starAt !== undefined ? { starAt: t.starAt } : {}),
		...(t.deleted ? { deleted: true } : {}),
	};
}

function parseBlock(b: unknown, now: number): WireBlock | null {
	if (!isObj(b)) return null;
	if (!isId(b.id) || (b.taskId !== undefined && !isId(b.taskId))) return null;
	if (typeof b.text !== 'string' || b.text.length > MAX_TEXT) return null;
	if (!isInt(b.startMin, DAY_START, DAY_END - SLOT) || (b.startMin - DAY_START) % SLOT !== 0) return null;
	if (!isInt(b.durMin, SLOT) || b.durMin % SLOT !== 0 || b.startMin + b.durMin > DAY_END) return null;
	if (!isInt(b.updatedAt, 1, now + DAY_MS)) return null;
	if (b.done !== undefined && typeof b.done !== 'boolean') return null;
	if (b.deleted !== undefined && typeof b.deleted !== 'boolean') return null;
	if (b.expeditionId !== undefined && !isId(b.expeditionId)) return null;
	return {
		id: b.id, text: b.text, startMin: b.startMin, durMin: b.durMin, updatedAt: b.updatedAt,
		...(b.taskId !== undefined ? { taskId: b.taskId } : {}),
		...(b.expeditionId !== undefined ? { expeditionId: b.expeditionId } : {}),
		...(b.done ? { done: true } : {}),
		...(b.deleted ? { deleted: true } : {}),
	};
}

/** Validate a sync request body. Returns the cleaned data, or an error message. */
export function parseSyncBody(body: unknown, now = Date.now()): { day: string; data: DayData } | { error: string } {
	if (!isObj(body) || !isDay(body.day)) return { error: 'bad day' };
	const { tasks, blocks } = body;
	if (!Array.isArray(tasks) || !Array.isArray(blocks)) return { error: 'bad body' };
	if (tasks.length > MAX_ITEMS || blocks.length > MAX_ITEMS) return { error: 'too many items' };
	const t = tasks.map((x) => parseTask(x, now));
	const b = blocks.map((x) => parseBlock(x, now));
	if (t.includes(null) || b.includes(null)) return { error: 'bad item' };
	return { day: body.day, data: { tasks: t as WireTask[], blocks: b as WireBlock[] } };
}

// ---------- database ----------

interface TaskRow {
	id: string; quadrant: Quadrant; text: string; est_min: number; starred: number; star_at: number | null;
	done: number; sort: number; deleted: number; updated_at: string;
}
interface BlockRow {
	id: string; start_min: number; end_min: number; label: string; task_id: string | null; expedition_id: string | null;
	done: number; deleted: number; updated_at: string;
}

const iso = (ms: number) => new Date(ms).toISOString();

const taskFrom = (r: TaskRow): WireTask => ({
	id: r.id, q: r.quadrant, text: r.text, estMin: r.est_min, star: !!r.starred, done: !!r.done,
	createdAt: r.sort, updatedAt: Date.parse(r.updated_at),
	...(r.star_at !== null ? { starAt: r.star_at } : {}),
	...(r.deleted ? { deleted: true } : {}),
});
const blockFrom = (r: BlockRow): WireBlock => ({
	id: r.id, text: r.label, startMin: r.start_min, durMin: r.end_min - r.start_min, updatedAt: Date.parse(r.updated_at),
	...(r.task_id !== null ? { taskId: r.task_id } : {}),
	...(r.expedition_id !== null ? { expeditionId: r.expedition_id } : {}),
	...(r.done ? { done: true } : {}),
	...(r.deleted ? { deleted: true } : {}),
});

/** Everything stored for one day, deletion markers included (other devices need them). */
export async function readDay(db: Db, userId: string, day: string): Promise<DayData> {
	const [tasks, blocks] = await Promise.all([
		db.prepare('SELECT id, quadrant, text, est_min, starred, star_at, done, sort, deleted, updated_at FROM tasks WHERE user_id = ?1 AND day = ?2 ORDER BY sort, id').bind(userId, day).all<TaskRow>(),
		db.prepare('SELECT id, start_min, end_min, label, task_id, expedition_id, done, deleted, updated_at FROM blocks WHERE user_id = ?1 AND day = ?2 ORDER BY start_min, id').bind(userId, day).all<BlockRow>(),
	]);
	return { tasks: tasks.results.map(taskFrom), blocks: blocks.results.map(blockFrom) };
}

/**
 * Save changed items for one day. Per item the newest updated_at wins, and a row that belongs to another user is never
 * touched (the conflict clause checks user_id).
 */
export async function applySync(db: Db, userId: string, day: string, data: DayData): Promise<void> {
	const taskSql = `INSERT INTO tasks (id, user_id, day, quadrant, text, est_min, starred, star_at, done, sort, deleted, updated_at)
		VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
		ON CONFLICT(id) DO UPDATE SET quadrant = excluded.quadrant, text = excluded.text, est_min = excluded.est_min,
			starred = excluded.starred, star_at = excluded.star_at, done = excluded.done, sort = excluded.sort,
			deleted = excluded.deleted, updated_at = excluded.updated_at
		WHERE tasks.user_id = excluded.user_id AND tasks.day = excluded.day AND excluded.updated_at > tasks.updated_at`;
	const blockSql = `INSERT INTO blocks (id, user_id, day, start_min, end_min, label, task_id, expedition_id, done, deleted, updated_at)
		VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
		ON CONFLICT(id) DO UPDATE SET start_min = excluded.start_min, end_min = excluded.end_min, label = excluded.label,
			task_id = excluded.task_id, expedition_id = excluded.expedition_id, done = excluded.done, deleted = excluded.deleted, updated_at = excluded.updated_at
		WHERE blocks.user_id = excluded.user_id AND blocks.day = excluded.day AND excluded.updated_at > blocks.updated_at`;
	const statements = [
		...data.tasks.map((t) =>
			db.prepare(taskSql).bind(t.id, userId, day, t.q, t.text, t.estMin, +t.star, t.starAt ?? null, +t.done, t.createdAt, +!!t.deleted, iso(t.updatedAt)),
		),
		...data.blocks.map((b) =>
			db.prepare(blockSql).bind(b.id, userId, day, b.startMin, b.startMin + b.durMin, b.text, b.taskId ?? null, b.expeditionId ?? null, +!!b.done, +!!b.deleted, iso(b.updatedAt)),
		),
	];
	if (statements.length) await db.batch(statements);
}

/** True once the user has any task at all (used to offer the one-time import only on a fresh account). */
export async function hasAnyTask(db: Db, userId: string): Promise<boolean> {
	return !!(await db.prepare('SELECT 1 AS x FROM tasks WHERE user_id = ?1 LIMIT 1').bind(userId).first<{ x: number }>());
}

/** The unfinished tasks of the most recent earlier day that has tasks, for "carry over". */
export async function previousUnfinished(db: Db, userId: string, before: string): Promise<{ day: string; tasks: WireTask[] } | null> {
	const last = await db
		.prepare('SELECT day FROM tasks WHERE user_id = ?1 AND day < ?2 AND deleted = 0 ORDER BY day DESC LIMIT 1')
		.bind(userId, before)
		.first<{ day: string }>();
	if (!last) return null;
	const { tasks } = await readDay(db, userId, last.day);
	return { day: last.day, tasks: tasks.filter((t) => !t.deleted && !t.done) };
}

/** The synced copy saved by the first planner sync (table planner_docs), for a one-time import. */
export async function legacyDoc(db: Db, email: string): Promise<unknown | null> {
	const row = await db.prepare('SELECT doc FROM planner_docs WHERE owner = ?1').bind(email).first<{ doc: string }>();
	if (!row) return null;
	try {
		return JSON.parse(row.doc);
	} catch {
		return null;
	}
}
