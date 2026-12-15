// The Defog page, shared by /defog/ (pages kept in this browser) and /me/defog/ (also synced, see me.ts): the date bar,
// the page itself with auto-save, the plan-tomorrow nudge and delete. The text never leaves this file except into the
// store (and, for the signed-in owner, the sync calls in me.ts).
import { $ } from '../planner/ui';
import { STORAGE_KEY, addDays, isDay, localDay, longDate, shortDate, type DefogStore } from './pages';

const SAVE_DELAY_MS = 500;

export interface DefogPage {
	/** The day shown. It stays put past midnight; only the visitor moves it. */
	readonly day: string;
	/** Show a day. Days after today (and anything that isn't a day) open today instead. */
	go(day: string): void;
	/** Save what's typed now instead of waiting for the pause. */
	save(): void;
	/** Redraw everything around the text (after a sync changed the store). */
	refresh(): void;
	/** Fit the page's height to its text again (after its type size changed). */
	fit(): void;
	onSaved(fn: (day: string) => void): void;
	onRender(fn: () => void): void;
}

export const today = () => localDay(new Date());

export function startDefog(store: DefogStore, opts: { planHref?: (tomorrow: string) => string } = {}): DefogPage {
	const text = $<HTMLTextAreaElement>('#df-text');
	const prev = $<HTMLButtonElement>('#df-prev');
	const next = $<HTMLButtonElement>('#df-next');
	const date = $<HTMLButtonElement>('#df-date');
	const nudge = $('#df-nudge');
	const plan = $<HTMLAnchorElement>('#df-plan');
	const notice = $('#df-notice');
	const del = $<HTMLButtonElement>('#df-delete');
	const delDlg = $<HTMLDialogElement>('#df-dlg-delete');

	/** Fit the page to its text in whole ruled lines (32px, 38px in focus mode), never shorter than the stylesheet's
	 *  minimum height. */
	const fit = () => {
		const line = parseFloat(getComputedStyle(text).lineHeight) || 32;
		text.style.height = 'auto';
		text.style.height = `${Math.ceil(text.scrollHeight / line) * line}px`;
	};

	let day = today();
	let dirty = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const saved: Array<(day: string) => void> = [];
	const rendered: Array<() => void> = [];

	function render() {
		const now = today();
		if (day > now) day = now; // a hand-edited clock or state can't leave a future day open
		const before = addDays(day, -1);
		const after = addDays(day, 1);
		prev.textContent = `← ${shortDate(before)}`;
		prev.setAttribute('aria-label', `Previous day, ${longDate(before)}`);
		next.disabled = after > now;
		next.textContent = after > now ? 'Tomorrow →' : `${shortDate(after)} →`;
		next.setAttribute('aria-label', after > now ? 'Next day (tomorrow can’t be opened yet)' : `Next day, ${longDate(after)}`);
		const caret = document.createElement('span');
		caret.className = 'df-caret';
		caret.setAttribute('aria-hidden', 'true');
		caret.textContent = '▾';
		date.replaceChildren(longDate(day, day.slice(0, 4) !== now.slice(0, 4)), ' ', caret);
		date.setAttribute('aria-label', `${day === now ? 'Today, ' : ''}${longDate(day, true)}. Jump to a day`);
		const hasPage = !!store.page(day);
		nudge.hidden = !(hasPage && day === now);
		if (opts.planHref) plan.href = opts.planHref(after);
		del.hidden = !hasPage;
		notice.hidden = store.persistent;
		rendered.forEach((fn) => fn());
	}

	function save() {
		clearTimeout(timer);
		if (!dirty) return;
		dirty = false;
		store.set(day, text.value);
		render();
		saved.forEach((fn) => fn(day));
	}

	function go(to: string) {
		save();
		day = isDay(to) && to <= today() ? to : today();
		text.value = store.text(day);
		fit();
		render();
	}

	text.addEventListener('input', () => {
		fit();
		dirty = true;
		clearTimeout(timer);
		timer = setTimeout(save, SAVE_DELAY_MS);
	});
	text.addEventListener('blur', save);
	addEventListener('pagehide', save);
	document.addEventListener('visibilitychange', () => (document.hidden ? save() : render()));
	setInterval(render, 60_000); // after midnight "next day" opens up; the page shown doesn't change
	addEventListener('storage', (e) => {
		if ((e.key === null || e.key === STORAGE_KEY) && store.reload() && !dirty) text.value = store.text(day);
		fit();
		render();
	});

	prev.addEventListener('click', () => go(addDays(day, -1)));
	next.addEventListener('click', () => go(addDays(day, 1)));

	del.addEventListener('click', () => {
		$('#df-delete-q').textContent = `Delete the page for ${longDate(day)}? This can't be undone.`;
		delDlg.showModal();
	});
	$('#df-delete-no').addEventListener('click', () => delDlg.close());
	$('#df-delete-yes').addEventListener('click', () => {
		text.value = '';
		fit();
		dirty = true;
		save();
		delDlg.close();
		text.focus();
	});

	addEventListener('resize', fit); // a narrower page wraps into more lines
	void document.fonts?.ready.then(fit); // the web font can wrap lines differently from the fallback
	go(day);
	return {
		get day() {
			return day;
		},
		go,
		save,
		refresh() {
			if (!dirty) text.value = store.text(day);
			fit();
			render();
		},
		fit,
		onSaved: (fn) => void saved.push(fn),
		onRender: (fn) => void rendered.push(fn),
	};
}
