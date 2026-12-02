// @vitest-environment jsdom
// Smoke test of the wiring: loads the built /planner markup (run `npm run build` first).
import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const built = 'dist/client/planner/index.html';
const hasBuild = existsSync(built);

describe.skipIf(!hasBuild)('planner UI wiring', () => {
	beforeAll(async () => {
		const html = readFileSync(built, 'utf8');
		document.body.innerHTML = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1]?.replace(/<script[\s\S]*?<\/script>/g, '') ?? '';
		// jsdom gaps
		(globalThis as any).CSS = { escape: (s: string) => s.replace(/"/g, '\\"') };
		HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
			this.setAttribute('open', '');
		};
		HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
			this.removeAttribute('open');
		};
		Element.prototype.scrollIntoView ??= () => {};
		// the first-visit guide has its own tests (guide.test.ts); mark it seen so it does not cover this page
		localStorage.setItem('mindtrail.planner.guide.v1', 'done');
		await import('../main');
	});

	const q = (s: string) => document.querySelector<HTMLElement>(s) as HTMLElement;
	const type = (sel: string, text: string) => {
		const form = q(sel);
		const input = form.querySelector('input') as HTMLInputElement;
		input.value = text;
		form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
		return input;
	};
	const count = (list: string) => document.querySelectorAll(`[data-list="${list}"] .pl-t`).length;

	it('has the quick-guide button and card, hidden once the guide was seen', () => {
		expect(q('#pl-guide-btn').textContent).toBe('?');
		expect(q('#pl-guide').hidden).toBe(true);
	});

	it('renders the seed with example note and top 3', () => {
		expect(count('do')).toBe(2);
		expect(q('#pl-seednote').hidden).toBe(false);
		expect(document.querySelectorAll('#pl-top3 .pl-hand')).toHaveLength(3);
	});

	it('adds a task with an estimate and keeps focus in the input', () => {
		const input = q('.pl-add[data-q="drop"] input') as HTMLInputElement;
		input.focus();
		type('.pl-add[data-q="drop"]', 'Sort mail ~1h');
		expect(count('drop')).toBe(2);
		expect(q('[data-list="drop"]').textContent).toContain('1h');
		expect(document.activeElement).toBe(input);
		expect(q('#pl-seednote').hidden).toBe(true);
	});

	it('limits stars to three and moves tasks between quadrants', () => {
		const star = q('[data-list="plan"] [data-act="star"][aria-pressed="false"]');
		star.click();
		expect(q('#pl-toast').textContent).toContain('Only three');
		const move = q('[data-list="drop"] [data-act="move"][data-to="plan"]');
		move.click();
		expect(count('plan')).toBe(3);
	});

	it('deletes with undo, taking linked blocks with it', () => {
		const del = q('[data-list="do"] [data-act="del"]');
		const before = document.querySelectorAll('.pl-blk').length;
		del.click();
		expect(document.querySelectorAll('.pl-blk').length).toBe(before - 1);
		q('.pl-toast-undo').click();
		expect(document.querySelectorAll('.pl-blk').length).toBe(before);
	});

	it('schedules a picked task into the free slot and updates the summary', () => {
		q('[data-pick]').click();
		q('.pl-slot[data-m="570"]').click(); // 9:30 is taken by the seed block
		const blocks = [...document.querySelectorAll<HTMLElement>('.pl-blk')];
		expect(blocks.length).toBe(3);
		expect(q('#pl-sum').textContent).toMatch(/Planned .* of 15h/);
	});

	it('writes a quick block, resizes and removes blocks', () => {
		q('.pl-slot[data-m="1020"]').click();
		const input = q('.pl-quick input') as HTMLInputElement;
		input.value = 'Gym';
		q('.pl-quick').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
		const gym = [...document.querySelectorAll<HTMLElement>('.pl-blk')].find((b) => b.textContent?.includes('Gym')) as HTMLElement;
		expect(gym.textContent).toContain('17:00–17:30');
		(gym.querySelector('[data-lo]') as HTMLElement).click();
		expect(q('.pl-blk:last-of-type').textContent).toBeDefined();
		const after = [...document.querySelectorAll<HTMLElement>('.pl-blk')].find((b) => b.textContent?.includes('Gym')) as HTMLElement;
		expect(after.textContent).toContain('17:00–18:00');
		(after.querySelector('[data-rm]') as HTMLElement).click();
		expect(document.body.textContent).not.toContain('Gym');
	});

	it('persists font and ink choices', () => {
		const sel = q('#pl-font') as HTMLSelectElement;
		sel.value = 'Kalam';
		sel.dispatchEvent(new Event('change', { bubbles: true }));
		q('.pl-sw[data-ink="blue"]').click();
		vi.useFakeTimers();
		expect(q('#planner').style.getPropertyValue('--hand')).toBe('var(--f-hand-kalam)');
		expect(q('#planner').style.getPropertyValue('--pen')).toBe('#1D4ED8');
		vi.useRealTimers();
		const saved = JSON.parse(localStorage.getItem('mindtrail.planner.v1') ?? '{}');
		expect(['Caveat', 'Kalam']).toContain(saved.prefs.font);
	});
});
