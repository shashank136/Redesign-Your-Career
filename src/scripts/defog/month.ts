// "This month" beside the page on wide screens: the Jump dialog's calendar (fillMonth), always on the current month.
// A day opens that page; focus stays on the day that was clicked.
import { $ } from '../planner/ui';
import { today, type DefogPage } from './app';
import { monthTitle } from './calendar';
import { fillMonth } from './jump';
import type { DefogStore } from './pages';

export function initMonth(store: DefogStore, page: DefogPage): void {
	const cal = $('#df-mini');
	const title = $('#df-mini-month');
	const render = () => {
		const month = today().slice(0, 7);
		title.textContent = monthTitle(month);
		const focused = cal.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.day : undefined;
		fillMonth(cal, month, store, page.day);
		if (focused) cal.querySelector<HTMLElement>(`[data-day="${focused}"]`)?.focus();
	};
	cal.addEventListener('click', (e) => {
		const day = (e.target as HTMLElement).closest<HTMLButtonElement>('button.df-day')?.dataset.day;
		if (day) page.go(day);
	});
	page.onRender(render);
	render();
}
