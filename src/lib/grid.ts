// Layout of the habit grids: columns are weeks, rows are Monday to Sunday, like GitHub. Pure, shared by the server pages
// and the home page's script.
import { addDays, mondayOf } from './expedition-logic';

export interface Cell {
	date: string;
	/** year grid: how many expeditions had a done session; expedition grid: 1 when done, else 0 */
	count: number;
	/** after today: drawn as an outline only */
	future: boolean;
	label: string;
}
export type Column = Array<Cell | null>; // 7 entries, null = outside the period

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayName = (date: string): string => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`;

function build(from: string, to: string, label: (date: string) => { count: number; label: string }, today: string): Column[] {
	const columns: Column[] = [];
	for (let monday = mondayOf(from); monday <= to; monday = addDays(monday, 7)) {
		columns.push(
			Array.from({ length: 7 }, (_, i) => {
				const date = addDays(monday, i);
				return date < from || date > to ? null : { date, future: date > today, ...label(date) };
			}),
		);
	}
	return columns;
}

/** A calendar year: label is "Feb 12: 2 hobbies" ("1 hobby", "no hobbies"). */
export function yearColumns(year: number, counts: ReadonlyMap<string, number>, today: string): Column[] {
	return build(`${year}-01-01`, `${year}-12-31`, (date) => {
		const count = counts.get(date) ?? 0;
		return { count, label: `${dayName(date)}: ${count === 0 ? 'no hobbies' : count === 1 ? '1 hobby' : `${count} hobbies`}` };
	}, today);
}

/** One expedition from its first to its last day: label is "Feb 12: done" or "Feb 12: not done". */
export function expeditionColumns(start: string, end: string, doneDays: ReadonlySet<string>, today: string): Column[] {
	return build(start, end, (date) => {
		const done = doneDays.has(date);
		return { count: done ? 1 : 0, label: `${dayName(date)}: ${done ? 'done' : 'not done'}` };
	}, today);
}

/** The column holding `date`, to start a scrolling grid at the current week. */
export const columnOf = (columns: Column[], date: string): number => {
	const i = columns.findIndex((c) => c.some((cell) => cell?.date === date));
	return i < 0 ? 0 : i;
};

/** Where each quarter label (JAN-MAR ...) starts: the first column holding a date in that quarter. */
export function quarterStarts(columns: Column[]): number[] {
	return [0, 3, 6, 9].map((m) => columns.findIndex((c) => c.some((cell) => cell && Number(cell.date.slice(5, 7)) === m + 1)));
}

/** Days with at least one done session, for "N active days this year". */
export const activeDays = (counts: ReadonlyMap<string, number>): number => [...counts.values()].filter((n) => n > 0).length;
