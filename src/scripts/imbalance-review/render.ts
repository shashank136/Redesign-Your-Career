// Turns an analysis into the turning-point cards: card 01 open, the rest collapsed rows. Text only via textContent.
import type { AnalyzeResult } from '../../lib/review/analyze';
import { buildFacts, playLine, swingInput, type GameFacts, type PositionFacts } from '../../lib/review/facts';
import type { Color, Ply } from '../../lib/review/game';
import { Chess } from 'chess.js';
import { drawBoard, type Arrow, type MoveItem, type Step } from '../chess-game';
import { step, stepSummary } from '../../lib/review/steps';
import { chipLabel, endingLine, evalChange, formatLine, ideaLine, keyImbalances, patternLine, repeatedIdea, REVIEW_KEYS, ruleReview, type Review } from '../../lib/review/templates';
import { lineToSan, type Eval } from '../../lib/review/swings';
import { moveTicks, userCp, userScores } from '../../lib/review/graph';
import { drawGraph, type GraphMark } from './graph';

export interface BoardView {
	/** every position of the game; `start` is the one before the reader's move, with its arrows */
	steps: Step[];
	start: number;
	moves: MoveItem[];
	/** "Show what could happen": the position after the reader's move, then the opponent's refutation line; null without one */
	line: { steps: Step[]; moves: MoveItem[] } | null;
	/** this card's place among the turning points */
	index: number;
	count: number;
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

const gameMoves = (plies: Ply[]): MoveItem[] =>
	plies.map((p, i) => ({ num: p.color === 'w' ? `${p.moveNumber}.` : i === 0 ? `${p.moveNumber}...` : undefined, san: p.san, label: `After ${moveText(p)}` }));

/** The refutation line from the position after the reader's move: steps (that position first) and move list items. */
function refutationLine(after: string, reply: string[], playedText: string): BoardView['line'] {
	if (!reply.length) return null;
	const game = new Chess(after);
	const steps: Step[] = [{ fen: after, marks: [], label: `After ${playedText} · what could happen next`, arrows: arrow(playLine(after, [reply[0]])?.uci[0], 'refute') }];
	const moves: MoveItem[] = [];
	for (const [i, san] of reply.entries()) {
		const white = game.turn() === 'w';
		const n = game.moveNumber();
		const m = game.move(san);
		const text = `${n}${white ? '.' : '...'}${m.san}`;
		moves.push({ num: white ? `${n}.` : i === 0 ? `${n}...` : undefined, san: m.san, label: `After ${text}, the engine's line` });
		steps.push({ fen: m.after, marks: [m.from, m.to], markClass: LAST, label: `After ${text} · engine line` });
	}
	return { steps, moves };
}

const squares = (uci?: string) => (uci ? [uci.slice(0, 2), uci.slice(2, 4)] : []);

/** Writes a review's six texts into a card (the rule-based one, or the AI's after it passed the checks). */
export function fillReview(card: HTMLElement, review: Review) {
	for (const key of REVIEW_KEYS) card.querySelector(`[data-role="${key}"]`)!.textContent = review[key];
}

/** "13.Nxc6–17.Qd1": a slide starts and ends with the user's move, so the stretch has an odd number of plies. */
function slideSpan(slide: NonNullable<PositionFacts['slide']>, user: Color): string {
	const n = Number(slide.from.split(' ')[5]);
	const dot = user === 'w' ? '.' : '...';
	return `${n}${dot}${slide.moves[0]}–${n + (slide.moves.length - 1) / 2}${dot}${slide.moves.at(-1)}`;
}

/** The graph on screen and its review, so the opening's scores can be added after the cards. */
let shown: { graph: ReturnType<typeof drawGraph>; result: Extract<AnalyzeResult, { kind: 'done' }>; user: Color } | null = null;

/**
 * Adds the opening's scores (a quicker search, for the graph only) to the graph on screen. `opening[i]` is the verdict
 * before ply i; the review's own scores win where both exist, and turning points never see these.
 */
export function fillOpening(result: Extract<AnalyzeResult, { kind: 'done' }>, opening: (Eval | undefined)[]) {
	if (shown?.result !== result) return; // a newer review replaced it
	const merged = Array.from({ length: result.plies.length + 1 }, (_, i) => result.evals[i] ?? opening[i]);
	shown.graph.setScores(userScores(result.plies, merged, shown.user));
}

export function renderResults(
	root: HTMLElement,
	list: HTMLElement,
	result: Extract<AnalyzeResult, { kind: 'done' }>,
	user: Color,
	open: (card: HTMLElement, view: BoardView, show: (index: number) => void) => void,
): GameFacts {
	const tpl = root.querySelector<HTMLTemplateElement>('#ir-card')!;
	const positions: PositionFacts[] = [];
	const cards: HTMLElement[] = [];
	const views: BoardView[] = [];
	const marks: GraphMark[] = [];
	/** the user's moves at each card (every one of a slide's) with the engine's best there, for the repeated-idea line */
	const spots: { fen: string; best: string }[] = [];
	list.replaceChildren();
	const steps = gameSteps(result.plies);
	const moves = gameMoves(result.plies);

	for (const swing of result.swings) {
		const input = swingInput(swing, positions.length + 1, result.plies[swing.ply.index + 1]?.san);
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
		card.querySelector('[data-role="line"]')!.textContent = f.slide ? `${slideSpan(f.slide, user)} · ${evalChange({ evalBefore: f.slide.evalStart, evalAfter: f.slide.evalEnd })} · slow slide` : `${f.movePrefix}${f.played} · ${evalChange(f)} · ${f.tag}`;
		card.querySelector('[data-role="chips"]')!.replaceChildren(
			...keyImbalances(f, f.plan).map((i) => {
				const li = document.createElement('li');
				li.className = 'ir-chip';
				li.dataset.favours = i.favours;
				li.textContent = chipLabel(i, user);
				return li;
			}),
		);
		fillReview(card, ruleReview(f, user));
		// thinking step 1: what the opponent would play if it were their move
		const idea = ideaLine(f);
		card.querySelector('[data-role="idea"]')!.textContent = idea ?? '';
		for (const el of card.querySelectorAll<HTMLElement>('[data-role="idea"], [data-role="idea-label"]')) el.hidden = !idea;
		// the target setup: the plan's engine line up to the setup, stopped before the opponent gains anything
		const target = card.querySelector<HTMLElement>('[data-role="target"]')!;
		target.hidden = !f.plan?.setup.length;
		if (f.plan?.setup.length) {
			const svg = target.querySelector<SVGSVGElement>('.chess-board')!;
			const caption = target.querySelector('figcaption')!;
			const end = formatLine(f.fen, lineToSan(f.fen, f.plan.setup));
			drawBoard(svg, f.plan.target, [], user === 'b');
			caption.id = `ir-target-${f.id}`;
			caption.textContent = `Your target setup: after ${end}`;
			svg.setAttribute('aria-describedby', caption.id);
			svg.setAttribute('aria-label', `Your target setup, ${user === 'b' ? 'Black' : 'White'} at the bottom`);
		}
		// the thinking step this move skipped: above the headline, and marked in the checklist
		const skipped = step(f.step);
		card.querySelector('[data-role="step"]')!.textContent = `Step ${skipped.n} skipped · ${skipped.name}`;
		card.querySelectorAll<HTMLElement>('.ir-steps li').forEach((li) => {
			const on = Number(li.dataset.step) === skipped.n;
			li.toggleAttribute('data-skipped', on);
			li.querySelector<HTMLElement>('.tag')!.hidden = !on;
		});
		const start = swing.ply.index;
		// before the reader's move: their move (grey) and the engine's best (sun); after it: the opponent's refutation (red)
		const turning: Step = {
			...steps[start],
			arrows: [...arrow(swing.ply.uci, 'played'), ...arrow(playLine(f.fen, [f.best])?.uci[0], 'best')],
			label: `Before ${f.movePrefix}${f.played} · your move`,
		};
		const refuted: Step = { ...steps[start + 1], arrows: arrow(playLine(swing.ply.after, f.reply.slice(0, 1))?.uci[0], 'refute') };
		views.push({
			steps: steps.map((st, i) => (i === start ? turning : i === start + 1 ? refuted : st)),
			start,
			moves,
			line: refutationLine(swing.ply.after, f.reply, `${f.movePrefix}${f.played}`),
			index: views.length,
			count: 0, // set below, once every card is in
			flip: user === 'b',
		});
		cards.push(card);
		list.append(card);
		const first = swing.slide?.first ?? swing.ply;
		for (const p of result.plies.slice(first.index, (swing.slide?.last ?? swing.ply).index + 1))
			if (p.color === user && result.evals[p.index]?.pv[0]) spots.push({ fen: p.before, best: result.evals[p.index]!.pv[0] });
		marks.push({ from: first.index, to: (swing.slide?.last ?? swing.ply).index + 1, at: swing.ply.index + 1, move: `${swing.ply.moveNumber}${swing.ply.color === 'w' ? '.' : '…'}${swing.ply.san}` });
	}

	const graphWrap = root.querySelector<HTMLElement>('[data-role="graph"]')!;
	graphWrap.querySelector<HTMLElement>('[data-role="graph-hint"]')!.hidden = !cards.length;
	const graph = drawGraph(graphWrap, userScores(result.plies, result.evals, user), moveTicks(result.plies), marks, user === 'w' ? 'White' : 'Black', (i) => {
		show(i);
		cards[i].scrollIntoView({ block: 'start' });
	});
	shown = { graph, result, user };
	const show = (i: number) => {
		graph.select(i);
		cards.forEach((c, j) => {
			c.querySelector('.ir-row')!.setAttribute('aria-expanded', String(i === j));
			c.querySelector<HTMLElement>('.ir-panel')!.hidden = i !== j;
			c.classList.toggle('is-open', i === j);
			if (i === j) open(c, views[j], show);
		});
	};
	views.forEach((v) => (v.count = views.length));
	const summary = root.querySelector<HTMLElement>('[data-role="steps"]')!;
	summary.textContent = stepSummary(positions.map((f) => f.step)) ?? '';
	summary.hidden = !positions.length;
	const pattern = root.querySelector<HTMLElement>('[data-role="pattern"]')!;
	const text = [patternLine(positions), repeatedIdea(spots)].filter(Boolean).join(' ') || null;
	const ending = root.querySelector<HTMLElement>('[data-role="ending"]')!;
	ending.textContent = endingLine(result.headers, user, userCp(result.plies, result.evals, user, result.plies.length)) ?? '';
	ending.hidden = !ending.textContent;
	pattern.textContent = text ?? '';
	pattern.hidden = !text;
	cards.forEach((c, i) => c.querySelector('.ir-row')!.addEventListener('click', () => show(i)));
	if (cards.length) show(0);
	return { side: user, positions };
}
