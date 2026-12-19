// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLICK_WAIT, SILENT_WAIT, token } from '../ai';

type Opts = Record<string, (arg?: string) => void>;
let opts: Opts;
const removed: string[] = [];

beforeEach(() => {
	vi.useFakeTimers();
	removed.length = 0;
	window.turnstile = { render: (_el, o) => ((opts = o as unknown as Opts), 'w1'), remove: (id) => void removed.push(id) };
});
afterEach(() => {
	vi.useRealTimers();
	delete window.turnstile;
});

const settle = async (p: Promise<string>) => p.then((t) => `token:${t}`, (e: Error) => `error:${e.message}`);

describe('Turnstile token', () => {
	it('resolves with the token', async () => {
		const p = settle(token(document.body, 'k'));
		await vi.advanceTimersByTimeAsync(0);
		opts.callback('tok');
		expect(await p).toBe('token:tok');
		expect(removed).toEqual(['w1']);
	});
	it(`gives up after ${SILENT_WAIT / 1000}s when the check hangs, and removes the widget`, async () => {
		const p = settle(token(document.body, 'k'));
		await vi.advanceTimersByTimeAsync(SILENT_WAIT - 1);
		await vi.advanceTimersByTimeAsync(1);
		expect(await p).toBe('error:bot check timed out');
		expect(removed).toEqual(['w1']);
	});
	it('gives up at once on a Turnstile error', async () => {
		const p = settle(token(document.body, 'k'));
		await vi.advanceTimersByTimeAsync(0);
		opts['error-callback']();
		expect(await p).toBe('error:bot check failed');
	});
	it('when Turnstile asks for a click, says so and waits longer for the reader', async () => {
		const ask = vi.fn();
		const p = settle(token(document.body, 'k', ask));
		await vi.advanceTimersByTimeAsync(5_000);
		opts['before-interactive-callback']();
		expect(ask).toHaveBeenCalledOnce();
		await vi.advanceTimersByTimeAsync(SILENT_WAIT); // past the silent limit: still waiting for the click
		opts.callback('clicked');
		expect(await p).toBe('token:clicked');
	});
	it('…but not forever', async () => {
		const p = settle(token(document.body, 'k', () => {}));
		await vi.advanceTimersByTimeAsync(0);
		opts['before-interactive-callback']();
		await vi.advanceTimersByTimeAsync(CLICK_WAIT);
		expect(await p).toBe('error:bot check timed out');
	});
});
