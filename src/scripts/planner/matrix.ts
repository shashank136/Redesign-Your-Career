import { QUADRANTS, QUADRANT_INFO, type PlannerState, type Quadrant, type Task } from './types';
import { parseTask } from './parse';
import { estLabel } from './time';
import type { Store } from './store';
import { uid } from './store';
import { $, esc, keepFocus, toast } from './ui';

const MAX_STARS = 3;

export function initMatrix(store: Store): void {
	const root = $('#v-prioritize');
	let editing: string | null = null;

	const row = (t: Task): string => {
		const label = esc(t.text);
		if (editing === t.id) {
			const value = esc(t.estMin ? `${t.text} ~${t.estMin}m` : t.text);
			return `<form class="pl-edit" data-id="${t.id}"><input value="${value}" maxlength="160" aria-label="Edit task" data-fk="edit:${t.id}"></form>`;
		}
		const moves = QUADRANTS.filter((q) => q !== t.q)
			.map(
				(q) =>
					`<button type="button" data-act="move" data-to="${q}" data-id="${t.id}" data-fk="mv:${t.id}:${q}" aria-label="Move “${label}” to ${QUADRANT_INFO[q].label}">${QUADRANT_INFO[q].label}</button>`,
			)
			.join('');
		return `<div class="pl-t${t.done ? ' done' : ''}" draggable="true" data-id="${t.id}">
 <button type="button" class="pl-ic${t.star ? ' on' : ''}" data-act="star" data-id="${t.id}" data-fk="star:${t.id}" aria-pressed="${t.star}" aria-label="${t.star ? 'Unpin from' : 'Pin to'} today's top 3: ${label}">${t.star ? '★' : '☆'}</button>
 <button type="button" class="pl-hand" data-act="done" data-id="${t.id}" data-fk="txt:${t.id}" aria-pressed="${t.done}" title="Click to mark done, double-click to edit">${label}</button>
 <span class="pl-est">${estLabel(t.estMin)}</span>
 <button type="button" class="pl-ic" data-act="edit" data-id="${t.id}" data-fk="ed:${t.id}" aria-label="Edit: ${label}">✎</button>
 <span class="pl-mv">${moves}</span>
 <button type="button" class="pl-ic" data-act="del" data-id="${t.id}" data-fk="del:${t.id}" aria-label="Delete: ${label}">×</button></div>`;
	};

	const render = (s: PlannerState) =>
		keepFocus(() => {
			for (const q of QUADRANTS) {
				const items = s.tasks.filter((t) => t.q === q);
				$(`[data-list="${q}"]`, root).innerHTML =
					items.map(row).join('') || '<p class="pl-empty">Nothing here yet.</p>';
			}
			const top = s.tasks
				.filter((t) => t.star)
				.sort((a, b) => (a.starAt ?? a.createdAt) - (b.starAt ?? b.createdAt));
			$('#pl-top3').innerHTML = [0, 1, 2]
				.map((i) => {
					const t = top[i];
					const body = t
						? `<span class="pl-hand${t.done ? ' done' : ''}">${esc(t.text)}</span>`
						: '<span class="pl-empty">Star a task to pin it here</span>';
					return `<div><small>Today #${i + 1}</small>${body}</div>`;
				})
				.join('');
			$('#pl-seednote').hidden = !s.showSeedNote;
			if (editing) root.querySelector<HTMLInputElement>('.pl-edit input')?.select();
		});

	const touch = (d: PlannerState, id: string): Task | undefined => {
		const t = d.tasks.find((x) => x.id === id);
		if (t) t.updatedAt = Date.now();
		return t;
	};

	// ----- add
	root.addEventListener('submit', (e) => {
		const form = e.target as HTMLFormElement;
		e.preventDefault();
		const input = form.querySelector('input');
		if (!input) return;
		if (form.classList.contains('pl-edit')) {
			const id = form.dataset.id ?? '';
			const parsed = parseTask(input.value);
			editing = null;
			if (parsed)
				store.update((d) => {
					const t = touch(d, id);
					if (t) Object.assign(t, parsed);
				});
			else render(store.get());
			$(`[data-fk="txt:${id}"]`, root).focus();
			return;
		}
		const parsed = parseTask(input.value);
		if (!parsed) return;
		const now = Date.now();
		store.update((d) => {
			d.tasks.push({
				id: uid(),
				q: form.dataset.q as Quadrant,
				...parsed,
				star: false,
				done: false,
				createdAt: now,
				updatedAt: now,
			});
			d.showSeedNote = false;
		});
		input.value = '';
		input.focus();
	});

	// ----- row buttons
	const startEdit = (id: string) => {
		editing = id;
		render(store.get());
	};
	root.addEventListener('click', (e) => {
		const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
		if (!b) return;
		const { act, id = '', to } = b.dataset;
		if (act === 'star') {
			const t = store.get().tasks.find((x) => x.id === id);
			if (t && !t.star && store.get().tasks.filter((x) => x.star).length >= MAX_STARS)
				return toast('Only three for today — unstar one first.');
			store.update((d) => {
				const x = touch(d, id);
				if (!x) return;
				x.star = !x.star;
				x.starAt = x.star ? Date.now() : undefined;
			});
		} else if (act === 'done') {
			store.update((d) => {
				const x = touch(d, id);
				if (x) x.done = !x.done;
			});
		} else if (act === 'edit') {
			startEdit(id);
		} else if (act === 'move') {
			store.update((d) => {
				const x = touch(d, id);
				if (x) x.q = to as Quadrant;
			});
		} else if (act === 'del') {
			const s = store.get();
			const index = s.tasks.findIndex((x) => x.id === id);
			const task = s.tasks[index];
			if (!task) return;
			const blocks = s.blocks.filter((x) => x.taskId === id);
			store.update((d) => {
				d.tasks = d.tasks.filter((x) => x.id !== id);
				d.blocks = d.blocks.filter((x) => x.taskId !== id);
				d.showSeedNote = false;
			});
			toast('Task deleted', () =>
				store.update((d) => {
					if (d.tasks.some((x) => x.id === id)) return;
					d.tasks.splice(Math.min(index, d.tasks.length), 0, task);
					d.blocks.push(...blocks);
				}),
			);
		}
	});
	root.addEventListener('dblclick', (e) => {
		const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act="done"]');
		if (!b?.dataset.id) return;
		// the two clicks of the double-click already toggled done twice, so it is back where it was
		startEdit(b.dataset.id);
	});
	root.addEventListener('keydown', (e) => {
		if (e.key === 'Escape' && editing && (e.target as HTMLElement).closest('.pl-edit')) {
			const id = editing;
			editing = null;
			render(store.get());
			$(`[data-fk="txt:${id}"]`, root).focus();
		}
	});
	root.addEventListener('focusout', (e) => {
		const t = e.target as HTMLElement;
		if (editing && t.closest('.pl-edit') && !(e.relatedTarget as HTMLElement | null)?.closest('.pl-edit')) {
			editing = null;
			render(store.get());
		}
	});

	// ----- drag between boxes
	root.addEventListener('dragstart', (e) => {
		const t = (e.target as HTMLElement).closest<HTMLElement>('.pl-t');
		if (!t?.dataset.id || !e.dataTransfer) return;
		e.dataTransfer.setData('text/plain', `t:${t.dataset.id}`);
		e.dataTransfer.effectAllowed = 'move';
	});
	root.addEventListener('dragover', (e) => {
		const q = (e.target as HTMLElement).closest<HTMLElement>('.pl-q');
		if (!q) return;
		e.preventDefault();
		q.classList.add('over');
	});
	root.addEventListener('dragleave', (e) => {
		const q = (e.target as HTMLElement).closest<HTMLElement>('.pl-q');
		if (q && !q.contains(e.relatedTarget as Node | null)) q.classList.remove('over');
	});
	root.addEventListener('drop', (e) => {
		const q = (e.target as HTMLElement).closest<HTMLElement>('.pl-q');
		if (!q) return;
		e.preventDefault();
		q.classList.remove('over');
		const [kind, id] = (e.dataTransfer?.getData('text/plain') ?? '').split(':');
		if (kind !== 't' || !id) return;
		store.update((d) => {
			const x = touch(d, id);
			if (x) x.q = q.dataset.q as Quadrant;
		});
	});

	store.subscribe(render);
	render(store.get());
}
