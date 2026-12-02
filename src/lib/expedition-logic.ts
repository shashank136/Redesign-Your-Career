// The rules of Expeditions as pure functions (no database, no clock): dates, weeks, status, limits, sessions.
// Dates are calendar days 'YYYY-MM-DD'; arithmetic runs in UTC so daylight saving never shifts a day.

export const MAX_RUNNING = 3;
export const TRACKS = ['body', 'brain', 'build'] as const;
export type Track = (typeof TRACKS)[number];

export const isDay = (s: unknown): s is string => {
	if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
	const d = utc(s);
	return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; // rejects 2026-02-31
};

const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export const addDays = (day: string, n: number): string => iso(new Date(utc(day).getTime() + n * 86_400_000));
export const daysBetween = (a: string, b: string): number => Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000);

/** Same day of the month `months` later; a day that month does not have (31st) becomes its last day. */
export function addMonths(day: string, months: number): string {
	const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
	const target = new Date(Date.UTC(y, m - 1 + months, 1));
	const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
	target.setUTCDate(Math.min(d, last));
	return iso(target);
}

/** The last day of an expedition: start + months calendar months - 1 day. */
export const endDate = (start: string, months: number): string => addDays(addMonths(start, months), -1);

/** Monday of the week containing `day`. */
export const mondayOf = (day: string): string => addDays(day, -((utc(day).getUTCDay() + 6) % 7));

/** Week numbers run Monday to Sunday; week 1 is the week containing the start date. */
export const weekOf = (start: string, day: string): number => Math.floor(daysBetween(mondayOf(start), day) / 7) + 1;
export const weekStart = (start: string, n: number): string => addDays(mondayOf(start), 7 * (n - 1));
export const totalWeeks = (start: string, end: string): number => weekOf(start, end);

/** The week to write the log for: today's week, kept within 1..total. */
export const currentWeek = (start: string, end: string, today: string): number =>
	Math.min(totalWeeks(start, end), Math.max(1, weekOf(start, today)));

/** An expedition is over the day after its last day. Computed on read; nothing has to run at midnight. */
export const effectiveStatus = (end: string, today: string): 'running' | 'ended' => (today > end ? 'ended' : 'running');

export const canStartAnother = (running: number): boolean => running < MAX_RUNNING;
export const canPublish = (end: string, today: string): boolean => effectiveStatus(end, today) === 'ended';

const RESERVED = new Set(['new']);
export function slugify(title: string): string {
	const s = title
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 40)
		.replace(/-+$/g, '');
	return !s || RESERVED.has(s) ? 'expedition' : s;
}
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
	if (!taken.has(base)) return base;
	for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}

// ---------- sessions ----------

/** The part of a time block that sessions are counted from. */
export interface SessionBlock {
	day: string;
	startMin: number;
	endMin: number;
	done: boolean;
	deleted: boolean;
}

/** A session is a done block tagged with the expedition; a day counts when it has at least one. */
export const sessionDays = (blocks: readonly SessionBlock[]): string[] =>
	[...new Set(blocks.filter((b) => b.done && !b.deleted).map((b) => b.day))].sort();

export interface WeekSummary {
	/** Monday..Sunday: did a session that day */
	days: boolean[];
	sessionsDone: number;
	sessionsPlanned: number;
	minutes: number;
}
export function weekSummary(blocks: readonly SessionBlock[], monday: string): WeekSummary {
	const week = blocks.filter((b) => !b.deleted && b.day >= monday && b.day <= addDays(monday, 6));
	const done = week.filter((b) => b.done);
	return {
		days: Array.from({ length: 7 }, (_, i) => done.some((b) => b.day === addDays(monday, i))),
		sessionsDone: done.length,
		sessionsPlanned: week.length,
		minutes: done.reduce((a, b) => a + (b.endMin - b.startMin), 0),
	};
}

/** Combined activity: per day, how many different expeditions had a done session. Days with none are left out. */
export function combinedCounts(blocks: ReadonlyArray<SessionBlock & { expeditionId: string }>): Array<{ date: string; count: number }> {
	const byDay = new Map<string, Set<string>>();
	for (const b of blocks) {
		if (!b.done || b.deleted) continue;
		const set = byDay.get(b.day) ?? new Set<string>();
		set.add(b.expeditionId);
		byDay.set(b.day, set);
	}
	return [...byDay].map(([date, s]) => ({ date, count: s.size })).sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** "31 sessions · 6 weeks logged": only things done are counted. */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
