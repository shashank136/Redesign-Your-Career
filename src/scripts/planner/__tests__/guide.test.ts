// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { GUIDE_KEY, initGuide, placeCard } from '../guide';

const vp = { w: 1000, h: 800 };
const card = { w: 340, h: 200 };

describe('placeCard', () => {
	it('goes below the anchor when there is room', () => {
		const p = placeCard({ left: 100, top: 100, width: 200, height: 50 }, card, vp);
		expect(p.side).toBe('below');
		expect(p.y).toBe(168);
	});
	it('goes above when the anchor is near the bottom', () => {
		const p = placeCard({ left: 100, top: 700, width: 200, height: 50 }, card, vp);
		expect(p.side).toBe('above');
		expect(p.y).toBe(482);
	});
	it('stays inside the screen sideways and points the arrow at the anchor', () => {
		const p = placeCard({ left: 950, top: 100, width: 40, height: 40 }, card, vp);
		expect(p.x).toBe(644);
		expect(p.arrow).toBe(card.w - 24);
	});
});

const fixture = `
<div id="v-prioritize"><section class="pl-q" data-q="do"><div class="pl-t"><button data-act="star">☆</button></div></section><div id="pl-top3"></div></div>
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

describe('first-visit guide', () => {
	it('shows by itself on the first visit, labelled with the step, and lights up the "Do now" box', () => {
		initGuide();
		expect(guide().hidden).toBe(false);
		expect(document.getElementById('pl-dim')!.hidden).toBe(false);
		expect(guide().getAttribute('aria-label')).toBe('Quick guide, step 1 of 3');
		expect(document.querySelector('.pl-q')!.classList.contains('pl-lift')).toBe(true);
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
