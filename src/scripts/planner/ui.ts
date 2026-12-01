export function $<T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T {
	const el = root.querySelector<T>(sel);
	if (!el) throw new Error(`planner: missing ${sel}`);
	return el;
}

export const esc = (s: string): string =>
	s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Re-render without losing keyboard focus: the focused element's data-fk is looked up again
 * afterwards, trying shorter keys ("star:ID:x" -> "star:ID") if the exact one is gone.
 */
export function keepFocus(render: () => void): void {
	const active = document.activeElement;
	let key = active instanceof HTMLElement ? (active.dataset.fk ?? '') : '';
	render();
	while (key) {
		const next = document.querySelector<HTMLElement>(`[data-fk="${CSS.escape(key)}"]`);
		if (next) return void next.focus();
		const cut = key.lastIndexOf(':');
		key = cut > 0 ? key.slice(0, cut) : '';
	}
}

let toastEl: HTMLElement | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let toastUndo: (() => void) | undefined;

/** Polite status message; with `undo` it stays 5 s and Ctrl/Cmd+Z also triggers it. */
export function toast(message: string, undo?: () => void): void {
	toastEl ??= $('#pl-toast');
	const msg = $('.pl-toast-msg', toastEl);
	const btn = $<HTMLButtonElement>('.pl-toast-undo', toastEl);
	msg.textContent = message;
	toastUndo = undo;
	btn.hidden = !undo;
	toastEl.classList.add('on');
	clearTimeout(toastTimer);
	toastTimer = setTimeout(hideToast, undo ? 5000 : 2500);
}

function hideToast(): void {
	toastEl?.classList.remove('on');
	toastUndo = undefined;
}

export function initToast(): void {
	toastEl = $('#pl-toast');
	$('.pl-toast-undo', toastEl).addEventListener('click', () => {
		const run = toastUndo;
		hideToast();
		run?.();
	});
	document.addEventListener('keydown', (e) => {
		const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
		if (toastUndo && !typing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
			e.preventDefault();
			const run = toastUndo;
			hideToast();
			run?.();
		}
	});
}
