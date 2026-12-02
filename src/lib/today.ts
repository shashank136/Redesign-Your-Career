import { daysBetween, isDay } from './expedition-logic';

/**
 * The owner's local calendar date. The browser keeps it in the `mt_today` cookie (see MeToday.astro); the server trusts
 * it only when it is within a day of UTC today, and otherwise falls back to UTC.
 */
export function todayFor(request: Request, now: Date = new Date()): string {
	const utcToday = now.toISOString().slice(0, 10);
	const cookie = /(?:^|;\s*)mt_today=(\d{4}-\d{2}-\d{2})/.exec(request.headers.get('cookie') ?? '')?.[1];
	return cookie && isDay(cookie) && Math.abs(daysBetween(utcToday, cookie)) <= 1 ? cookie : utcToday;
}
