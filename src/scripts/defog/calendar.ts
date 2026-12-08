// The month grid of "Jump to a day": pure, so the day states can be tested without a page.
import { localDay } from './pages';

export type CellState = 'written' | 'today' | 'blank' | 'future';
export interface Cell {
	day: string;
	n: number;
	state: CellState;
	/** Full name for screen readers: "December 7, written", "Today, December 8". */
	label: string;
}

/** "2026-12" -> "December 2026" */
export const monthTitle = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
export const monthName = (ym: string) => monthTitle(ym).split(' ')[0] ?? ym;

/** The month before or after "YYYY-MM". */
export function shiftMonth(ym: string, n: number): string {
	const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1);
	return localDay(d).slice(0, 7);
}

/** The month's days, after `lead` empty cells so the first day sits under its weekday (weeks start on Sunday). */
export function monthCells(ym: string, today: string, written: ReadonlySet<string>): { lead: number; cells: Cell[] } {
	const first = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1);
	const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
	const month = monthName(ym);
	const cells: Cell[] = [];
	for (let n = 1; n <= days; n++) {
		const day = `${ym}-${String(n).padStart(2, '0')}`;
		const wrote = written.has(day);
		const name = `${month} ${n}`;
		const state: CellState = day > today ? 'future' : day === today ? 'today' : wrote ? 'written' : 'blank';
		const label =
			state === 'today' ? `Today, ${name}${wrote ? ', written' : ''}` : state === 'future' ? name : `${name}, ${wrote ? 'written' : 'nothing written'}`;
		cells.push({ day, n, state, label });
	}
	return { lead: first.getDay(), cells };
}
