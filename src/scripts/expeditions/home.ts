// Home page strip: the combined year grid and the published expeditions, fetched from the public API.
// The home page is static, so nothing here is in the HTML until the data arrives (and it stays hidden on a failure).
import { activeDays, columnOf, quarterStarts, yearColumns, type Column } from '../../lib/grid';

const section = document.querySelector<HTMLElement>('#home-exp');
if (section) {
	const today = new Date();
	const pad = (n: number) => String(n).padStart(2, '0');
	const day = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
	const year = today.getFullYear();
	const TRACKS: Record<string, string> = { body: 'Body', brain: 'Brain', build: 'Build' };

	const el = (tag: string, cls?: string, text?: string) => {
		const e = document.createElement(tag);
		if (cls) e.className = cls;
		if (text !== undefined) e.textContent = text;
		return e;
	};

	const grid = (columns: Column[], year: boolean) => {
		const shade = (n: number) => (year ? `s${Math.min(3, n)}` : n > 0 ? 's2' : 's0');
		const box = el('div', year ? 'xg fill' : 'xg');
		box.style.setProperty('--cols', String(columns.length));
		const scroll = el('div', 'xg-scroll');
		const inner = el('div', 'xg-inner');
		if (year) {
			const q = el('div', 'xg-q');
			q.setAttribute('aria-hidden', 'true');
			quarterStarts(columns).forEach((c, i) => {
				if (c < 0) return;
				const s = el('span', undefined, ['JAN – MAR', 'APR – JUN', 'JUL – SEP', 'OCT – DEC'][i]);
				s.style.setProperty('--c', String(c));
				q.append(s);
			});
			inner.append(q);
		}
		const g = el('div', 'xg-grid');
		g.setAttribute('role', 'group');
		for (const col of columns)
			for (const cell of col) {
				const sq = el('span', cell ? `sq ${cell.future ? 'fut' : shade(cell.count)}` : 'sq blank');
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
		.then(([rows, data]: [Array<{ date: string; count: number }>, { running: number; expeditions: Array<{ slug: string; title: string; track: string; months: number; finalLesson: string }> }]) => {
			const counts = new Map(rows.map((r) => [r.date, r.count]));
			const columns = yearColumns(year, counts, day);
			const { box, scroll } = grid(columns, true);
			box.querySelector('.xg-grid')!.setAttribute('aria-label', `Activity in ${year}, one square per day`);
			box.dataset.scroll = String(columnOf(columns, day));
			section.querySelector('#home-exp-grid')!.replaceChildren(box);
			const note = `${activeDays(counts)} active ${activeDays(counts) === 1 ? 'day' : 'days'} this year${data.running ? ` · ${data.running} in progress` : ''} · activity only, no names`;
			section.querySelector('#home-exp-note')!.textContent = note;

			const cards = section.querySelector('#home-exp-cards')!;
			cards.replaceChildren(
				...data.expeditions.slice(0, 3).map((e) => {
					const a = el('article', 'xp-card');
					const top = el('div', 'top');
					top.append(el('span', 'track', TRACKS[e.track] ?? e.track), el('span', 'when', `${e.months} ${e.months === 1 ? 'month' : 'months'}`));
					const h = el('h3');
					const link = document.createElement('a');
					link.textContent = e.title;
					link.href = `/expeditions/${e.slug}/`;
					h.append(link);
					a.append(top, h);
					if (e.finalLesson) a.append(el('p', 'quote', `“${e.finalLesson}”`));
					const f = el('footer');
					const more = document.createElement('a');
					more.textContent = 'Read the story →';
					more.href = `/expeditions/${e.slug}/`;
					f.append(more);
					a.append(f);
					return a;
				}),
			);
			section.hidden = !(activeDays(counts) || data.running || data.expeditions.length); // an empty chart tells a visitor nothing
			scroll.scrollLeft = Math.max(0, Number(box.dataset.scroll) * 17 - scroll.clientWidth / 2);
		})
		.catch(() => {});
}

export {};
