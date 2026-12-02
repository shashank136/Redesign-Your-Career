// First-visit guide of the public planner: three steps, each pointing at the part of the page it talks about.
// Shown once automatically (the choice is remembered in localStorage), and again from the "?" button.
import { $ } from './ui';

export const GUIDE_KEY = 'mindtrail.planner.guide.v1';

export interface Box {
	left: number;
	top: number;
	width: number;
	height: number;
}

/**
 * Where the card goes: below the highlighted part, or above it when there is no room, kept inside the screen.
 * `arrow` is how far from the card's left edge the arrow points.
 */
export function placeCard(anchor: Box, card: { w: number; h: number }, vp: { w: number; h: number }, gap = 18, margin = 16) {
	const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
	const centre = anchor.left + anchor.width / 2;
	const x = clamp(centre - card.w / 2, margin, Math.max(margin, vp.w - margin - card.w));
	const below = anchor.top + anchor.height + gap;
	const above = anchor.top - gap - card.h;
	const side: 'below' | 'above' = below + card.h <= vp.h - margin || above < margin ? 'below' : 'above';
	const y = side === 'below' ? Math.min(below, Math.max(margin, vp.h - margin - card.h)) : above;
	return { x, y, side, arrow: clamp(centre - x, 24, card.w - 24) };
}

interface Step {
	title: string;
	text: string;
	/** The part of the page to light up. */
	anchor: () => HTMLElement | null;
}

const STEPS: Step[] = [
	{
		title: 'Write a task',
		text: 'Type into the box it belongs in and press Enter. Add ~45m for how long it takes.',
		anchor: () => document.querySelector<HTMLElement>('.pl-q[data-q="do"]'),
	},
	{
		title: 'Pick three',
		text: 'Star the three that matter today. They appear at the top.',
		anchor: () => document.querySelector<HTMLElement>('.pl-t [data-act="star"]') ?? document.querySelector<HTMLElement>('#pl-top3'),
	},
	{
		title: 'Block the day',
		text: 'Switch here and drag your starred tasks onto the timeline.',
		anchor: () => document.querySelector<HTMLElement>('.pl-tabs a[href="#timeblock"]'),
	},
];

const seen = (): boolean => {
	try {
		return localStorage.getItem(GUIDE_KEY) === 'done';
	} catch {
		return false;
	}
};
const remember = (): void => {
	try {
		localStorage.setItem(GUIDE_KEY, 'done');
	} catch {
		/* the guide simply shows again next time */
	}
};

export function initGuide(): void {
	const guide = $('#pl-guide');
	const dim = $('#pl-dim');
	const help = $('#pl-guide-btn');
	const stepEl = $('.pl-g-step', guide);
	const titleEl = $('.pl-g-title', guide);
	const textEl = $('.pl-g-text', guide);
	const dots = [...guide.querySelectorAll<HTMLElement>('.pl-g-dots i')];
	const skip = $<HTMLButtonElement>('.pl-g-skip', guide);
	const next = $<HTMLButtonElement>('.pl-g-next', guide);
	let step = -1;
	let lifted: HTMLElement | null = null;
	let queued = false;

	const place = () => {
		queued = false;
		const target = lifted;
		if (step < 0 || !target) return;
		const r = target.getBoundingClientRect();
		const phone = matchMedia('(max-width: 760px)').matches;
		guide.classList.toggle('dock', phone);
		if (phone) {
			guide.style.removeProperty('left');
			guide.style.removeProperty('top');
			return;
		}
		const g = placeCard({ left: r.left, top: r.top, width: r.width, height: r.height }, { w: guide.offsetWidth, h: guide.offsetHeight }, { w: innerWidth, h: innerHeight });
		guide.style.left = `${g.x}px`;
		guide.style.top = `${g.y}px`;
		guide.dataset.side = g.side;
		guide.style.setProperty('--arrow', `${g.arrow}px`);
	};
	const queue = () => {
		if (!queued) {
			queued = true;
			requestAnimationFrame(place);
		}
	};

	/** Brings the lit part into view, clear of the card docked at the bottom on a phone. */
	const reveal = (el: HTMLElement) => {
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
	};

	const show = (n: number) => {
		step = n;
		const s = STEPS[n]!;
		lifted?.classList.remove('pl-lift');
		lifted = s.anchor();
		lifted?.classList.add('pl-lift');
		guide.setAttribute('aria-label', `Quick guide, step ${n + 1} of ${STEPS.length}`);
		stepEl.textContent = `Quick guide · step ${n + 1} of ${STEPS.length}`;
		titleEl.textContent = s.title;
		textEl.textContent = s.text;
		dots.forEach((d, i) => d.classList.toggle('on', i === n));
		next.textContent = n === STEPS.length - 1 ? 'Done' : 'Next →';
		if (lifted) reveal(lifted);
		queue();
	};

	const end = () => {
		step = -1;
		remember();
		lifted?.classList.remove('pl-lift');
		lifted = null;
		guide.hidden = true;
		dim.hidden = true;
		document.removeEventListener('keydown', onKey, true);
		removeEventListener('resize', queue);
		removeEventListener('scroll', queue);
		removeEventListener('hashchange', onHash);
		help.focus();
	};

	function onHash() {
		if (step >= 0) show(step);
	}
	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			end();
		} else if (e.key === 'Tab') {
			// keep focus inside the card
			const [first, last] = [skip, next];
			if (!guide.contains(document.activeElement)) {
				e.preventDefault();
				next.focus();
			} else if (e.shiftKey && document.activeElement === first) {
				e.preventDefault();
				last.focus();
			} else if (!e.shiftKey && document.activeElement === last) {
				e.preventDefault();
				first.focus();
			}
		}
	}

	const start = () => {
		if (step >= 0) return;
		// the steps point into the matrix, so make sure that view is the one showing
		if (document.getElementById('v-prioritize')?.hidden) location.hash = '#prioritize';
		dim.hidden = false;
		guide.hidden = false;
		show(0);
		guide.focus();
		document.addEventListener('keydown', onKey, true);
		addEventListener('resize', queue, { passive: true });
		addEventListener('scroll', queue, { passive: true });
		addEventListener('hashchange', onHash);
	};

	skip.addEventListener('click', end);
	next.addEventListener('click', () => (step >= STEPS.length - 1 ? end() : show(step + 1)));
	help.addEventListener('click', start);
	if (!seen()) start();
}
