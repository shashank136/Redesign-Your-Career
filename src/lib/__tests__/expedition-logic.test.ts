import { describe, expect, it } from 'vitest';
import {
	addDays, addMonths, canPublish, canStartAnother, combinedCounts, currentWeek, effectiveStatus, endDate, isDay, mondayOf,
	sessionDays, slugify, totalWeeks, uniqueSlug, weekOf, weekStart, weekSummary, type SessionBlock,
} from '../expedition-logic';

const blk = (day: string, over: Partial<SessionBlock> = {}): SessionBlock => ({ day, startMin: 540, endMin: 600, done: true, deleted: false, ...over });

describe('dates', () => {
	it('isDay rejects impossible dates', () => {
		expect(isDay('2026-02-28')).toBe(true);
		expect(isDay('2026-02-31')).toBe(false);
		expect(isDay('2026-13-01')).toBe(false);
		expect(isDay('26-1-1')).toBe(false);
		expect(isDay(20260101)).toBe(false);
	});
	it('end date = start + N calendar months - 1 day', () => {
		expect(endDate('2026-02-09', 1)).toBe('2026-03-08');
		expect(endDate('2026-02-09', 3)).toBe('2026-05-08');
		expect(endDate('2026-01-01', 12)).toBe('2026-12-31');
		expect(endDate('2026-12-15', 2)).toBe('2027-02-14'); // across the year
		expect(endDate('2026-03-01', 1)).toBe('2026-03-31');
	});
	it('a start on the 31st clamps to the last day of the target month', () => {
		expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
		expect(addMonths('2028-01-31', 1)).toBe('2028-02-29'); // leap year
		expect(endDate('2026-01-31', 1)).toBe('2026-02-27');
		expect(addMonths('2026-08-31', 6)).toBe('2027-02-28');
	});
	it('addDays crosses month, year and leap day', () => {
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
		expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
	});
});

describe('weeks run Monday to Sunday; week 1 contains the start date', () => {
	it('mondayOf', () => {
		expect(mondayOf('2026-02-09')).toBe('2026-02-09'); // a Monday
		expect(mondayOf('2026-02-15')).toBe('2026-02-09'); // the Sunday of that week
		expect(mondayOf('2026-02-16')).toBe('2026-02-16');
		expect(mondayOf('2026-01-01')).toBe('2025-12-29'); // a Thursday
	});
	it('numbers weeks from the week of the start date', () => {
		const start = '2026-02-11'; // a Wednesday
		expect(weekOf(start, '2026-02-11')).toBe(1);
		expect(weekOf(start, '2026-02-15')).toBe(1); // still week 1 on the Sunday
		expect(weekOf(start, '2026-02-16')).toBe(2);
		expect(weekOf(start, '2026-03-01')).toBe(3); // the Sunday that ends week 3
		expect(weekOf(start, '2026-03-02')).toBe(4);
		expect(weekStart(start, 1)).toBe('2026-02-09');
		expect(weekStart(start, 3)).toBe('2026-02-23');
	});
	it('counts weeks across the whole expedition and keeps the current week in range', () => {
		const start = '2026-02-09';
		const end = endDate(start, 1); // 2026-03-08, a Sunday
		expect(totalWeeks(start, end)).toBe(4);
		expect(currentWeek(start, end, '2026-02-01')).toBe(1); // before it starts
		expect(currentWeek(start, end, '2026-02-18')).toBe(2);
		expect(currentWeek(start, end, '2026-09-01')).toBe(4); // long after the end
	});
});

describe('status and limits', () => {
	it('ends the day after the last day, computed from today', () => {
		expect(effectiveStatus('2026-03-08', '2026-03-08')).toBe('running');
		expect(effectiveStatus('2026-03-08', '2026-03-09')).toBe('ended');
	});
	it('at most three running', () => {
		expect(canStartAnother(0)).toBe(true);
		expect(canStartAnother(2)).toBe(true);
		expect(canStartAnother(3)).toBe(false);
	});
	it('publishing needs the expedition to have ended', () => {
		expect(canPublish('2026-03-08', '2026-03-08')).toBe(false);
		expect(canPublish('2026-03-08', '2026-03-09')).toBe(true);
	});
});

describe('slugs', () => {
	it('slugify', () => {
		expect(slugify('Chess')).toBe('chess');
		expect(slugify('  Swimming: 1 km!  ')).toBe('swimming-1-km');
		expect(slugify('Café au lait')).toBe('cafe-au-lait');
		expect(slugify('!!!')).toBe('expedition');
		expect(slugify('New')).toBe('expedition'); // /me/expeditions/new is the form
	});
	it('uniqueSlug', () => {
		expect(uniqueSlug('chess', new Set())).toBe('chess');
		expect(uniqueSlug('chess', new Set(['chess']))).toBe('chess-2');
		expect(uniqueSlug('chess', new Set(['chess', 'chess-2']))).toBe('chess-3');
	});
});

describe('sessions', () => {
	it('a session is a done, undeleted block; a day counts once however many sessions it has', () => {
		const blocks = [blk('2026-02-10'), blk('2026-02-10'), blk('2026-02-11', { done: false }), blk('2026-02-12', { deleted: true }), blk('2026-02-13')];
		expect(sessionDays(blocks)).toEqual(['2026-02-10', '2026-02-13']);
	});
	it('weekSummary: days done, sessions done/planned, minutes', () => {
		const blocks = [
			blk('2026-02-09'), blk('2026-02-11', { startMin: 600, endMin: 690 }), blk('2026-02-12', { done: false }), blk('2026-02-15'),
			blk('2026-02-16'), // next week
			blk('2026-02-10', { deleted: true }),
		];
		const w = weekSummary(blocks, '2026-02-09');
		expect(w.days).toEqual([true, false, true, false, false, false, true]);
		expect(w.sessionsDone).toBe(3);
		expect(w.sessionsPlanned).toBe(4);
		expect(w.minutes).toBe(60 + 90 + 60);
	});
	it('combinedCounts counts distinct expeditions per day, ignoring not-done and deleted', () => {
		const rows = [
			{ ...blk('2026-02-10'), expeditionId: 'a' }, { ...blk('2026-02-10'), expeditionId: 'a' }, { ...blk('2026-02-10'), expeditionId: 'b' },
			{ ...blk('2026-02-11'), expeditionId: 'a' }, { ...blk('2026-02-11', { done: false }), expeditionId: 'b' },
			{ ...blk('2026-02-12', { deleted: true }), expeditionId: 'a' },
		];
		expect(combinedCounts(rows)).toEqual([{ date: '2026-02-10', count: 2 }, { date: '2026-02-11', count: 1 }]);
	});
});
