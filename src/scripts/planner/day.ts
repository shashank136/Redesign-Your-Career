import type { Block, PlannerState } from './types';
import { activeOn, sessionBlockLength, type ExpeditionInfo } from './expeditions';
import {
	DAY_END,
	DAY_MINUTES,
	DAY_START,
	SLOT,
	blockDuration,
	estLabel,
	findFreeStart,
	fmt,
	layoutBlocks,
	localDay,
	minutesNow,
	parseDay,
} from './time';
import type { Store } from './store';
import { uid } from './store';
import { $, esc, keepFocus, toast } from './ui';

const SLOTS = DAY_MINUTES / SLOT; // 36

export function initDay(store: Store, opts: { expeditions?: ExpeditionInfo[] } = {}): { refreshNow: () => void } {
	const exps = opts.expeditions ?? [];
	const root = $('#v-timeblock');
	const grid = $('#pl-grid');
	const queue = $('#pl-queue');
	let selected: string | null = null;
	let rover = DAY_START; // the one slot in the tab order

	// Static scaffold: one button per slot and the hour labels. Only blocks are re-rendered.
	let scaffold = '';
	for (let i = 0; i < SLOTS; i++) {
		const m = DAY_START + i * SLOT;
		scaffold += `<button type="button" class="pl-slot" data-m="${m}" data-fk="slot:${m}" tabindex="${m === rover ? 0 : -1}" aria-label="${fmt(m)}"></button>`;
		if (m % 60 === 0) scaffold += `<span class="pl-hr" style="top:calc(var(--slot) * ${i})" aria-hidden="true">${fmt(m)}</span>`;
	}
	grid.innerHTML =
		scaffold + '<div class="pl-past" aria-hidden="true"></div><div class="pl-now" aria-hidden="true"><span></span></div>';
	const nowLine = $('.pl-now', grid);
	const past = $('.pl-past', grid);
	const nowMsg = $('#pl-nowmsg');

	const top = (m: number) => `calc(var(--slot) * ${(m - DAY_START) / SLOT})`;

	// The time line, past shading and "before the start / after the end of the day" notes only mean something on today's page.
	const refreshNow = () => {
		const live = store.get().day === localDay(new Date());
		const nm = minutesNow(new Date());
		nowLine.hidden = !live || nm < DAY_START || nm >= DAY_END;
		nowLine.style.top = top(nm);
		$('span', nowLine).textContent = `NOW ${fmt(nm)}`;
		// everything above the time line is already past
		past.style.height = !live || nm <= DAY_START ? '0' : top(Math.min(nm, DAY_END));
		nowMsg.textContent = !live
			? ''
			: nm < DAY_START
				? `The day starts at ${fmt(DAY_START)}.`
				: nm >= DAY_END
					? `It's past ${fmt(DAY_END)}. This day is over.`
					: '';
	};

	const blockHtml = (s: PlannerState, b: Block, lane: { col: number; cols: number }): string => {
		const task = b.taskId ? s.tasks.find((t) => t.id === b.taskId) : undefined;
		const text = esc(task?.text ?? b.text);
		// expedition tag (signed-in planner): a small label, and a button that cycles none -> each expedition -> none
		const tagged = exps.find((e) => e.id === b.expeditionId);
		const canTag = !!tagged || activeOn(exps, s.day).length > 0;
		const tag = tagged ? `<span class="pl-tag" title="Expedition: ${esc(tagged.title)}">#${esc(tagged.title)}</span>` : '';
		const tagBtn = canTag ? `<button type="button" data-tag="${b.id}" data-fk="blk:${b.id}:tag" aria-label="${tagged ? `Expedition ${esc(tagged.title)}; change` : 'Tag with an expedition'}: ${text}">#</button>` : '';
		const done = task ? task.done : !!b.done;
		const w = `(100% - 12px) / ${lane.cols}`;
		return `<div class="pl-blk${done ? ' done' : ''}" draggable="true" tabindex="0" role="group" data-bid="${b.id}" data-fk="blk:${b.id}"
 aria-label="${text}, ${fmt(b.startMin)} to ${fmt(b.startMin + b.durMin)}. Arrow up and down move it, Shift plus arrow resizes."
 style="top:calc(${top(b.startMin)} + 1px);height:calc(var(--slot) * ${b.durMin / SLOT} - 2px);left:calc(6px + ${w} * ${lane.col});width:calc(${w} - 2px)">
 <span class="pl-grip" aria-hidden="true">≡</span><span class="pl-hand">${text}</span><span class="pl-tm">${fmt(b.startMin)}–${fmt(b.startMin + b.durMin)}</span>${tag}
 <span class="pl-ctl">${tagBtn}<button type="button" data-ok="${b.id}" data-fk="blk:${b.id}:ok" aria-pressed="${done}" aria-label="${done ? 'Mark not done' : 'Mark done'}: ${text}">✓</button><button type="button" data-sh="${b.id}" data-fk="blk:${b.id}:sh" aria-label="Shorter by 30 minutes: ${text}">−</button><button type="button" data-lo="${b.id}" data-fk="blk:${b.id}:lo" aria-label="Longer by 30 minutes: ${text}">+</button><button type="button" data-rm="${b.id}" aria-label="Remove block: ${text}">×</button></span></div>`;
	};

	// Routine suggestions (signed-in planner, today only): one tap puts the session at the next free time.
	const sug = document.querySelector<HTMLElement>('#pl-sug');
	const sugList = document.querySelector<HTMLElement>('#pl-sug-list');
	const todayRows = (s: PlannerState) =>
		s.day !== localDay(new Date())
			? []
			: activeOn(exps, s.day).flatMap((e) =>
					e.routine
						.map((r, i) => ({ e, r, i }))
						.filter(({ e: x, r }) => !s.blocks.some((b) => b.expeditionId === x.id && b.text === r.what)),
				);
	const renderSuggestions = (s: PlannerState) => {
		if (!sug || !sugList) return;
		const rows = todayRows(s);
		sug.hidden = rows.length === 0;
		sugList.innerHTML = rows
			.map(({ e, r, i }) => `<button type="button" class="pl-sg" data-sug="${e.id}:${i}" data-fk="sug:${e.id}:${i}"><span class="pl-tag">#${esc(e.title)}</span> ${esc(r.what)} <span class="pl-est">${estLabel(r.minutes)}</span></button>`)
			.join('');
	};
	const placeSuggestion = (key: string) => {
		const [id = '', idx = '0'] = key.split(':');
		const row = exps.find((e) => e.id === id)?.routine[Number(idx)];
		if (!row) return;
		const s = store.get();
		const dur = sessionBlockLength(row.minutes);
		const startMin = findFreeStart(s.blocks, Math.max(DAY_START, Math.ceil(minutesNow(new Date()) / SLOT) * SLOT), dur);
		store.update((d) => {
			d.blocks.push({ id: uid(), text: row.what, expeditionId: id, startMin, durMin: dur, updatedAt: Date.now() });
		});
		toast(`Added at ${fmt(startMin)}. Tick it when you've done it.`);
	};
	const cycleTag = (blockId: string) =>
		edit(blockId, (b, d) => {
			const list = activeOn(exps, d.day);
			const next = list[list.findIndex((e) => e.id === b.expeditionId) + 1];
			if (next) b.expeditionId = next.id;
			else delete b.expeditionId;
		});

	const render = (s: PlannerState) =>
		keepFocus(() => {
			const scheduled = new Set(s.blocks.map((b) => b.taskId));
			const todo = s.tasks
				.filter((t) => (t.q === 'do' || t.q === 'plan') && !t.done && !scheduled.has(t.id))
				.sort((a, b) => Number(b.star) - Number(a.star));
			if (selected && !todo.some((t) => t.id === selected)) selected = null;
			queue.innerHTML =
				todo
					.map(
						(t) => `<div class="pl-t pl-pick${selected === t.id ? ' sel' : ''}" draggable="true" data-id="${t.id}">
 <span class="pl-ic${t.star ? ' on' : ''}" aria-hidden="true">${t.star ? '★' : '·'}</span>
 <button type="button" class="pl-hand" data-pick="${t.id}" data-fk="pick:${t.id}" aria-pressed="${selected === t.id}">${esc(t.text)}</button>
 <span class="pl-est">${estLabel(blockDuration(t, s.prefs.buffer))}</span></div>`,
					)
					.join('') || '<p class="pl-empty">Everything important is scheduled.</p>';
			grid.querySelectorAll('.pl-blk').forEach((n) => n.remove());
			const lanes = layoutBlocks(s.blocks);
			grid.insertAdjacentHTML(
				'beforeend',
				s.blocks.map((b) => blockHtml(s, b, lanes.get(b.id) ?? { col: 0, cols: 1 })).join(''),
			);
			const planned = s.blocks.reduce((a, b) => a + b.durMin, 0);
			$('#pl-sum').textContent = `Planned ${estLabel(planned) || '0m'} of ${DAY_MINUTES / 60}h · ${estLabel(Math.max(0, DAY_MINUTES - planned)) || '0m'} still open`;
			renderSuggestions(s);
			$<HTMLInputElement>('#pl-buffer').checked = s.prefs.buffer;
			$('#pl-dayTitle').textContent = parseDay(s.day).toLocaleDateString(undefined, { weekday: 'long' });
			refreshNow();
		});

	const place = (taskId: string, want: number) => {
		const s = store.get();
		const task = s.tasks.find((t) => t.id === taskId);
		if (!task) return;
		const dur = blockDuration(task, s.prefs.buffer);
		const startMin = findFreeStart(s.blocks, want, dur);
		if (startMin !== want) toast('Moved to the next free time');
		selected = null;
		store.update((d) => {
			d.blocks.push({ id: uid(), taskId, text: task.text, startMin, durMin: dur, updatedAt: Date.now() });
		});
	};

	const edit = (id: string, fn: (b: Block, d: PlannerState) => void) =>
		store.update((d) => {
			const b = d.blocks.find((x) => x.id === id);
			if (!b) return;
			fn(b, d);
			b.updatedAt = Date.now();
		});

	const moveTo = (id: string, want: number, avoid: boolean) =>
		edit(id, (b, d) => {
			const hi = DAY_END - b.durMin;
			const clamped = Math.min(Math.max(want, DAY_START), hi);
			b.startMin = avoid ? findFreeStart(d.blocks.filter((x) => x !== b), clamped, b.durMin) : clamped;
		});

	const resize = (id: string, delta: number) =>
		edit(id, (b) => {
			b.durMin = Math.min(DAY_END - b.startMin, Math.max(SLOT, b.durMin + delta));
		});

	// ✓ on a block also completes (or reopens) the task it came from
	const toggleDone = (id: string) =>
		edit(id, (b, d) => {
			const task = b.taskId ? d.tasks.find((t) => t.id === b.taskId) : undefined;
			if (task) {
				task.done = !task.done;
				task.updatedAt = Date.now();
			} else b.done = !b.done;
		});

	const remove = (id: string) => {
		const s = store.get();
		const index = s.blocks.findIndex((b) => b.id === id);
		const block = s.blocks[index];
		if (!block) return;
		store.update((d) => {
			d.blocks = d.blocks.filter((b) => b.id !== id);
		});
		toast('Block removed', () =>
			store.update((d) => {
				if (!d.blocks.some((b) => b.id === id)) d.blocks.splice(Math.min(index, d.blocks.length), 0, block);
			}),
		);
	};

	const quick = (m: number) => {
		grid.querySelector('.pl-quick')?.remove();
		const form = document.createElement('form');
		form.className = 'pl-quick';
		form.style.top = top(m);
		form.innerHTML = '<input aria-label="Quick block text" placeholder="Write a block, Enter to add" maxlength="140" autocomplete="off">';
		grid.appendChild(form);
		const input = $<HTMLInputElement>('input', form);
		input.focus();
		const close = () => {
			form.remove();
			$(`[data-fk="slot:${m}"]`, grid).focus();
		};
		form.addEventListener('submit', (e) => {
			e.preventDefault();
			const text = input.value.trim();
			form.remove();
			if (text)
				store.update((d) => {
					const startMin = findFreeStart(d.blocks, m, SLOT);
					d.blocks.push({ id: uid(), text, startMin, durMin: SLOT, updatedAt: Date.now() });
				});
			$(`[data-fk="slot:${m}"]`, grid).focus();
		});
		input.addEventListener('keydown', (e) => e.key === 'Escape' && close());
		input.addEventListener('blur', () => setTimeout(() => form.isConnected && form.remove(), 150));
	};

	// ----- clicks
	root.addEventListener('click', (e) => {
		const t = e.target as HTMLElement;
		const suggest = t.closest<HTMLElement>('[data-sug]');
		if (suggest?.dataset.sug) return placeSuggestion(suggest.dataset.sug);
		const tagBtn = t.closest<HTMLElement>('[data-tag]');
		if (tagBtn?.dataset.tag) return cycleTag(tagBtn.dataset.tag);
		const pick = t.closest<HTMLElement>('[data-pick]');
		if (pick?.dataset.pick) {
			selected = selected === pick.dataset.pick ? null : pick.dataset.pick;
			render(store.get());
			if (selected) toast('Now click a time on the day');
			return;
		}
		const btn = t.closest<HTMLElement>('[data-ok],[data-sh],[data-lo],[data-rm]');
		if (btn) {
			const { ok, sh, lo, rm } = btn.dataset;
			if (ok) toggleDone(ok);
			else if (sh) resize(sh, -SLOT);
			else if (lo) resize(lo, SLOT);
			else if (rm) remove(rm);
			return;
		}
		const slot = t.closest<HTMLElement>('.pl-slot');
		if (!slot) return;
		const m = Number(slot.dataset.m);
		if (selected) place(selected, m);
		else quick(m);
	});
	$('#pl-buffer').addEventListener('change', (e) =>
		store.update((d) => {
			d.prefs.buffer = (e.target as HTMLInputElement).checked;
		}),
	);
	document.addEventListener('keydown', (e) => {
		if (e.key === 'Escape' && selected && !(e.target instanceof HTMLInputElement)) {
			selected = null;
			render(store.get());
		}
	});

	// ----- keyboard: roving slots, arrows on blocks
	grid.addEventListener('keydown', (e) => {
		const t = e.target as HTMLElement;
		const up = e.key === 'ArrowUp';
		const down = e.key === 'ArrowDown';
		const blk = t.closest<HTMLElement>('.pl-blk');
		if (blk && t === blk && (up || down)) {
			e.preventDefault();
			const id = blk.dataset.bid ?? '';
			const b = store.get().blocks.find((x) => x.id === id);
			if (!b) return;
			if (e.shiftKey) resize(id, down ? SLOT : -SLOT);
			else moveTo(id, b.startMin + (down ? SLOT : -SLOT), false);
			return;
		}
		if (!t.classList.contains('pl-slot')) return;
		const steps: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, PageUp: -4, PageDown: 4 };
		let i = (Number(t.dataset.m) - DAY_START) / SLOT;
		if (e.key in steps) i += steps[e.key] as number;
		else if (e.key === 'Home') i = 0;
		else if (e.key === 'End') i = SLOTS - 1;
		else return;
		e.preventDefault();
		i = Math.min(SLOTS - 1, Math.max(0, i));
		const next = grid.querySelectorAll<HTMLElement>('.pl-slot')[i];
		if (!next) return;
		grid.querySelectorAll('.pl-slot').forEach((s) => s.setAttribute('tabindex', '-1'));
		next.setAttribute('tabindex', '0');
		rover = Number(next.dataset.m);
		next.focus();
	});

	// ----- touch: drag a block by its grip (iOS has no HTML5 drag and drop for touch)
	// shortcut: the page cannot auto-scroll while dragging, so a block moves at most one screen per drag; drag again for more.
	grid.addEventListener('pointerdown', (e) => {
		const grip = (e.target as HTMLElement).closest<HTMLElement>('.pl-grip');
		const blk = grip?.closest<HTMLElement>('.pl-blk');
		const b = store.get().blocks.find((x) => x.id === blk?.dataset.bid);
		const slot = grid.querySelector('.pl-slot');
		if (!grip || !blk || !b || !slot) return;
		e.preventDefault();
		const slotH = slot.getBoundingClientRect().height;
		const y0 = e.clientY;
		let steps = 0;
		grip.setPointerCapture(e.pointerId);
		blk.draggable = false; // otherwise the browser starts its own drag and cancels this one
		blk.classList.add('lift');
		const onMove = (ev: PointerEvent) => {
			const want = Math.min(Math.max(b.startMin + Math.round((ev.clientY - y0) / slotH) * SLOT, DAY_START), DAY_END - b.durMin);
			steps = (want - b.startMin) / SLOT;
			blk.style.transform = `translateY(${steps * slotH}px)`;
		};
		const onEnd = (ev: PointerEvent) => {
			grip.removeEventListener('pointermove', onMove);
			grip.removeEventListener('pointerup', onEnd);
			grip.removeEventListener('pointercancel', onEnd);
			blk.classList.remove('lift');
			blk.draggable = true;
			blk.style.transform = '';
			if (ev.type === 'pointerup' && steps) moveTo(b.id, b.startMin + steps * SLOT, true);
		};
		grip.addEventListener('pointermove', onMove);
		grip.addEventListener('pointerup', onEnd);
		grip.addEventListener('pointercancel', onEnd);
	});

	// ----- drag a task or a block onto the day
	const slotAt = (e: DragEvent): HTMLElement | null => {
		const slots = grid.querySelectorAll<HTMLElement>('.pl-slot');
		const first = slots[0];
		if (!first) return null;
		const rect = grid.getBoundingClientRect();
		const i = Math.floor((e.clientY - rect.top) / first.getBoundingClientRect().height);
		return slots[Math.min(SLOTS - 1, Math.max(0, i))] ?? null;
	};
	const clearOver = () => grid.querySelectorAll('.over').forEach((n) => n.classList.remove('over'));
	root.addEventListener('dragstart', (e) => {
		const t = e.target as HTMLElement;
		const id = t.closest<HTMLElement>('[data-bid]')?.dataset.bid ?? t.closest<HTMLElement>('.pl-pick')?.dataset.id;
		const kind = t.closest('[data-bid]') ? 'b' : 't';
		if (!id || !e.dataTransfer) return;
		e.dataTransfer.setData('text/plain', `${kind}:${id}`);
		e.dataTransfer.effectAllowed = 'move';
	});
	grid.addEventListener('dragover', (e) => {
		e.preventDefault();
		clearOver();
		slotAt(e)?.classList.add('over');
	});
	grid.addEventListener('dragleave', (e) => {
		if (!grid.contains(e.relatedTarget as Node | null)) clearOver();
	});
	grid.addEventListener('drop', (e) => {
		e.preventDefault();
		clearOver();
		const slot = slotAt(e);
		const [kind, id] = (e.dataTransfer?.getData('text/plain') ?? '').split(':');
		if (!slot || !id) return;
		const m = Number(slot.dataset.m);
		if (kind === 't') place(id, m);
		else if (kind === 'b') moveTo(id, m, true);
	});

	store.subscribe(render);
	render(store.get());
	return { refreshNow };
}
