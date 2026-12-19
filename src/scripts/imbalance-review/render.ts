// Turns an analysis into the turning-point cards: card 01 open, the rest collapsed rows. Text only via textContent.
import type { AnalyzeResult } from '../../lib/review/analyze';
import { buildFacts, playLine, swingInput, type GameFacts, type PositionFacts } from '../../lib/review/facts';
import type { Color, Ply } from '../../lib/review/game';
import type { Arrow, Step } from '../chess-game';
import { chipLabel, evalChange, keyImbalances, patternLine, REVIEW_KEYS, ruleReview, type Review } from '../../lib/review/templates';

export interface BoardView {
	/** every position of the game; `start` is the one before the reader's move, with it in grey and the engine's in sun */
	steps: Step[];
	start: number;
	/** the board's accessible name */
	label: string;
	/** Black at the bottom, for a reader who played Black */
	flip: boolean;
}

/** The last move: a light tint, not the engine's sun. */
const LAST = 'mark mark--last';
const arrow = (uci: string | undefined, kind: Arrow['kind']): Arrow[] => (uci ? [{ from: uci.slice(0, 2), to: uci.slice(2, 4), kind }] : []);

const moveText = (p: Ply) => `${p.moveNumber}${p.color === 'w' ? '.' : '...'}${p.san}`;

/** The positions of the whole game, as the Game viewer steps through them: the start, then after each move. */
function gameSteps(plies: Ply[]): Step[] {
	return [{ fen: plies[0].before, marks: [], label: 'Start position' }, ...plies.map((p) => ({ fen: p.after, marks: squares(p.uci), markClass: LAST, label: `After ${moveText(p)}` }))];
}

/** The move list under the board, in the Game viewer's markup: one button per move, numbered on White's moves. */
function fillMoveList(ol: HTMLElement, plies: Ply[]) {
	ol.replaceChildren(
		...plies.map((p, i) => {
			const li = document.createElement('li');
			if (p.color === 'w' || i === 0) {
				const num = document.createElement('span');
				num.className = 'num';
				num.setAttribute('aria-hidden', 'true');
				num.textContent = p.color === 'w' ? `${p.moveNumber}.` : `${p.moveNumber}...`;
				li.append(num);
			}
			const b = document.createElement('button');
			b.type = 'button';
			b.dataset.step = String(i + 1);
			b.setAttribute('aria-label', `After ${moveText(p)}`);
			b.textContent = p.san;
			li.append(b);
			return li;
		}),
	);
}

const squares = (uci?: string) => (uci ? [uci.slice(0, 2), uci.slice(2, 4)] : []);

/** Writes a review's six texts into a card (the rule-based one, or the AI's after it passed the checks). */
export function fillReview(card: HTMLElement, review: Review) {
	for (const key of REVIEW_KEYS) card.querySelector(`[data-role="${key}"]`)!.textContent = review[key];
}

export function renderResults(root: HTMLElement, list: HTMLElement, result: Extract<AnalyzeResult, { kind: 'done' }>, user: Color, open: (card: HTMLElement, view: BoardView) => void): GameFacts {
	const tpl = root.querySelector<HTMLTemplateElement>('#ir-card')!;
	const positions: PositionFacts[] = [];
	const cards: HTMLElement[] = [];
	const views: BoardView[] = [];
	const moves = root.querySelector<HTMLElement>('.ir-figure .chess-moves')!; // before the old cards (and the board inside one) go
	list.replaceChildren();
	const steps = gameSteps(result.plies);
	fillMoveList(moves, result.plies);

	for (const swing of result.swings) {
		const input = swingInput(swing, positions.length + 1);
		if (!input) continue;
		const f = buildFacts(input);
		positions.push(f);
		const card = (tpl.content.cloneNode(true) as DocumentFragment).firstElementChild as HTMLElement;
		const n = String(f.id).padStart(2, '0');
		const panel = card.querySelector<HTMLElement>('.ir-panel')!;
		const row = card.querySelector<HTMLButtonElement>('.ir-row')!;
		card.dataset.id = String(f.id);
		panel.id = `ir-panel-${f.id}`;
		row.setAttribute('aria-controls', panel.id);
		card.querySelector('[data-role="num"]')!.textContent = n;
		card.querySelector('[data-role="line"]')!.textContent = `${f.movePrefix}${f.played} · ${evalChange(f)} · ${f.tag}`;
		card.querySelector('[data-role="chips"]')!.replaceChildren(
			...keyImbalances(f).map((i) => {
				const li = document.createElement('li');
				li.className = 'ir-chip';
				li.dataset.favours = i.favours;
				li.textContent = chipLabel(i, user);
				return li;
			}),
		);
		fillReview(card, ruleReview(f, user));
		const start = swing.ply.index;
		// the position before the reader's move: arrows for it (grey), the engine's best (sun) and the opponent's refutation (red)
		const turning: Step = {
			...steps[start],
			arrows: [...arrow(swing.ply.uci, 'played'), ...arrow(playLine(f.fen, [f.best])?.uci[0], 'best'), ...(f.reply.length ? arrow(playLine(swing.ply.after, [f.reply[0]])?.uci[0], 'refute') : [])],
			label: `${start ? steps[start].label : 'Start position'} · you played ${f.movePrefix}${f.played}`,
		};
		views.push({ steps: steps.map((st, i) => (i === start ? turning : st)), start, label: `Position before ${f.movePrefix}${f.played}${user === 'b' ? ', Black at the bottom' : ''}`, flip: user === 'b' });
		cards.push(card);
		list.append(card);
	}

	const show = (i: number) =>
		cards.forEach((c, j) => {
			c.querySelector('.ir-row')!.setAttribute('aria-expanded', String(i === j));
			c.querySelector<HTMLElement>('.ir-panel')!.hidden = i !== j;
			c.classList.toggle('is-open', i === j);
			if (i === j) open(c, views[j]);
		});
	const pattern = root.querySelector<HTMLElement>('[data-role="pattern"]')!;
	const text = patternLine(positions);
	pattern.textContent = text ?? '';
	pattern.hidden = !text;
	cards.forEach((c, i) => c.querySelector('.ir-row')!.addEventListener('click', () => show(i)));
	if (cards.length) show(0);
	return { side: user, positions };
}
