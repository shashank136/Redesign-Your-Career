// Home page Field log: swaps the empty year grid for the real public activity.
// The home page is static, so a failed request simply leaves the empty grid and the "first story" line.
import { activeDays, columnOf, quarterStarts, yearColumns, type Column } from '../../lib/grid';

const target = document.querySelector<HTMLElement>('#home-exp-grid');
if (target) {
	const today = new Date();
	const pad = (n: number) => String(n).padStart(2, '0');
	const day = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
	const year = today.getFullYear();

	const el = (tag: string, cls?: string, text?: string) => {
		const e = document.createElement(tag);
		if (cls) e.className = cls;
		if (text !== undefined) e.textContent = text;
		return e;
	};

	// Same markup as components/expeditions/ExpGrid.astro (year kind).
	const grid = (columns: Column[]) => {
		const box = el('div', 'xg fill');
		box.style.setProperty('--cols', String(columns.length));
		const scroll = el('div', 'xg-scroll');
		const inner = el('div', 'xg-inner');
		const q = el('div', 'xg-q');
		q.setAttribute('aria-hidden', 'true');
		quarterStarts(columns).forEach((c, i) => {
			if (c < 0) return;
			const s = el('span', undefined, ['JAN – MAR', 'APR – JUN', 'JUL – SEP', 'OCT – DEC'][i]);
			s.style.setProperty('--c', String(c));
			q.append(s);
		});
		inner.append(q);
		const g = el('div', 'xg-grid');
		g.setAttribute('role', 'group');
		g.setAttribute('aria-label', `Activity in ${year}, one square per day`);
		for (const col of columns)
			for (const cell of col) {
				const sq = el('span', cell ? `sq ${cell.future ? 'fut' : `s${Math.min(3, cell.count)}`}` : 'sq blank');
				if (cell) {
					sq.setAttribute('role', 'img');
					sq.setAttribute('aria-label', cell.label);
					sq.title = cell.label;
				} else sq.setAttribute('aria-hidden', 'true');
				g.append(sq);
			}
		inner.append(g);
		scroll.append(inner);
		box.append(scroll);
		return { box, scroll };
	};

	Promise.all([
		fetch(`/api/public/activity?year=${year}`).then((r) => (r.ok ? r.json() : Promise.reject())),
		fetch('/api/public/expeditions').then((r) => (r.ok ? r.json() : Promise.reject())),
	])
		.then(([rows, data]: [Array<{ date: string; count: number }>, { running: number; expeditions: unknown[] }]) => {
			const counts = new Map(rows.map((r) => [r.date, r.count]));
			const columns = yearColumns(year, counts, day);
			const { box, scroll } = grid(columns);
			target.replaceChildren(box);
			const days = activeDays(counts);
			const note = document.querySelector<HTMLElement>('#home-exp-note');
			if (note && (days || data.running)) {
				note.textContent = `${days} active ${days === 1 ? 'day' : 'days'} this year${data.running ? ` · ${data.running} in progress` : ''} · activity only, no names`;
				note.hidden = false;
			}
			// Once a story is published the "first story" line no longer applies.
			if (data.expeditions.length) document.querySelector<HTMLElement>('#home-exp-empty')!.hidden = true;
			scroll.scrollLeft = Math.max(0, columnOf(columns, day) * 17 - scroll.clientWidth / 2);
		})
		.catch(() => {});
}

export {};
