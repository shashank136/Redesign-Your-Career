import { describe, expect, it } from 'vitest';
import { monthCells, monthTitle, shiftMonth } from '../calendar';

describe('jump to a day: the month grid', () => {
	const { lead, cells } = monthCells('2026-12', '2026-12-08', new Set(['2026-12-02', '2026-12-07', '2026-12-08']));
	const at = (n: number) => cells[n - 1]!;

	it('starts the month under its weekday (Sunday first)', () => {
		expect(lead).toBe(2); // December 1, 2026 is a Tuesday
		expect(cells).toHaveLength(31);
	});
	it('marks written, blank, today and future days, with full labels', () => {
		expect(at(7)).toMatchObject({ state: 'written', label: 'December 7, written' });
		expect(at(4)).toMatchObject({ state: 'blank', label: 'December 4, nothing written' });
		expect(at(8)).toMatchObject({ state: 'today', label: 'Today, December 8, written' });
		expect(at(9)).toMatchObject({ state: 'future', label: 'December 9' });
		expect(cells.filter((c) => c.state === 'future')).toHaveLength(23);
	});
	it('names and steps months across years', () => {
		expect(monthTitle('2026-12')).toBe('December 2026');
		expect(shiftMonth('2026-12', 1)).toBe('2027-01');
		expect(shiftMonth('2026-01', -1)).toBe('2025-12');
	});
});
