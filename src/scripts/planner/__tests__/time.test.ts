import { describe, expect, it } from 'vitest';
import { blockDuration, estLabel, findFreeStart, fmt, layoutBlocks, localDay } from '../time';

const b = (startMin: number, durMin: number, id = String(startMin)) => ({ id, startMin, durMin });

describe('estLabel / fmt', () => {
	it('formats estimates', () => {
		expect(estLabel(0)).toBe('');
		expect(estLabel(45)).toBe('45m');
		expect(estLabel(60)).toBe('1h');
		expect(estLabel(90)).toBe('1h30m');
	});
	it('formats 24-hour times', () => {
		expect(fmt(570)).toBe('9:30');
		expect(fmt(780)).toBe('13:00');
		expect(fmt(420)).toBe('7:00');
	});
	it('formats local dates', () => {
		expect(localDay(new Date(2026, 10, 30, 23, 59))).toBe('2026-11-30');
		expect(localDay(new Date(2026, 0, 5))).toBe('2026-01-05');
	});
});

describe('blockDuration', () => {
	it('applies the buffer and rounds up to 30 minutes', () => {
		expect(blockDuration({ estMin: 45 }, true)).toBe(90);
		expect(blockDuration({ estMin: 45 }, false)).toBe(60);
		expect(blockDuration({ estMin: 0 }, true)).toBe(60);
		expect(blockDuration({ estMin: 10 }, true)).toBe(30);
	});
	it('never exceeds the 18-hour day', () => {
		expect(blockDuration({ estMin: 1440 }, true)).toBe(1080);
	});
});

describe('findFreeStart', () => {
	it('uses the wanted start when free', () => {
		expect(findFreeStart([], 600, 60)).toBe(600);
	});
	it('clamps into the day', () => {
		expect(findFreeStart([], 0, 60)).toBe(360);
		expect(findFreeStart([], 1430, 60)).toBe(1380);
	});
	it('scans forward past an overlap', () => {
		expect(findFreeStart([b(600, 60)], 600, 60)).toBe(660);
		expect(findFreeStart([b(570, 60)], 600, 60)).toBe(630);
	});
	it('scans backward when nothing is free going forward', () => {
		// 23:00-24:00 taken, wanting the last slot: falls back to the free slot before it
		expect(findFreeStart([b(1380, 60)], 1380, 60)).toBe(1320);
	});
	it('returns the clamped start when the whole day is full', () => {
		const full = [b(360, 1080)];
		expect(findFreeStart(full, 600, 60)).toBe(600);
	});
});

describe('layoutBlocks', () => {
	it('puts overlapping blocks side by side and leaves others full width', () => {
		const out = layoutBlocks([b(600, 60, 'a'), b(630, 60, 'b'), b(900, 30, 'c')]);
		expect(out.get('a')).toEqual({ col: 0, cols: 2 });
		expect(out.get('b')).toEqual({ col: 1, cols: 2 });
		expect(out.get('c')).toEqual({ col: 0, cols: 1 });
	});
});
