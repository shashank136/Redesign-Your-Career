import type { Block } from './types';

export const DAY_START = 360; // 6:00
export const DAY_END = 1440; // 24:00, midnight
export const SLOT = 30;
export const DAY_MINUTES = DAY_END - DAY_START; // 1080 = 18h

const pad = (n: number) => String(n).padStart(2, '0');

/** 570 -> "9:30", 780 -> "13:00". TODO: support a 12-hour clock. */
export function fmt(min: number): string {
	return `${Math.floor(min / 60)}:${pad(min % 60)}`;
}

/** 0 -> "", 45 -> "45m", 60 -> "1h", 90 -> "1h30m" */
export function estLabel(min: number): string {
	const m = Math.round(min);
	if (!Number.isFinite(m) || m <= 0) return '';
	const h = Math.floor(m / 60);
	const r = m % 60;
	if (h === 0) return `${r}m`;
	return r === 0 ? `${h}h` : `${h}h${r}m`;
}

/** Scheduled length of a task: estimate (default 30), optional 1.5x buffer, rounded up to 30, min 30. */
export function blockDuration(task: { estMin: number }, buffer: boolean): number {
	const base = task.estMin || SLOT;
	const raw = buffer ? base * 1.5 : base;
	return Math.min(DAY_MINUTES, Math.max(SLOT, Math.ceil(raw / SLOT) * SLOT));
}

type Span = Pick<Block, 'startMin' | 'durMin'>;

const isFree = (blocks: readonly Span[], start: number, dur: number) =>
	!blocks.some((b) => start < b.startMin + b.durMin && b.startMin < start + dur);

/**
 * Earliest free start at or after `wantStart` (clamped into the day); if nothing is free
 * going forward, the nearest free start going backward; if the day is full, the clamped start.
 */
export function findFreeStart(blocks: readonly Span[], wantStart: number, dur: number): number {
	const lo = DAY_START;
	const hi = DAY_END - dur;
	const snapped = DAY_START + Math.floor((wantStart - DAY_START) / SLOT) * SLOT;
	const start = Math.min(Math.max(snapped, lo), hi);
	if (isFree(blocks, start, dur)) return start;
	for (let s = start + SLOT; s <= hi; s += SLOT) if (isFree(blocks, s, dur)) return s;
	for (let s = start - SLOT; s >= lo; s -= SLOT) if (isFree(blocks, s, dur)) return s;
	return start;
}

/** Side-by-side columns for overlapping blocks, so none is drawn on top of another. */
export function layoutBlocks(
	blocks: readonly Pick<Block, 'id' | 'startMin' | 'durMin'>[],
): Map<string, { col: number; cols: number }> {
	const out = new Map<string, { col: number; cols: number }>();
	const sorted = [...blocks].sort((a, b) => a.startMin - b.startMin || b.durMin - a.durMin);
	let group: Array<{ id: string; col: number }> = [];
	let colEnds: number[] = [];
	let groupEnd = -1;

	const flush = () => {
		const cols = Math.max(...group.map((g) => g.col)) + 1;
		for (const g of group) out.set(g.id, { col: g.col, cols });
		group = [];
		colEnds = [];
		groupEnd = -1;
	};

	for (const b of sorted) {
		if (group.length > 0 && b.startMin >= groupEnd) flush();
		let col = colEnds.findIndex((end) => end <= b.startMin);
		if (col === -1) {
			col = colEnds.length;
			colEnds.push(0);
		}
		colEnds[col] = b.startMin + b.durMin;
		group.push({ id: b.id, col });
		groupEnd = Math.max(groupEnd, b.startMin + b.durMin);
	}
	if (group.length > 0) flush();
	return out;
}

/** Local calendar date as 'YYYY-MM-DD'. */
export function localDay(d: Date): string {
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function minutesNow(d: Date): number {
	return d.getHours() * 60 + d.getMinutes();
}

/** 'YYYY-MM-DD' -> a Date at local midnight. */
export function parseDay(day: string): Date {
	const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
	return new Date(y, m - 1, d);
}

/** The calendar day n days after (or before, if negative) `day`. */
export function addDays(day: string, n: number): string {
	const d = parseDay(day);
	d.setDate(d.getDate() + n);
	return localDay(d);
}
