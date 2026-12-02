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

type Side = 'below' | 'right' | 'above';
const MIN_WIDTH = 280;

/**
 * Where the card goes. It never covers `avoid`: it tries each side in `order` (default below, right, above) and takes
 * the first with room. On the right the card narrows (down to 280px) rather than leave the screen. `belowOf` is the area
 * "below" is measured from when that should be bigger than `avoid` (e.g. the whole matrix). `arrow` is how far along the
 * card's edge the arrow points at `anchor`: from the left edge for below/above, from the top edge for right.
 * If nothing fits, the position that covers `avoid` least is used, kept on screen.
 */
export function placeCard(
	anchor: Box,
	avoid: Box,
	card: { w: number; h: number },
	vp: { w: number; h: number },
	opts: { order?: Side[]; belowOf?: Box; gap?: number; margin?: number } = {},
) {
	const { order = ['below', 'right', 'above'], belowOf = avoid, gap = 18, margin = 16 } = opts;
	const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
	const cx = anchor.left + anchor.width / 2;
	const cy = anchor.top + anchor.height / 2;
	const x = clamp(cx - card.w / 2, margin, Math.max(margin, vp.w - margin - card.w));
	const y = clamp(cy - card.h / 2, margin, Math.max(margin, vp.h - margin - card.h));
	const rightX = avoid.left + avoid.width + gap;
	const rightW = Math.min(card.w, vp.w - margin - rightX);
	const build = (side: Side) => {
		if (side === 'below') {
			const top = belowOf.top + belowOf.height + gap;
			return { side, x, y: top, w: card.w, fits: top + card.h <= vp.h - margin, arrow: clamp(cx - x, 24, card.w - 24) };
		}
		if (side === 'right') return { side, x: rightX, y, w: rightW, fits: rightW >= MIN_WIDTH, arrow: clamp(cy - y, 24, card.h - 24) };
		const top = avoid.top - gap - card.h;
		return { side, x, y: top, w: card.w, fits: top >= margin, arrow: clamp(cx - x, 24, card.w - 24) };
	};
	const tried = [...order, ...(['below', 'right', 'above'] as const).filter((sd) => !order.includes(sd))].map(build);
	const onScreen = <T extends { y: number }>(o: T): T => ({ ...o, y: clamp(o.y, margin, Math.max(margin, vp.h - margin - card.h)) });
	const area = (o: { x: number; y: number; w: number }) => overlaps({ left: o.x, top: o.y, width: o.w, height: card.h }, avoid);
	return order.map(build).find((o) => o.fits) ?? tried.map(onScreen).reduce((best, o) => (area(o) < area(best) ? o : best));
}

interface Step {
	title: string;
	text: string;
	/** The part of the page to light up. */
	anchor: () => HTMLElement | null;
	/** The part the card must keep clear of (default: the task row the lit part is in, or the lit part itself). */
	keepClear?: () => HTMLElement | null;
	/** Which sides to try, in order (default below, right, above). */
	order?: Side[];
	/** What "below" is measured from, when that should be bigger than the part kept clear. */
	belowOf?: () => HTMLElement | null;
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
		// the star sits in the Do now list: keep that whole box clear, so every task in it stays readable
		keepClear: () => document.querySelector<HTMLElement>('.pl-q[data-q="do"]'),
		order: ['right', 'below'],
		belowOf: () => document.querySelector<HTMLElement>('.pl-mx'),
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
		const phone = matchMedia('(max-width: 767px)').matches;
		guide.classList.toggle('dock', phone);
		if (phone) {
			['left', 'top', 'width'].forEach((p) => guide.style.removeProperty(p));
			return;
		}
		const def = STEPS[step]!;
		const box = (el: Element | null | undefined): Box | undefined => {
			const b = el?.getBoundingClientRect();
			return b && { left: b.left, top: b.top, width: b.width, height: b.height };
		};
		const anchor = box(target)!;
		const avoid = box(def.keepClear?.() ?? target.closest('.pl-t')) ?? anchor;
		const belowOf = box(def.belowOf?.());
		const compute = () =>
			placeCard(anchor, avoid, { w: guide.offsetWidth, h: guide.offsetHeight }, { w: innerWidth, h: innerHeight }, { order: def.order, belowOf });
		guide.style.removeProperty('width');
		let g = compute();
		if (g.w !== guide.offsetWidth) {
			// narrower than usual so it fits between the lit box and the edge of the screen; its height changes with it
			guide.style.width = `${g.w}px`;
			g = compute();
		}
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
