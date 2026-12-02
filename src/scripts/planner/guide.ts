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

const overlaps = (a: Box, b: Box): number =>
	Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
	Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));

/**
 * Where the card goes. It never covers `avoid` (the highlighted part and the row it sits in): below it if that fits,
 * else to its right, else above it. `arrow` is how far along the card's edge the arrow points at `anchor`: from the left
 * edge for below/above, from the top edge for right. If nothing fits, the position that covers `avoid` least is used.
 */
export function placeCard(anchor: Box, avoid: Box, card: { w: number; h: number }, vp: { w: number; h: number }, gap = 18, margin = 16) {
	const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
	const cx = anchor.left + anchor.width / 2;
	const cy = anchor.top + anchor.height / 2;
	const x = clamp(cx - card.w / 2, margin, Math.max(margin, vp.w - margin - card.w));
	const y = clamp(cy - card.h / 2, margin, Math.max(margin, vp.h - margin - card.h));
	const options = [
		{ side: 'below' as const, x, y: avoid.top + avoid.height + gap, fits: avoid.top + avoid.height + gap + card.h <= vp.h - margin, arrow: clamp(cx - x, 24, card.w - 24) },
		{ side: 'right' as const, x: avoid.left + avoid.width + gap, y, fits: avoid.left + avoid.width + gap + card.w <= vp.w - margin, arrow: clamp(cy - y, 24, card.h - 24) },
		{ side: 'above' as const, x, y: avoid.top - gap - card.h, fits: avoid.top - gap - card.h >= margin, arrow: clamp(cx - x, 24, card.w - 24) },
	];
	const onScreen = <T extends { y: number }>(o: T): T => ({ ...o, y: clamp(o.y, margin, Math.max(margin, vp.h - margin - card.h)) });
	return (
		options.find((o) => o.fits) ??
		options.map(onScreen).reduce((best, o) => (overlaps({ left: o.x, top: o.y, width: card.w, height: card.h }, avoid) < overlaps({ left: best.x, top: best.y, width: card.w, height: card.h }, avoid) ? o : best))
	);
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
		anchor: () => document.querySelector<HTMLElement>('.pl-add[data-q="do"]'),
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
		const phone = matchMedia('(max-width: 767px)').matches;
		guide.classList.toggle('dock', phone);
		if (phone) {
			guide.style.removeProperty('left');
			guide.style.removeProperty('top');
			return;
		}
		// keep clear of the whole task row when the lit part is something inside it (the star)
		const row = target.closest<HTMLElement>('.pl-t')?.getBoundingClientRect() ?? r;
		const box = (b: DOMRect): Box => ({ left: b.left, top: b.top, width: b.width, height: b.height });
		const g = placeCard(box(r), box(row), { w: guide.offsetWidth, h: guide.offsetHeight }, { w: innerWidth, h: innerHeight });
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
