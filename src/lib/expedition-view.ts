// Page data for the owner's Expeditions pages: everything one page needs, from a few queries.
import {
	addDays, addMonths, currentWeek, mondayOf, plural, sessionDays, totalWeeks, weekOf, weekStart, weekSummary,
	type WeekSummary,
} from './expedition-logic';
import {
	getExpedition, getLog, listExpeditions, listLogs, sessionBlocks, thisWeek, type Expedition, type WeeklyLog,
} from './expeditions';
import type { Db } from './planner-api';

/** "Month 2 of 3": months started so far, kept within 1..months. */
export function monthOf(exp: Pick<Expedition, 'startDate' | 'months'>, today: string): number {
	let n = 1;
	while (n < exp.months && addMonths(exp.startDate, n) <= today) n++;
	return n;
}

export interface ExpeditionCard {
	exp: Expedition;
	days: string[];
	sessions: number;
	logs: WeeklyLog[];
	savedLogs: number;
	week: number;
	weeks: number;
	month: number;
	/** the latest lesson written, for the quote on the card */
	lesson: string;
	metricNow: number | null;
	/** "31 sessions · 6 weeks logged": only positives */
	stats: string;
}

export async function loadCards(db: Db, userId: string, today: string): Promise<ExpeditionCard[]> {
	const [exps, blocks] = await Promise.all([listExpeditions(db, userId, today), sessionBlocks(db, userId)]);
	return Promise.all(
		exps.map(async (exp) => {
			const b = blocks.get(exp.id) ?? [];
			const logs = await listLogs(db, exp.id);
			const saved = logs.filter((l) => l.status === 'saved');
			const sessions = b.filter((x) => x.done && !x.deleted).length;
			const weeks = totalWeeks(exp.startDate, exp.endDate);
			const metricNow = [...saved].reverse().find((l) => l.metricValue !== null)?.metricValue ?? null;
			return {
				exp, days: sessionDays(b), sessions, logs, savedLogs: saved.length, week: currentWeek(exp.startDate, exp.endDate, today), weeks,
				month: monthOf(exp, today), lesson: [...saved].reverse().find((l) => l.lesson)?.lesson ?? '', metricNow,
				stats: [plural(sessions, 'session'), plural(saved.length, 'week') + ' logged'].join(' · '),
			};
		}),
	);
}

export interface WeekPage {
	exp: Expedition;
	week: number;
	weeks: number;
	monday: string;
	sunday: string;
	summary: WeekSummary;
	log: WeeklyLog | null;
	/** the focus written for this week at the end of the one before */
	lastFocus: string[];
}

export async function loadWeek(db: Db, userId: string, slug: string, n: number, today: string): Promise<WeekPage | null> {
	const exp = await getExpedition(db, userId, slug, today);
	if (!exp) return null;
	const weeks = totalWeeks(exp.startDate, exp.endDate);
	if (!Number.isInteger(n) || n < 1 || n > weeks) return null;
	const monday = weekStart(exp.startDate, n);
	const blocks = (await sessionBlocks(db, userId)).get(exp.id) ?? [];
	return {
		exp, week: n, weeks, monday, sunday: addDays(monday, 6), summary: weekSummary(blocks, monday),
		log: await getLog(db, exp.id, n), lastFocus: n > 1 ? ((await getLog(db, exp.id, n - 1))?.nextFocus ?? []) : [],
	};
}

export { mondayOf, weekOf, thisWeek };
