// The Imbalance Review page logic. Everything heavy (chess.js, the review code, the Stockfish worker) is
// imported only when the reader clicks "Find turning points", so the article doesn't load it otherwise.
import type { Color } from '../../lib/review/game';
import type { GameFacts } from '../../lib/review/facts';
import type { AnalyzeResult } from '../../lib/review/analyze';
import type { Eval } from '../../lib/review/swings';
import { fillMoveList, stepper } from '../chess-game';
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
	/** the opening's quick scores for the graph, cancelled by the next review */
	let opening: AbortController | null = null;
	let facts: GameFacts | null = null;
	/** the game and side of the review on screen, for "Copy link to this review" */
	let reviewed: { pgn: string; side: Color } | null = null;

	sideButtons.forEach((b) =>
		b.addEventListener('click', () => {
			side = b.dataset.side as Color;
			sideButtons.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
		}),
	);

	// A review link (#pgn=…&side=b) fills in the game and starts the review: the fragment never leaves the browser.
	// Without one, the engine still loads only when the reader presses the button.
	const openShared = () => {
		const shared = new URLSearchParams(location.hash.slice(1));
		if (!shared.get('pgn')) return;
		pgn.value = shared.get('pgn')!.slice(0, pgn.maxLength);
		sideButtons.find((b) => b.dataset.side === (shared.get('side') === 'b' ? 'b' : 'w'))!.click();
		form.scrollIntoView({ block: 'start' });
		go.focus({ preventScroll: true });
		form.requestSubmit();
	};
	// on load, and when the same page's "Load this game" link changes only the fragment
	addEventListener('hashchange', openShared);

	$('[data-act="link"]').addEventListener('click', async () => {
		if (!reviewed) return;
		const url = `${location.origin}${location.pathname}#${new URLSearchParams({ pgn: reviewed.pgn, side: reviewed.side })}`;
		try {
			await navigator.clipboard.writeText(url);
			status.textContent = 'Link copied. The game is inside the link itself; nothing is saved on a server.';
		} catch {
			status.textContent = "Couldn't reach the clipboard in this browser.";
		}
	});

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
		opening?.abort();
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
			const evaluate = async (fen: string, s?: AbortSignal, multipv?: number) => {
				engine ??= await startEngine(workerPort(), undefined, s);
				return engine.evaluate(fen, s, multipv);
			};
			const result = await analyzeGame(
				pgn.value,
				user,
				evaluate,
				(p) => {
					bar.value = p.done / p.total;
					progressText.textContent = p.stage === 'ideas' ? `Reading your opponent's idea at move ${p.moveNumber}` : p.stage === 'plans' ? `Looking for a plan at move ${p.moveNumber}` : `Analyzing move ${p.moveNumber} of ${p.lastMove}`;
				},
				signal,
			);
			if (result.kind !== 'done') return showError(result.message);
			results.hidden = false; // before the cards: card 01's board and move list need a layout to scroll to the current move
			facts = review.renderResults(root, list, result, user, openCard);
			reviewed = { pgn: pgn.value, side: user };
			$('[data-role="count"]').textContent = !result.swings.length ? "No turning points: after the opening you played the engine's first choice every time." : result.closest ? 'No big swings on your moves. Here is the closest one.' : `${result.swings.length} turning point${result.swings.length > 1 ? 's' : ''}`;
			$('[data-role="meta"]').textContent = `You played ${NAME[user]} · ${result.plies.at(-1)!.moveNumber} moves · biggest drops in your winning chances after move 8`;
			status.textContent = 'Rule-based review';
			const shown = facts;
			void import('./ai').then((ai) => ai.polish(root, shown, (text) => (status.textContent = text)));
			void scoreOpening(result, review.fillOpening, startEngine, workerPort);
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

	openShared();

	/** After the cards: the positions the review didn't score (the opening), on their own engine, then into the graph. */
	async function scoreOpening(result: Extract<AnalyzeResult, { kind: 'done' }>, fill: (r: typeof result, e: (Eval | undefined)[]) => void, start: typeof import('./engine').startEngine, port: typeof import('./engine').workerPort) {
		const todo = result.plies.map((p, i) => (result.evals[i] ? null : { i, fen: p.before })).filter((x) => x !== null);
		if (!todo.length) return;
		opening = new AbortController();
		const { signal } = opening;
		const { GO_OPENING } = await import('./engine');
		let quick: Engine | null = null;
		try {
			quick = await start(port(), GO_OPENING, signal);
			const evals: (Eval | undefined)[] = [];
			for (const { i, fen } of todo) evals[i] = await quick.evaluate(fen, signal);
			fill(result, evals);
		} catch {
			// cancelled or failed: the graph keeps its line from move 9
		} finally {
			quick?.quit();
		}
	}

	/**
	 * Puts the one board into an opened card, on the position before the reader's move, ready to step through the game,
	 * flip to the refutation line ("Show what could happen") or move on to another turning point.
	 */
	let wired: AbortController | null = null;
	const act = (name: string) => figure.querySelector<HTMLButtonElement>(`[data-act="${name}"]`)!;
	function openCard(card: HTMLElement, r: BoardView, show: (index: number) => void) {
		card.querySelector('[data-role="board"]')!.append(figure);
		figure.hidden = false;
		svg.setAttribute('tabindex', '0'); // ←/→ work when the board has focus
		const toggle = act('line');
		toggle.hidden = !r.line;
		act('prev-tp').setAttribute('aria-disabled', String(r.index === 0));
		act('next-tp').setAttribute('aria-disabled', String(r.index === r.count - 1));
		act('prev-tp').parentElement!.hidden = r.count < 2;

		const mode = (line: boolean) => {
			wired?.abort(); // the previous card's (or mode's) listeners
			wired = new AbortController();
			const signal = wired.signal;
			const set = line && r.line ? r.line : { steps: r.steps, moves: r.moves };
			fillMoveList(figure.querySelector<HTMLElement>('.chess-moves')!, set.moves);
			stepper(figure, set.steps, line ? 0 : r.start, { flip: r.flip, keys: figure, signal, name: true });
			toggle.setAttribute('aria-pressed', String(line));
			toggle.textContent = line ? 'Back to the game' : 'Show what could happen';
			toggle.addEventListener('click', () => mode(!line), { signal });
			for (const [name, to] of [['prev-tp', r.index - 1], ['next-tp', r.index + 1]] as const)
				act(name).addEventListener(
					'click',
					() => {
						if (to < 0 || to >= r.count) return;
						show(to); // opens that card, which moves the board into it
						figure.closest('.ir-card')?.scrollIntoView({ block: 'start' });
						act(name).focus(); // moving the board drops focus; keep it on the button just used
					},
					{ signal },
				);
		};
		mode(false);
	}
}
