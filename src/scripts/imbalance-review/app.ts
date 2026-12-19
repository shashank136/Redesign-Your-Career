// The Imbalance Review page logic. Everything heavy (chess.js, the review code, the Stockfish worker) is
// imported only when the reader clicks "Find turning points", so the article doesn't load it otherwise.
import type { Color } from '../../lib/review/game';
import type { GameFacts } from '../../lib/review/facts';
import { stepper } from '../chess-game';
import type { Engine } from './engine';
import type { BoardView } from './render';

const NAME = { w: 'White', b: 'Black' } as const;

export function initImbalanceReview() {
	const root = document.querySelector<HTMLElement>('.ir');
	if (!root) return;
	const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
	const form = $<HTMLFormElement>('.ir-input');
	const pgn = $<HTMLTextAreaElement>('#ir-pgn');
	const go = $<HTMLButtonElement>('.ir-go');
	const progress = $('.ir-progress');
	const bar = progress.querySelector('progress')!;
	const progressText = $('[data-role="progress-text"]');
	const error = $('.ir-error');
	const results = $('.ir-results');
	const list = $('.ir-list');
	const status = $('[data-role="ai-status"]');
	const figure = $('.ir-figure');
	const svg = figure.querySelector<SVGSVGElement>('.chess-board')!;
	const sideButtons = [...root.querySelectorAll<HTMLButtonElement>('[data-side]')];
	let side: Color = 'w';
	let running: AbortController | null = null;
	let facts: GameFacts | null = null;

	sideButtons.forEach((b) =>
		b.addEventListener('click', () => {
			side = b.dataset.side as Color;
			sideButtons.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
		}),
	);

	const showError = (msg: string) => {
		error.textContent = msg;
		error.hidden = false;
	};

	$('[data-act="cancel"]').addEventListener('click', () => running?.abort());

	$('[data-act="copy"]').addEventListener('click', async () => {
		if (!facts) return;
		const { copyPromptText } = await import('../../lib/review/prompt');
		try {
			await navigator.clipboard.writeText(copyPromptText(facts));
			status.textContent = 'Prompt copied. Paste it into any AI chat.';
		} catch {
			status.textContent = "Couldn't reach the clipboard in this browser.";
		}
	});

	form.addEventListener('submit', async (e) => {
		e.preventDefault();
		if (running) return;
		error.hidden = true;
		if (!pgn.value.trim()) return showError('Paste a game in PGN format first.');
		const user = side;
		running = new AbortController();
		const { signal } = running;
		go.disabled = true;
		results.hidden = true;
		progress.hidden = false;
		bar.value = 0;
		progressText.textContent = 'Loading the engine…';
		let engine: Engine | null = null;
		try {
			const [{ analyzeGame }, { startEngine, workerPort }, review] = await Promise.all([import('../../lib/review/analyze'), import('./engine'), import('./render')]);
			const evaluate = async (fen: string, s?: AbortSignal) => {
				engine ??= await startEngine(workerPort(), undefined, s);
				return engine.evaluate(fen, s);
			};
			const result = await analyzeGame(
				pgn.value,
				user,
				evaluate,
				(p) => {
					bar.value = p.done / p.total;
					progressText.textContent = `Analyzing move ${p.moveNumber} of ${p.lastMove}`;
				},
				signal,
			);
			if (result.kind !== 'done') return showError(result.message);
			facts = review.renderResults(root, list, result, user, openCard);
			$('[data-role="count"]').textContent = !result.swings.length ? "No turning points: after the opening you played the engine's first choice every time." : result.closest ? 'No big swings on your moves. Here is the closest one.' : `${result.swings.length} turning point${result.swings.length > 1 ? 's' : ''}`;
			$('[data-role="meta"]').textContent = `You played ${NAME[user]} · ${result.plies.at(-1)!.moveNumber} moves · biggest drops in your winning chances after move 8`;
			status.textContent = 'Rule-based review';
			results.hidden = false;
			const shown = facts;
			void import('./ai').then((ai) => ai.polish(root, shown, (text) => (status.textContent = text)));
		} catch (err) {
			if ((err as Error).name === 'AbortError') showError('Analysis cancelled.');
			else showError((err as Error).message || 'Something went wrong while analysing.');
		} finally {
			(engine as Engine | null)?.quit(); // assigned inside evaluate(), which TypeScript can't see
			running = null;
			go.disabled = false;
			progress.hidden = true;
		}
	});

	/** Puts the one board into an opened card, on the position before the reader's move, ready to step through the game. */
	let wired: AbortController | null = null;
	function openCard(card: HTMLElement, r: BoardView) {
		card.querySelector('[data-role="board"]')!.append(figure);
		figure.hidden = false;
		wired?.abort(); // the previous card's listeners
		wired = new AbortController();
		svg.setAttribute('aria-label', r.label);
		svg.setAttribute('tabindex', '0'); // ←/→ work when the board has focus
		stepper(figure, r.steps, r.start, { flip: r.flip, keys: figure, signal: wired.signal });
	}
}
