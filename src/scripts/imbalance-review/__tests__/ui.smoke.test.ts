// @vitest-environment jsdom
// Smoke test of the Imbalance Review wiring on the built article (run `npm run build` first).
// jsdom has no Web Worker, so the engine is a stand-in that answers from a table of evals.
import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { evalsFor, MOCKUP_GAME, READER_GAME_BLACK, READER_MARKS, READER_PVS, SAMISCH_E4, SAMISCH_GAME, SAMISCH_MARKS } from '../../../lib/review/__tests__/fixtures';
import { playLine } from '../../../lib/review/facts';
import { parseGame } from '../../../lib/review/game';
import { ideaFen } from '../../../lib/review/plans';
import type { Eval } from '../../../lib/review/swings';

const built = 'dist/client/blog/the-amateurs-mind/index.html';

const engine = vi.hoisted(() => ({ started: 0, quit: 0, opening: 0, table: new Map<string, unknown>(), lines: new Map<string, string[][]>(), hold: null as null | Promise<void> }));
vi.mock('../engine', () => ({
	GO_OPENING: 'go nodes 100000',
	workerPort: () => ({}),
	startEngine: async (_port: unknown, go?: string) => {
		// the graph's opening pass has its own engine, counted apart from the review's
		const quick = go === 'go nodes 100000';
		if (quick) engine.opening++;
		else engine.started++;
		return {
			evaluate: async (fen: string, signal?: AbortSignal, multipv = 1) => {
				if (engine.hold) await engine.hold;
				signal?.throwIfAborted();
				const lines = multipv > 1 ? engine.lines.get(fen) : undefined;
				return lines ? { ...(engine.table.get(fen) as object), lines } : engine.table.get(fen);
			},
			quit: () => (quick ? 0 : engine.quit++),
		};
	},
}));

function fillTable() {
	const g = parseGame(MOCKUP_GAME);
	if ('error' in g) throw new Error(g.error);
	const evals: Eval[] = evalsFor(g.plies, { 33: 188, 34: 188, 35: 45, 36: 120, 40: 120, 41: -60 }, { 34: ['f3e5', 'd7b5', 'e2b5'], 35: ['e7d7'], 40: ['g2g3', 'a6a5'] });
	[...g.plies.map((p) => p.before), g.plies.at(-1)!.after].forEach((fen, i) => engine.table.set(fen, evals[i]));
	const r = parseGame(READER_GAME_BLACK);
	if ('error' in r) throw new Error(r.error);
	const rEvals = evalsFor(r.plies, READER_MARKS, READER_PVS);
	[...r.plies.map((p) => p.before), r.plies.at(-1)!.after].forEach((fen, i) => engine.table.set(fen, rEvals[i]));
	// before 16...Qf6, with White to move instead: White's idea is to take on d5
	engine.table.set(ideaFen(r.plies[31].before)!, { cp: 120, pv: ['c3d5'] });
}

const tick = () => new Promise((r) => setTimeout(r, 0));
async function until(check: () => boolean) {
	for (let i = 0; i < 200 && !check(); i++) await tick();
}

describe.skipIf(!existsSync(built))('Imbalance Review UI', () => {
	beforeAll(async () => {
		const html = readFileSync(built, 'utf8');
		document.body.innerHTML = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1]?.replace(/<script[\s\S]*?<\/script>/g, '') ?? '';
		fillTable();
		Element.prototype.scrollIntoView = () => {}; // jsdom has no layout
		(await import('../app')).initImbalanceReview();
	});

	const q = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(`.ir ${s}`)!;
	const arrows = () => [...document.querySelectorAll('.ir-figure .arrow')].map((a) => `${a.getAttribute('class')!.replace('arrow arrow--', '')}:${a.getAttribute('data-move')}`);
	const submit = async (pgn: string) => {
		q<HTMLTextAreaElement>('#ir-pgn').value = pgn;
		q<HTMLFormElement>('.ir-input').requestSubmit();
		await until(() => !q<HTMLButtonElement>('.ir-go').disabled);
	};

	it('sits after "Where I\'m still stuck" and before Credits, and loads no engine on page load', () => {
		const heads = [...document.querySelectorAll('.prose h2')].map((h) => h.textContent);
		const i = heads.indexOf('Find the three moments your game turned.');
		expect(heads.slice(i - 1, i + 2)).toEqual(['Where I’m still stuck', 'Find the three moments your game turned.', 'Credits']);
		expect(engine.started).toBe(0);
		expect(q('.ir-results').hidden).toBe(true);
	});

	it('toggles White/Black with aria-pressed', () => {
		q('[data-side="b"]').click();
		expect(q('[data-side="b"]').getAttribute('aria-pressed')).toBe('true');
		expect(q('[data-side="w"]').getAttribute('aria-pressed')).toBe('false');
		q('[data-side="w"]').click();
	});

	it('names the bad move in a broken PGN, without starting the engine', async () => {
		await submit('1. e4 e5 2. Ke3');
		expect(q('.ir-error').hidden).toBe(false);
		expect(q('.ir-error').textContent).toBe('Move 2 (White): "Ke3" isn\'t legal there.');
		expect(engine.started).toBe(0);
	});

	it('finds the turning points and opens card 01 with board, chips, the four steps and the rule', async () => {
		await submit(MOCKUP_GAME);
		expect(engine.started).toBe(1);
		expect(engine.quit).toBe(1);
		expect(q('.ir-error').hidden).toBe(true);
		expect(q('.ir-results').hidden).toBe(false);
		expect(q('[data-role="count"]').textContent).toBe('2 turning points');
		const cards = document.querySelectorAll<HTMLElement>('.ir-card');
		expect(cards).toHaveLength(2);
		const first = cards[0];
		expect(first.querySelector('.ir-row')!.getAttribute('aria-expanded')).toBe('true');
		expect(first.querySelector('[data-role="line"]')!.textContent).toBe('18.Bxd7 · for you: +1.9 → +0.5 · positional');
		expect([...first.querySelectorAll('.ir-chip')].map((c) => c.textContent)).toContain('You · e5 outpost');
		expect([...first.querySelectorAll('.ir-chip')].map((c) => c.textContent)).toContain('Black · bad light bishop');
		expect(first.querySelector('[data-role="better"]')!.textContent).toBe("18.Ne5 was better: it puts a knight on the e5 outpost. The engine's line: 18.Ne5 Bxb5 19.Qxb5.");
		expect(first.querySelector('[data-role="rule"]')!.textContent).toBe("If nothing is forcing, find what's different between the two sides and play a move that uses it."); // step 4, the step it skipped
		// the board is in card 01: arrows for your move (grey) and the engine's (sun, drawn last, on top); the last move (17...Rac8) tinted
		const marks = [...first.querySelectorAll('.ir-figure .marks rect')].map((r) => `${r.getAttribute('class')}:${r.getAttribute('x')},${r.getAttribute('y')}`);
		expect(marks).toEqual(['mark mark--last:0,0', 'mark mark--last:90,0']);
		expect(arrows()).toEqual(['played:b5d7', 'best:f3e5']);
		expect(q('.ir-figure .chess-board').getAttribute('aria-label')).toBe('Before 18.Bxd7, your move');
		expect(cards[1].querySelector<HTMLElement>('.ir-panel')!.hidden).toBe(true);
		expect(q('[data-role="ai-status"]').textContent).toBe('Rule-based review');
	});

	it('with three engine lines, a positional card shows the plan they share and only the imbalances it uses', async () => {
		const g = parseGame(MOCKUP_GAME);
		if ('error' in g) throw new Error(g.error);
		engine.lines.set(g.plies[34].before, [['f3e5', 'd7b5', 'e2b5'], ['f3e5', 'f6e4'], ['h2h3']]);
		await submit(MOCKUP_GAME);
		const first = document.querySelector<HTMLElement>('.ir-card')!;
		expect(q('[data-role="progress-text"]').textContent).toMatch(/^Looking for a plan at move \d+$/);
		expect(first.querySelector('[data-role="plan"]')!.textContent).toBe('Plan: put your knight on the e5 outpost (f3→e5). Where to play: the centre (e5).');
		// the target setup ends with the plan's last move
		expect(first.querySelector('[data-role="target"] figcaption')!.textContent).toBe('Your target setup: after 18.Ne5');
		expect(first.querySelector<HTMLElement>('[data-role="target"]')!.hidden).toBe(false);
		expect([...first.querySelectorAll('.ir-chip')].map((c) => c.textContent)).toEqual(['You · e5 outpost']);
		expect(first.querySelector('[data-role="imbalances"]')!.textContent).toBe('You have an outpost on e5: no Black pawn can ever drive a piece away from it.');
		engine.lines.clear();
		await submit(MOCKUP_GAME);
	});

	it('opening card 02 collapses card 01 and moves the board', () => {
		const cards = document.querySelectorAll<HTMLElement>('.ir-card');
		cards[1].querySelector<HTMLButtonElement>('.ir-row')!.click();
		expect(cards[0].querySelector('.ir-row')!.getAttribute('aria-expanded')).toBe('false');
		expect(cards[0].querySelector<HTMLElement>('.ir-panel')!.hidden).toBe(true);
		expect(cards[1].querySelector('.ir-row')!.getAttribute('aria-expanded')).toBe('true');
		expect(cards[1].querySelector('.ir-figure')).not.toBeNull();
		expect(q('[data-role="desc"]').textContent).toContain('White: King g1');
	});

	it('copies the facts-only prompt', async () => {
		let copied = '';
		Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => void (copied = t) }, configurable: true });
		q('[data-act="copy"]').click();
		// the status is written after writeText resolves: wait for both, or a busy run checks too early
		await until(() => copied !== '' && q('[data-role="ai-status"]').textContent !== 'Rule-based review');
		expect(copied).toContain('"played": "Bxd7"');
		expect(q('[data-role="ai-status"]').textContent).toBe('Prompt copied. Paste it into any AI chat.');
	});

	it('AI polish: talks only to /api/review, swaps in checked reviews, and falls back on quota', async () => {
		const urls: string[] = [];
		const ai = { headline: 'AI headline', imbalances: 'AI imbalances', plan: 'AI plan', miss: 'AI miss', better: '18.Ne5 was better.', rule: 'AI rule' };
		let answer: unknown = { reviews: [{ id: 1, ...ai }] };
		vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
			urls.push(`${init?.method ?? 'GET'} ${url}`);
			if (!init) return Response.json({ enabled: true, siteKey: 'site-key' });
			const body = JSON.parse(String(init.body));
			expect(Object.keys(body)).toEqual(['side', 'token', 'positions']);
			expect(Object.keys(body.positions[0])).toEqual(['id', 'fen', 'played', 'line', 'reply', 'evalBefore', 'evalAfter', 'idea', 'planLines']);
			return Response.json(answer);
		});
		window.turnstile = { render: (_el, opts) => ((opts.callback as (t: string) => void)('tok'), 'w1'), remove: () => {} };
		await submit(MOCKUP_GAME);
		await until(() => q('[data-role="ai-status"]').textContent!.startsWith('Polished'));
		expect(urls).toEqual(['GET /api/review', 'POST /api/review']);
		expect(q('.ir-card [data-role="headline"]').textContent).toBe('AI headline');
		expect(q('.ir-card:nth-child(2) [data-role="headline"]').textContent).not.toBe('AI headline'); // card 02 keeps its rule-based text

		answer = { fallback: 'quota' };
		await submit(MOCKUP_GAME);
		await until(() => q('[data-role="ai-status"]').textContent!.startsWith('Free AI'));
		expect(q('[data-role="ai-status"]').textContent).toBe('Free AI is out for today · showing rule-based review');
		expect(q('.ir-card [data-role="headline"]').textContent).toBe("You traded off Black's bad bishop");
		expect(q('[data-act="copy"]').hidden).toBe(false);

		// each fallback code has its own message
		for (const [code, text] of [
			['ai_error', 'The free AI is busy or down · showing rule-based review'],
			['ai_busy', 'The free AI is busy right now · showing rule-based review'],
			['failed_checks', "The AI's answer failed our move checks · showing rule-based review"],
			['bot_check', "Couldn't confirm you're not a bot · showing rule-based review"],
		]) {
			answer = { fallback: code };
			await submit(MOCKUP_GAME);
			await until(() => q('[data-role="ai-status"]').textContent === text);
			expect(q('[data-role="ai-status"]').textContent).toBe(text);
		}
		// AI text for some cards only: the others keep their rule-based text, and the footer counts them
		answer = { reviews: [{ id: 1, ...ai }] };
		await submit(MOCKUP_GAME);
		const n = document.querySelectorAll('.ir-card').length;
		expect(n).toBeGreaterThan(1);
		await until(() => q('[data-role="ai-status"]').textContent!.startsWith('AI text'));
		expect(q('[data-role="ai-status"]').textContent).toBe(`AI text on 1 of ${n} cards · every move checked by code`);
		// a Turnstile failure in the browser says so too, and sends nothing
		urls.length = 0;
		window.turnstile = { render: (_el, opts) => ((opts['error-callback'] as () => void)(), 'w2'), remove: () => {} };
		await submit(MOCKUP_GAME);
		await until(() => q('[data-role="ai-status"]').textContent!.startsWith("Couldn't"));
		expect(urls).toEqual(['GET /api/review']);
		vi.unstubAllGlobals();
		delete window.turnstile;
	});

	it('shows the board from your side: White at the bottom for White, flipped for Black', async () => {
		const board = () => ({
			wK: q('.ir-figure .pieces use[data-square="g1"]').getAttribute('x') + ',' + q('.ir-figure .pieces use[data-square="g1"]').getAttribute('y'),
			files: [...document.querySelectorAll('.ir-figure .coords text')].slice(0, 8).map((t) => t.textContent).join(''),
			ranks: [...document.querySelectorAll('.ir-figure .coords text')].slice(8).map((t) => t.textContent).join(''),
			marks: [...document.querySelectorAll('.ir-figure .marks rect')].map((r) => `${r.getAttribute('x')},${r.getAttribute('y')}`),
			label: q('.ir-figure .chess-board').getAttribute('aria-label'),
		});
		await submit(MOCKUP_GAME);
		expect(board()).toMatchObject({ wK: '270,315', files: 'abcdefgh', ranks: '87654321', label: 'Before 18.Bxd7, your move' });

		q('[data-side="b"]').click();
		await submit(MOCKUP_GAME);
		expect(q('.ir-card [data-role="line"]').textContent).toMatch(/^18\.\.\.Nxd7 /);
		// seen from Black's side: the last move 18.Bxd7 (b5-d7) tinted, and your 18...Nxd7 arrow ending on d7
		expect(board()).toEqual({ wK: '45,0', files: 'hgfedcba', ranks: '12345678', marks: ['270,180', '180,270'], label: 'Before 18...Nxd7, your move, Black at the bottom' });
		expect(arrows()).toEqual(['played:f6d7', 'best:e7d7']);
		expect(q('.ir-figure .arrow--played polygon').getAttribute('points')!.split(' ')[0]).toBe('202.5,292.5');
		q('[data-side="w"]').click();
	});

	it('shows the pattern line above the cards only when a piece is loose in 2+ turning points', async () => {
		q('[data-side="b"]').click();
		await submit(READER_GAME_BLACK);
		const pattern = q('[data-role="pattern"]');
		expect(pattern.hidden).toBe(false);
		expect(pattern.textContent).toBe('Pattern: your d5 pawn and b4 bishop were left loose in 3 of 3 turning points.');
		expect(pattern.nextElementSibling).toBe(q('.ir-list'));
		expect([...document.querySelectorAll('.ir-card [data-role="line"]')].map((l) => l.textContent)).toEqual([
			'16...Qf6 · for you: +0.1 → −4.7 · tactical',
			'18...c5 · for you: +0.2 → −1.7 · tactical',
			'19...cxd4 · for you: −1.7 → −5.5 · tactical',
		]);
		q('[data-side="w"]').click();
		await submit(MOCKUP_GAME);
		expect(pattern.hidden).toBe(true);
	});

	it('draws the score graph between the header and the summary: one red stretch and one circle button per card, synced with the open card', async () => {
		q('[data-side="b"]').click();
		await submit(READER_GAME_BLACK);
		const graph = q('[data-role="graph"]');
		expect(graph.previousElementSibling).toBe(q('.ir-bar'));
		expect(graph.nextElementSibling).toBe(q('[data-role="steps"]'));
		const plot = graph.querySelector('[data-role="plot"]')!;
		expect(plot.getAttribute('role')).toBe('img');
		expect(plot.getAttribute('aria-label')).toBe('Engine score for you as Black. Drops at 16…Qf6 (−4.7), 18…c5 (−1.7), 19…cxd4 (−5.5).');
		expect(plot.querySelectorAll('.ir-graph__drop')).toHaveLength(3);
		expect([...plot.querySelectorAll('.ir-graph__label')].map((t) => t.textContent).slice(0, 5)).toEqual(['+5', '+2.5', '0', '−2.5', '−5']);
		expect(graph.querySelector('[data-role="graph-you"]')!.textContent).toBe('Your score as Black (pawns)');
		const dots = [...graph.querySelectorAll<SVGGElement>('.ir-graph__dot')];
		expect(dots.map((d) => [d.getAttribute('role'), d.getAttribute('tabindex'), d.getAttribute('aria-label')])).toEqual([
			['button', '0', 'Turning point 1: 16…Qf6, score −4.7'],
			['button', '0', 'Turning point 2: 18…c5, score −1.7'],
			['button', '0', 'Turning point 3: 19…cxd4, score −5.5'],
		]);
		const pressed = () => dots.map((d) => d.getAttribute('aria-pressed'));
		const open = () => [...document.querySelectorAll('.ir-card')].map((c) => c.classList.contains('is-open'));
		expect(pressed()).toEqual(['true', 'false', 'false']);
		dots[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect([pressed(), open()]).toEqual([['false', 'true', 'false'], [false, true, false]]);
		dots[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(open()).toEqual([false, false, true]);
		document.querySelectorAll<HTMLButtonElement>('.ir-card .ir-row')[0].click();
		expect(pressed()).toEqual(['true', 'false', 'false']);
		// the opening is scored afterwards, for the graph only: the line then starts at the first position, the cards stay as they were
		const frame = plot.querySelector('.ir-graph__frame')!;
		await until(() => plot.querySelector('.ir-graph__line')!.getAttribute('d')!.startsWith(`M${Number(frame.getAttribute('x')).toFixed(1)} `));
		expect(document.querySelectorAll('.ir-card')).toHaveLength(3);
		expect(graph.querySelectorAll('.ir-graph__dot')).toHaveLength(3);
		q('[data-side="w"]').click();
	});

	it('each card holds the whole game: opens before your move, steps with buttons, keys and the move list', async () => {
		const fig = () => q('.ir-figure');
		const status = () => q('.ir-figure [data-role="status"]').textContent;
		const current = () => q('.ir-figure .chess-moves [aria-current="step"]')?.textContent ?? null;
		const pieceOn = (sq: string) => q(`.ir-figure .pieces use[data-square="${sq}"]`)?.getAttribute('href')?.split('#')[1] ?? null;
		const marks = () => [...document.querySelectorAll('.ir-figure .marks rect')].map((r) => r.getAttribute('class'));
		const press = (key: string) => q('.ir-figure .chess-board').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
		const click = (go: string) => q(`.ir-figure [data-go="${go}"]`).click();

		q('[data-side="b"]').click();
		await submit(READER_GAME_BLACK);
		expect(document.querySelectorAll('.ir-figure .chess-moves button')).toHaveLength(41);
		expect(q('.ir-figure [data-role="status"]').getAttribute('aria-live')).toBe('polite');
		expect(q('.ir-figure .chess-board').getAttribute('tabindex')).toBe('0');

		// card 01 opens on the position before 16...Qf6: your move and the engine's as arrows; the refutation comes after your move
		expect(fig().closest('.ir-card')?.getAttribute('data-id')).toBe('1');
		// the step each turning point skipped: above the headline, counted above the pattern line, marked in the checklist
		const cards = [...document.querySelectorAll<HTMLElement>('.ir-card')];
		expect(cards.map((c) => c.querySelector('[data-role="step"]')!.textContent)).toEqual([
			'Step 6 skipped · The blunder check',
			'Step 6 skipped · The blunder check',
			'Step 2 skipped · Their checks, captures and threats',
		]);
		const summary = q('[data-role="steps"]');
		expect([summary.hidden, summary.textContent, summary.nextElementSibling?.getAttribute('data-role')]).toEqual([false, 'This game: blunder check skipped 2×, their checks, captures and threats skipped 1×', 'ending']);
		// no end-of-game line: this PGN has no Termination header
		expect(q('[data-role="ending"]').hidden).toBe(true);
		const marked = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('.ir-steps li')].filter((li) => li.hasAttribute('data-skipped') && !li.querySelector<HTMLElement>('.tag')!.hidden).map((li) => li.dataset.step);
		expect(cards.map(marked)).toEqual([['6'], ['6'], ['2']]);
		expect(cards[0].querySelectorAll('.ir-steps li')).toHaveLength(6);
		// thinking step 1: the opponent's idea, first in the review; hidden on cards where the engine gave none
		expect(cards[0].querySelector('[data-role="idea"]')!.textContent).toBe('Nc3xd5, taking your d5 pawn, hitting your b4 bishop');
		expect(cards[0].querySelector('dt')!.textContent).toBe('Their idea');
		expect(cards.map((c) => c.querySelector<HTMLElement>('[data-role="idea"]')!.hidden)).toEqual([false, true, true]);
		// one rule per card: the skipped step's, in the Rule callout
		expect(cards[0].querySelectorAll('.ir-rule, .ir-step-rule')).toHaveLength(1);
		expect(cards[0].querySelector('[data-role="rule"]')!.textContent).toBe('Before you play it, imagine the move is made and look at their checks, captures and threats.');
		expect(status()).toBe('Before 16...Qf6 · your move');
		expect(current()).toBe('O-O');
		expect(pieceOn('d8')).toBe('bQ');
		expect(marks()).toEqual(['mark mark--last', 'mark mark--last']);
		expect(arrows()).toEqual(['played:d8f6', 'best:b4c3']);

		click('next');
		expect([status(), current(), pieceOn('f6'), marks(), arrows()]).toEqual(['After 16...Qf6', 'Qf6', 'bQ', ['mark mark--last', 'mark mark--last'], ['refute:c3d5']]);
		expect(q('.ir-figure .chess-board').getAttribute('aria-label')).toBe('After 16...Qf6, Black at the bottom');
		click('next');
		expect(arrows()).toEqual([]);
		click('back');
		press('ArrowRight');
		expect(status()).toBe('After 17.Qd4');
		press('ArrowLeft');
		press('ArrowLeft');
		expect(status()).toBe('Before 16...Qf6 · your move');
		click('start');
		expect([status(), q('.ir-figure [data-go="back"]').getAttribute('aria-disabled')]).toEqual(['Start position', 'true']);
		click('end');
		expect([status(), current(), q('.ir-figure [data-go="next"]').getAttribute('aria-disabled')]).toEqual(['After 21.Nd3', 'Nd3', 'true']);

		// a move in the list jumps there
		[...document.querySelectorAll<HTMLButtonElement>('.ir-figure .chess-moves button')].find((b) => b.textContent === 'Qxd4')!.click();
		expect([status(), current()]).toEqual(['After 17...Qxd4', 'Qxd4']);

		// "Show what could happen" steps through White's refutation line, and back
		q('.ir-card .ir-row').click();
		const toggle = q<HTMLButtonElement>('.ir-figure [data-act="line"]');
		const listed = () => [...document.querySelectorAll('.ir-figure .chess-moves button')].map((b) => b.textContent);
		expect([toggle.hidden, toggle.textContent, toggle.getAttribute('aria-pressed')]).toEqual([false, 'Show what could happen', 'false']);
		toggle.click();
		expect([toggle.textContent, toggle.getAttribute('aria-pressed')]).toEqual(['Back to the game', 'true']);
		expect(status()).toBe('After 16...Qf6 · what could happen next');
		expect(listed()).toEqual(['Nxd5', 'Qe5', 'Nxb4', 'Rad8', 'Qc2', 'Rh8']);
		expect(arrows()).toEqual(['refute:c3d5']);
		click('next');
		expect([status(), current(), pieceOn('d5')]).toEqual(['After 17.Nxd5 · engine line', 'Nxd5', 'wN']);
		expect(q('.ir-figure .chess-board').getAttribute('aria-label')).toBe('After 17.Nxd5, engine line, Black at the bottom');
		click('end');
		expect(status()).toBe('After 19...Rh8 · engine line');
		toggle.click();
		expect([status(), listed().length, toggle.textContent]).toEqual(['Before 16...Qf6 · your move', 41, 'Show what could happen']);

		// previous / next turning point
		const tp = (name: string) => q<HTMLButtonElement>(`.ir-figure [data-act="${name}"]`);
		expect([tp('prev-tp').getAttribute('aria-disabled'), tp('next-tp').getAttribute('aria-disabled')]).toEqual(['true', 'false']);
		tp('prev-tp').click(); // disabled: stays
		expect(fig().closest('.ir-card')?.getAttribute('data-id')).toBe('1');
		tp('next-tp').click();
		expect([fig().closest('.ir-card')?.getAttribute('data-id'), status()]).toEqual(['2', 'Before 18...c5 · your move']);
		expect(q('.ir-card:nth-child(2) .ir-row').getAttribute('aria-expanded')).toBe('true');
		// 18...c5 and the engine's 18...c6 both start on c7: drawn side by side (9px apart), the engine's on top
		expect(arrows()).toEqual(['played:c7c5', 'best:c7c6']);
		const x1 = [...document.querySelectorAll('.ir-figure .arrow .shaft')].map((l) => Number(l.getAttribute('x1')));
		expect(Math.abs(x1[0] - x1[1])).toBe(9);
		tp('next-tp').click();
		expect([fig().closest('.ir-card')?.getAttribute('data-id'), tp('next-tp').getAttribute('aria-disabled'), status()]).toEqual(['3', 'true', 'Before 19...cxd4 · your move']);
		expect(document.activeElement).toBe(tp('next-tp'));
		tp('prev-tp').click();
		tp('prev-tp').click();
		expect(fig().closest('.ir-card')?.getAttribute('data-id')).toBe('1');

		// card 02 starts at its own turning point, and one click is one step (the old card's listeners are gone)
		q('.ir-card:nth-child(2) .ir-row').click();
		expect(status()).toBe('Before 18...c5 · your move');
		click('next');
		expect(status()).toBe('After 18...c5');
		q('[data-side="w"]').click();
	});

	it('Cancel stops the analysis and says so', async () => {
		let release = () => {};
		engine.hold = new Promise<void>((r) => (release = r));
		q<HTMLTextAreaElement>('#ir-pgn').value = MOCKUP_GAME;
		q<HTMLFormElement>('.ir-input').requestSubmit();
		await until(() => !q('.ir-progress').hidden);
		expect(q('[data-role="progress-text"]').textContent).toMatch(/Loading the engine|Analyzing move/);
		q('[data-act="cancel"]').click();
		engine.hold = null;
		release();
		await until(() => !q<HTMLButtonElement>('.ir-go').disabled);
		expect(q('.ir-error').textContent).toBe('Analysis cancelled.');
		expect(q('.ir-progress').hidden).toBe(true);
	});

	it('"Copy link to this review" puts the game and side in the fragment, and opening it fills the form and starts the review', async () => {
		q('[data-side="b"]').click();
		await submit(READER_GAME_BLACK);
		let copied = '';
		Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => void (copied = t) }, configurable: true });
		q('[data-act="link"]').click();
		await until(() => copied !== '');
		const url = new URL(copied);
		expect(url.pathname + url.search).toBe(location.pathname); // nothing in the query: the game is only in the fragment
		const shared = new URLSearchParams(url.hash.slice(1));
		expect([shared.get('pgn'), shared.get('side')]).toEqual([READER_GAME_BLACK, 'b']);
		expect(q('[data-role="ai-status"]').textContent).toMatch(/^Link copied/);

		// open it: the form is filled and the review starts on its own
		const started = engine.started;
		q<HTMLTextAreaElement>('#ir-pgn').value = '';
		q('[data-side="w"]').click();
		q('.ir-results').hidden = true;
		location.hash = url.hash;
		await until(() => !q('.ir-results').hidden && !q<HTMLButtonElement>('.ir-go').disabled);
		expect([q<HTMLTextAreaElement>('#ir-pgn').value, q('[data-side="b"]').getAttribute('aria-pressed'), engine.started]).toEqual([READER_GAME_BLACK, 'true', started + 1]);
		expect(q('[data-role="meta"]').textContent).toMatch(/^You played Black/);
		history.replaceState(null, '', location.pathname);
		q('[data-side="w"]').click();
	});

	it('Sämisch–Nimzowitsch as White: a slow-slide card before the 20.e4 card, which names the f-file and shows "Your target setup"', async () => {
		const g = parseGame(SAMISCH_GAME);
		if ('error' in g) throw new Error(g.error);
		const e4 = g.plies.findIndex((p) => p.moveNumber === 20 && p.color === 'w');
		const qd1 = g.plies.findIndex((p) => p.moveNumber === 17 && p.color === 'w'); // the slide's costliest step
		const uci = (fen: string, san: string[]) => playLine(fen, san)!.uci;
		const evals = evalsFor(g.plies, SAMISCH_MARKS, {
			[qd1]: uci(g.plies[qd1].before, ['Nb1', 'a5', 'Qf3', 'Nf6']),
			[qd1 + 1]: uci(g.plies[qd1].after, ['b4', 'Nb1', 'Ba4']),
			[e4]: uci(SAMISCH_E4.fen, SAMISCH_E4.line),
			[e4 + 1]: uci(g.plies[e4].after, SAMISCH_E4.reply),
		});
		[...g.plies.map((p) => p.before), g.plies.at(-1)!.after].forEach((fen, i) => engine.table.set(fen, evals[i]));
		engine.table.set(ideaFen(SAMISCH_E4.fen)!, { cp: 0, pv: uci(ideaFen(SAMISCH_E4.fen)!, SAMISCH_E4.idea) });
		engine.lines.set(SAMISCH_E4.fen, SAMISCH_E4.planLines.map((l) => uci(SAMISCH_E4.fen, l)));
		q('[data-side="w"]').click();
		await submit(SAMISCH_GAME);
		const cards = [...document.querySelectorAll<HTMLElement>('.ir-card')];
		expect(cards.map((c) => c.querySelector('[data-role="line"]')!.textContent)).toEqual(['13.Nxc6–17.Qd1 · for you: +0.3 → −0.8 · slow slide', '20.e4 · for you: −0.9 → −2.8 · positional']);
		expect(cards[0].querySelector('[data-role="headline"]')!.textContent).toBe('Moves 13–17: a slow slide');
		// the slide's board opens before its costliest move, with its arrows: grey 17.Qd1, sun 17.Nb1
		expect(q('.ir-figure .chess-board').getAttribute('aria-label')).toBe('Before 17.Qd1, your move');
		expect(arrows()).toEqual(['played:b3d1', 'best:c3b1']);
		expect(cards[0].querySelector('[data-role="better"]')!.textContent).toMatch(/^17\.Nb1 was better/);
		cards[1].querySelector<HTMLButtonElement>('.ir-row')!.click();
		expect(cards[1].querySelector('[data-role="headline"]')!.textContent).toBe('You opened the f-file for Black');
		expect(cards[1].querySelector('[data-role="miss"]')!.textContent).toMatch(/^20\.e4 opened the f-file toward your f2 pawn \(20\.\.\.fxe4 and …Rxf2\)\./);
		expect(cards[1].querySelector('[data-role="plan"]')!.textContent).toBe("Plan: trade off your bad dark bishop with Bf4, and cover e4 with Bf3 before Black's knight gets there. Where to play: the centre (d6 and e4).");
		expect(cards[1].querySelector('[data-role="better"]')!.textContent).toBe("20.Bf3 was better: it hits the h5 knight and covers e4 before Black's knight gets there.");
		expect(cards[1].querySelector('[data-role="target"] figcaption')!.textContent).toBe('Your target setup: after 20.Bf3 Nf6 21.Bf4');
		expect(q('[data-role="steps"]').textContent).toBe('This game: imbalances skipped 2×');
		engine.lines.clear();
	});
});
