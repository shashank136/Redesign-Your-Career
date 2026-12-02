import { describe, expect, it } from 'vitest';
import { metricSvg } from '../chart';
import { activeDays, columnOf, expeditionColumns, quarterStarts, yearColumns } from '../grid';
import { todayFor } from '../today';

describe('todayFor', () => {
	const req = (cookie?: string) => new Request('https://x/', { headers: cookie ? { cookie } : {} });
	const now = new Date('2026-12-02T03:00:00Z'); // 7 pm on Dec 1 in California
	it('uses the browser cookie when it is within a day of UTC', () => {
		expect(todayFor(req('mt_today=2026-12-01; other=1'), now)).toBe('2026-12-01');
		expect(todayFor(req('a=1; mt_today=2026-12-03'), now)).toBe('2026-12-03');
	});
	it('ignores a stale, malformed or missing cookie', () => {
		expect(todayFor(req('mt_today=2026-11-20'), now)).toBe('2026-12-02');
		expect(todayFor(req('mt_today=nope'), now)).toBe('2026-12-02');
		expect(todayFor(req('mt_today=2026-02-31'), now)).toBe('2026-12-02');
		expect(todayFor(req(), now)).toBe('2026-12-02');
	});
});

describe('grids', () => {
	it('a year is weeks as columns and Monday to Sunday as rows, with blanks outside the year', () => {
		const cols = yearColumns(2026, new Map([['2026-02-12', 2]]), '2026-06-01');
		expect(cols.every((c) => c.length === 7)).toBe(true);
		expect(cols[0]?.slice(0, 3)).toEqual([null, null, null]); // Jan 1 2026 is a Thursday
		expect(cols[0]?.[3]?.date).toBe('2026-01-01');
		const cell = cols.flat().find((c) => c?.date === '2026-02-12');
		expect(cell).toMatchObject({ count: 2, future: false, label: 'Feb 12: 2 hobbies' });
		expect(cols.flat().find((c) => c?.date === '2026-12-31')?.future).toBe(true);
		expect(cols.flat().filter(Boolean)).toHaveLength(365);
	});
	it('labels say what a square means without colour', () => {
		const flat = yearColumns(2026, new Map([['2026-03-01', 1]]), '2026-12-31').flat();
		expect(flat.find((c) => c?.date === '2026-03-01')?.label).toBe('Mar 1: 1 hobby');
		expect(flat.find((c) => c?.date === '2026-03-02')?.label).toBe('Mar 2: no hobbies');
	});
	it('an expedition grid covers exactly its days', () => {
		const cols = expeditionColumns('2026-02-11', '2026-03-10', new Set(['2026-02-12']), '2026-02-20');
		expect(cols.flat().filter(Boolean)).toHaveLength(28);
		expect(cols[0]?.[0]).toBeNull(); // Monday before the start
		expect(cols.flat().find((c) => c?.date === '2026-02-12')).toMatchObject({ count: 1, label: 'Feb 12: done' });
		expect(cols.flat().find((c) => c?.date === '2026-02-25')?.future).toBe(true);
	});
	it('finds the current week column, quarter starts and active days', () => {
		const cols = yearColumns(2026, new Map(), '2026-06-01');
		expect(columnOf(cols, '2026-01-01')).toBe(0);
		expect(columnOf(cols, '2026-01-05')).toBe(1);
		expect(quarterStarts(cols)[0]).toBe(0);
		expect(quarterStarts(cols)[1]).toBeGreaterThan(10);
		expect(activeDays(new Map([['a', 1], ['b', 0], ['c', 3]]))).toBe(2);
	});
});

describe('metricSvg', () => {
	const base = { name: 'Rating', unit: '', start: 1200, target: 1400, weeks: 13 };
	it('draws nothing without points', () => expect(metricSvg({ ...base, points: [] })).toBe(''));
	it('draws a described chart, escaping the name', () => {
		const svg = metricSvg({ ...base, name: 'A <b>', points: [{ week: 1, value: 1212 }, { week: 7, value: 1268 }] });
		expect(svg).toContain('role="img"');
		expect(svg).toContain('week 7 1268');
		expect(svg).toContain('target 1400');
		expect(svg).not.toContain('<b>');
		expect((svg.match(/<circle/g) ?? []).length).toBe(2);
	});
	it('copes with one point and no start or target', () => {
		expect(metricSvg({ name: 'Km', unit: 'km', start: null, target: null, weeks: 1, points: [{ week: 1, value: 3 }] })).toContain('<circle');
	});
});
