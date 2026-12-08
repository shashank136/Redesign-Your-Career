// "Jump to a day": a month calendar (written days in cobalt, today in sun, future days not clickable), a typed date
// and Today. A <dialog> opened with showModal, like the site's other dialogs: Escape closes it, the rest of the page is
// inert while it's open, and focus goes back to the date button.
import { $ } from '../planner/ui';
import { today, type DefogPage } from './app';
import { monthCells, monthTitle, shiftMonth } from './calendar';
import { isDay, type DefogStore } from './pages';

export interface Jump {
	open(): void;
	/** Redraw (after the pages changed). */
	refresh(): void;
	/** The month shown, "YYYY-MM". */
	readonly month: string;
	onRender(fn: () => void): void;
}

/**
 * Draw a month's day cells into a calendar grid (after its weekday headings): written, today, blank and future days,
 * each past day a button carrying its date in data-day. Shared by the Jump dialog and the wide-screen "This month".
 */
export function fillMonth(cal: HTMLElement, month: string, store: DefogStore, openDay: string): void {
	const { lead, cells } = monthCells(month, today(), new Set(store.days()));
	cal.querySelectorAll('.df-cell').forEach((c) => c.remove());
	for (let i = 0; i < lead; i++) cal.append(Object.assign(document.createElement('span'), { className: 'df-cell' }));
	for (const c of cells) {
		const el = document.createElement(c.state === 'future' ? 'span' : 'button');
		el.className = `df-cell df-day df-day--${c.state}`;
		el.textContent = String(c.n);
		if (el instanceof HTMLButtonElement) {
			el.type = 'button';
			el.dataset.day = c.day;
			el.setAttribute('aria-label', c.label);
			if (c.day === openDay) el.setAttribute('aria-current', 'date');
		}
		cal.append(el);
	}
}

export function initJump(store: DefogStore, page: DefogPage): Jump {
	const dlg = $<HTMLDialogElement>('#df-jump');
	const dateBtn = $<HTMLButtonElement>('#df-date');
	const cal = $('#df-cal');
	const title = $('#df-month-title');
	const prevM = $<HTMLButtonElement>('#df-month-prev');
	const nextM = $<HTMLButtonElement>('#df-month-next');
	const typed = $<HTMLInputElement>('#df-typed-day');
	const err = $('#df-typed-err');
	const rendered: Array<() => void> = [];
	let month = page.day.slice(0, 7);

	function render() {
		const now = today();
		if (month > now.slice(0, 7)) month = now.slice(0, 7);
		title.textContent = monthTitle(month);
		nextM.disabled = month >= now.slice(0, 7);
		fillMonth(cal, month, store, page.day);
		typed.max = now;
		rendered.forEach((fn) => fn());
	}

	function pick(day: string) {
		page.go(day);
		dlg.close();
	}

	cal.addEventListener('click', (e) => {
		const day = (e.target as HTMLElement).closest<HTMLButtonElement>('button.df-day')?.dataset.day;
		if (day) pick(day);
	});
	prevM.addEventListener('click', () => {
		month = shiftMonth(month, -1);
		render();
	});
	nextM.addEventListener('click', () => {
		month = shiftMonth(month, 1);
		render();
	});
	$('#df-typed').addEventListener('submit', (e) => {
		e.preventDefault();
		const ok = isDay(typed.value) && typed.value <= today();
		err.hidden = ok;
		if (ok) pick(typed.value);
		else typed.focus();
	});
	$('#df-today').addEventListener('click', () => pick(today()));
	$('#df-jump-close').addEventListener('click', () => dlg.close());
	dlg.addEventListener('close', () => {
		dateBtn.setAttribute('aria-expanded', 'false');
		dateBtn.focus();
	});

	const open = () => {
		page.save();
		month = page.day.slice(0, 7);
		typed.value = page.day;
		err.hidden = true;
		render();
		dlg.showModal();
		dateBtn.setAttribute('aria-expanded', 'true');
		cal.querySelector<HTMLElement>('[aria-current="date"]')?.focus();
	};
	dateBtn.addEventListener('click', open);
	dateBtn.setAttribute('aria-expanded', 'false');

	return {
		open,
		refresh: () => dlg.open && render(),
		get month() {
			return month;
		},
		onRender: (fn) => void rendered.push(fn),
	};
}
