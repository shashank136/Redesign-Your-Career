// @vitest-environment jsdom
// The Game viewer on the-amateurs-mind (run `npm run build` first): renders and steps exactly as before.
import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

const built = 'dist/client/blog/the-amateurs-mind/index.html';

describe.skipIf(!existsSync(built))('Game viewer on The Amateur\'s Mind', () => {
	let fig: HTMLElement;
	beforeAll(async () => {
		const html = readFileSync(built, 'utf8');
		document.body.innerHTML = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1]?.replace(/<script[\s\S]*?<\/script>/g, '') ?? '';
		(await import('../chess-game')).initGames();
		fig = document.querySelector('.chess-game')!;
	});

	const pieces = () => [...fig.querySelectorAll('.pieces use')].map((u) => `${u.getAttribute('href')!.split('#')[1]}@${(u as HTMLElement).dataset.square}`);
	const marks = () => [...fig.querySelectorAll('.marks rect')].map((r) => `${r.getAttribute('class')}:${r.getAttribute('x')},${r.getAttribute('y')}`);
	const status = () => fig.querySelector('[data-role="status"]')!.textContent;
	const go = (name: string) => fig.querySelector<HTMLButtonElement>(`[data-go="${name}"]`)!.click();

	it('shows the controls and starts on the last move', () => {
		expect(fig.querySelector<HTMLElement>('.chess-ui')!.hidden).toBe(false);
		expect(status()).toBe('After 8... d6');
		expect(marks()).toEqual(['mark:135,45', 'mark:135,90']);
		expect(pieces()).toHaveLength(30);
		expect(fig.querySelector('[aria-current="step"]')!.textContent).toBe('d6');
	});

	it('steps to the start, forward one move, and to a move from the list', () => {
		go('start');
		expect(status()).toBe('Start position');
		expect(pieces()).toHaveLength(32);
		expect(marks()).toEqual([]);
		expect(fig.querySelector('[data-go="back"]')!.getAttribute('aria-disabled')).toBe('true');
		go('next');
		expect(status()).toBe('After 1. c4');
		expect(marks()).toEqual(['mark:90,270', 'mark:90,180']);
		expect(pieces()).toContain('wP@c4');
		fig.querySelector<HTMLButtonElement>('[data-step="8"]')!.click();
		expect(status()).toBe('After 4... Bb7');
		expect(fig.querySelector<HTMLElement>('[data-role="desc"]')!.textContent).toContain('Bishops b7, f8');
		go('end');
		expect(status()).toBe('After 8... d6');
		expect(fig.querySelector('[data-go="next"]')!.getAttribute('aria-disabled')).toBe('true');
	});
});
