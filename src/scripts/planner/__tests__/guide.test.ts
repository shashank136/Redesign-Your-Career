// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { GUIDE_KEY, initGuide, placeCard, type Box } from '../guide';

const vp = { w: 1000, h: 800 };
const card = { w: 340, h: 200 };

const touches = (a: { x: number; y: number }, b: Box) =>
	a.x < b.left + b.width && a.x + card.w > b.left && a.y < b.top + b.height && a.y + card.h > b.top;

describe('placeCard', () => {
	const row = (top: number): Box => ({ left: 60, top, width: 670, height: 38 });
	const star = (top: number): Box => ({ left: 70, top, width: 36, height: 36 });

	it('goes below the row when there is room, and leaves the row uncovered', () => {
		const p = placeCard(star(100), row(100), card, vp);
		expect(p.side).toBe('below');
		expect(p.y).toBe(156);
		expect(touches(p, row(100))).toBe(false);
	});
	it('goes to the right of the row when there is no room below', () => {
		const narrow: Box = { left: 60, top: 650, width: 400, height: 38 };
		const p = placeCard(star(650), narrow, card, vp);
		expect(p.side).toBe('right');
		expect(p.x).toBe(478);
		expect(touches(p, narrow)).toBe(false);
	});
	it('goes above when neither below nor right has room', () => {
		const wide: Box = { left: 20, top: 650, width: 960, height: 38 };
		const p = placeCard({ left: 30, top: 650, width: 36, height: 36 }, wide, card, vp);
		expect(p.side).toBe('above');
		expect(touches(p, wide)).toBe(false);
	});
	it('stays inside the screen sideways and points the arrow at the anchor', () => {
		const p = placeCard({ left: 950, top: 100, width: 40, height: 40 }, { left: 950, top: 100, width: 40, height: 40 }, card, vp);
		expect(p.x).toBe(644);
		expect(p.arrow).toBe(card.w - 24);
	});
	it('never covers the highlighted row, wherever it is on the screen', () => {
		for (const top of [40, 200, 420, 560, 640, 700]) {
			const p = placeCard(star(top), row(top), card, vp);
			expect(touches(p, row(top))).toBe(false);
		}
	});
});

const fixture = `
<div id="v-prioritize"><section class="pl-q" data-q="do"><form class="pl-add" data-q="do"></form><div class="pl-t"><button data-act="star">☆</button></div></section><div id="pl-top3"></div></div>
<nav class="pl-tabs"><a href="#prioritize">1</a><a href="#timeblock">2</a></nav>
<button id="pl-guide-btn">?</button>
<div id="pl-dim" hidden></div>
<div id="pl-guide" role="dialog" tabindex="-1" hidden>
  <p class="pl-g-step"></p><h2 class="pl-g-title"></h2><p class="pl-g-text"></p>
  <span class="pl-g-dots"><i></i><i></i><i></i></span>
  <button class="pl-g-skip">Skip</button><button class="pl-g-next">Next →</button>
</div>`;

const guide = () => document.getElementById('pl-guide') as HTMLElement;
const key = (k: string, init: KeyboardEventInit = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }));

beforeEach(() => {
	document.body.innerHTML = fixture;
	localStorage.clear();
	(globalThis as any).matchMedia = () => ({ matches: false });
	Element.prototype.scrollIntoView = () => {};
	(globalThis as any).requestAnimationFrame = (cb: () => void) => cb();
});

describe('placeCard for "Pick three": keep the whole Do now box clear', () => {
	const star: Box = { left: 70, top: 410, width: 36, height: 36 };
	const matrix = (w: number): Box => ({ left: 56, top: 360, width: w, height: 640 });
	const doNow = (w: number): Box => ({ left: 56, top: 360, width: w, height: 340 });
	const opts = (w: number) => ({ order: ['right', 'below'] as ('right' | 'below')[], belowOf: matrix(w) });

	it('goes to the right of the Do now box when it fits (1024px wide)', () => {
		const p = placeCard(star, doNow(466), card, { w: 1024, h: 900 }, opts(936));
		expect(p.side).toBe('right');
		expect(p.x).toBe(540);
		expect(p.w).toBe(340);
		expect(touches(p, doNow(466))).toBe(false);
	});
	it('narrows the card to fit beside the box rather than cover it (768px wide)', () => {
		const p = placeCard(star, doNow(340), card, { w: 768, h: 900 }, opts(660));
		expect(p.side).toBe('right');
		expect(p.x).toBe(414);
		expect(p.w).toBe(338);
		expect(p.x + p.w).toBeLessThanOrEqual(768 - 16);
	});
	it('goes below the whole matrix when there is no room beside the box', () => {
		const p = placeCard(star, doNow(400), card, { w: 600, h: 1400 }, opts(500));
		expect(p.side).toBe('below');
		expect(p.y).toBe(360 + 640 + 18);
	});
	it('still stays on screen when neither fits', () => {
		const p = placeCard(star, doNow(400), card, { w: 600, h: 900 }, opts(500));
		expect(p.y).toBeGreaterThanOrEqual(16);
		expect(p.y + card.h).toBeLessThanOrEqual(900 - 16);
	});
});

describe('first-visit guide', () => {
	it('shows by itself on the first visit, labelled with the step, and lights up the "Do now" input', () => {
		initGuide();
		expect(guide().hidden).toBe(false);
		expect(document.getElementById('pl-dim')!.hidden).toBe(false);
		expect(guide().getAttribute('aria-label')).toBe('Quick guide, step 1 of 3');
		expect(document.querySelector('.pl-add')!.classList.contains('pl-lift')).toBe(true);
		expect(document.activeElement).toBe(guide());
	});

	it('Next walks through the three steps and the last one finishes', () => {
		initGuide();
		const next = guide().querySelector<HTMLElement>('.pl-g-next')!;
		next.click();
		expect(guide().getAttribute('aria-label')).toBe('Quick guide, step 2 of 3');
		expect(document.querySelector('[data-act="star"]')!.classList.contains('pl-lift')).toBe(true);
		next.click();
		expect(guide().getAttribute('aria-label')).toBe('Quick guide, step 3 of 3');
		expect(document.querySelector('a[href="#timeblock"]')!.classList.contains('pl-lift')).toBe(true);
		next.click();
		expect(guide().hidden).toBe(true);
		expect(localStorage.getItem(GUIDE_KEY)).toBe('done');
		expect(document.querySelector('.pl-lift')).toBeNull();
	});

	it('Skip and Esc end it, remember that, and return focus to the "?" button', () => {
		initGuide();
		guide().querySelector<HTMLElement>('.pl-g-skip')!.click();
		expect(guide().hidden).toBe(true);
		expect(localStorage.getItem(GUIDE_KEY)).toBe('done');
		expect(document.activeElement).toBe(document.getElementById('pl-guide-btn'));

		document.getElementById('pl-guide-btn')!.click();
		expect(guide().hidden).toBe(false);
		key('Escape');
		expect(guide().hidden).toBe(true);
		expect(document.activeElement).toBe(document.getElementById('pl-guide-btn'));
	});

	it('does not come back by itself after it was finished, but "?" replays it', () => {
		localStorage.setItem(GUIDE_KEY, 'done');
		initGuide();
		expect(guide().hidden).toBe(true);
		document.getElementById('pl-guide-btn')!.click();
		expect(guide().hidden).toBe(false);
		expect(guide().getAttribute('aria-label')).toBe('Quick guide, step 1 of 3');
	});

	it('keeps Tab inside the card', () => {
		initGuide();
		const skip = guide().querySelector<HTMLElement>('.pl-g-skip')!;
		const next = guide().querySelector<HTMLElement>('.pl-g-next')!;
		next.focus();
		key('Tab');
		expect(document.activeElement).toBe(skip);
		key('Tab', { shiftKey: true });
		expect(document.activeElement).toBe(next);
	});
});
