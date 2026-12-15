// Focus mode ("clean sheet"): one class on <body> (.defog-focus) and defog.css does the rest. The same textarea stays in
// place, so the text, the caret and auto-save carry on untouched. Not remembered: every visit opens in the normal view.
// On with the Focus button or F (outside a text field), off with Exit focus or Esc.
import { $ } from '../planner/ui';
import type { DefogPage } from './app';
import { longDate, shortDate } from './pages';

const CLASS = 'defog-focus';
const ANNOUNCE_MS = 2000;

const isField = (el: EventTarget | null) =>
	el instanceof Element && !!el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');

export const wordCount = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);

export function initFocus(page: DefogPage): void {
	const text = $<HTMLTextAreaElement>('#df-text');
	const on = $<HTMLButtonElement>('#df-focus');
	const date = $('#df-fbar-date');
	const short = $('#df-fbar-short');
	const barStatus = $('#df-fbar-status');
	const status = $('#df-status');

	// The save status is the page's status line, its first part ("Saved", "Saved on this device"); the same line also
	// announces the switch for a moment, then gets back what it said.
	let announcing = '';
	let kept: Node[] = [...status.childNodes];
	const saveText = () => (kept.map((n) => n.textContent).join('').split(' · ')[0] ?? '').replace(/ as you type$/, '').trim();
	const showStatus = () => {
		const n = wordCount(text.value);
		barStatus.textContent = `${saveText()} · ${n.toLocaleString('en-US')} ${n === 1 ? 'word' : 'words'}`;
	};
	new MutationObserver(() => {
		if (status.textContent === announcing) return;
		announcing = '';
		kept = [...status.childNodes];
		showStatus();
	}).observe(status, { childList: true, characterData: true, subtree: true });
	let restore: ReturnType<typeof setTimeout> | undefined;
	const announce = (msg: string) => {
		clearTimeout(restore);
		announcing = msg;
		status.textContent = msg;
		restore = setTimeout(() => {
			if (status.textContent === announcing) status.replaceChildren(...kept);
		}, ANNOUNCE_MS);
	};

	const showDate = () => {
		date.textContent = longDate(page.day);
		short.textContent = shortDate(page.day);
	};
	const isOn = () => document.body.classList.contains(CLASS);

	function set(focus: boolean) {
		if (focus === isOn()) return;
		const { selectionStart, selectionEnd, selectionDirection } = text;
		showDate();
		showStatus();
		document.body.classList.toggle(CLASS, focus);
		on.setAttribute('aria-pressed', String(focus));
		page.fit();
		text.focus({ preventScroll: true });
		text.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
		announce(focus ? 'Focus mode on' : 'Focus mode off');
	}

	on.addEventListener('click', () => set(true));
	$('#df-focus-exit').addEventListener('click', () => set(false));
	addEventListener('keydown', (e) => {
		if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
		if (document.querySelector('dialog[open]')) return; // Esc closes the dialog; F belongs to it
		if (e.key === 'Escape' && isOn()) {
			e.preventDefault();
			set(false);
		} else if ((e.key === 'f' || e.key === 'F') && !e.repeat && !isOn() && !isField(e.target)) {
			e.preventDefault();
			set(true);
		}
	});
	text.addEventListener('input', showStatus);
	page.onRender(() => {
		showDate();
		showStatus();
	});
}
