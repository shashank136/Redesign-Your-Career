// Download as Markdown: all pages, or the month shown in "Jump to a day". Made from the copy in this browser with a
// Blob; nothing is sent to the server, not even for the signed-in owner (their copy here is the synced one).
import { $ } from '../planner/ui';
import { today, type DefogPage } from './app';
import { monthName } from './calendar';
import { fileName, toMarkdown, type DefogStore } from './pages';
import type { Jump } from './jump';

export function initDownload(store: DefogStore, page: DefogPage, jump: Jump): void {
	const allBtns = [$<HTMLButtonElement>('#df-dl-all'), $<HTMLButtonElement>('#df-dl-all-2')];
	const monthBtn = $<HTMLButtonElement>('#df-dl-month');

	/** Pages up to today (a page dated later can only come from a changed clock or hand-edited storage). */
	const pages = (month?: string): Array<[string, string]> =>
		store
			.days()
			.filter((d) => d <= today() && (!month || d.startsWith(`${month}-`)))
			.map((d) => [d, store.text(d)]);

	const download = (month?: string) => {
		page.save();
		const list = pages(month);
		if (!list.length) return;
		const on = today();
		const blob = new Blob([toMarkdown(list, on)], { type: 'text/markdown;charset=utf-8' });
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = fileName(on, month);
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	};

	const render = () => {
		const n = pages().length;
		document.querySelectorAll('[data-count]').forEach((el) => (el.textContent = String(n)));
		allBtns.forEach((b) => (b.disabled = n === 0));
		document.querySelectorAll<HTMLElement>('[data-empty-hint]').forEach((el) => (el.hidden = n > 0));
		const m = pages(jump.month).length;
		monthBtn.textContent = `${monthName(jump.month)} only (${m})`;
		monthBtn.disabled = m === 0;
	};

	allBtns.forEach((b) => b.addEventListener('click', () => download()));
	monthBtn.addEventListener('click', () => download(jump.month));
	$('#df-all').addEventListener('click', jump.open);
	page.onRender(render);
	jump.onRender(render);
	render();
}
