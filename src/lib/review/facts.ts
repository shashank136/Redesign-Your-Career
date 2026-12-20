// The chess facts behind one turning point. Built from a small input (FEN, moves, evals) by the same code in
// the browser and in /api/review, so the server never trusts imbalances or tags sent by a client.
import { Chess } from 'chess.js';
import type { Color } from './game';
import { detectImbalances, detectMoveEffects, detectTactics, type Imbalance, type MoveEffect, type Tactic } from './imbalances';
import { describeIdea, extractPlan, ideaFen, longMove, PLAN_PLIES, type Plan } from './plans';
import { missedTactic, skippedStep, type StepNumber } from './steps';
import { lineToSan, tagSwing, type Swing, type SwingTag } from './swings';

/** At most this many moves of the engine line are kept. */
export const MAX_LINE = 6;
/** At most this many moves of the opponent's idea line are kept (enough to see a piece route). */
export const MAX_IDEA = 10;
/** MultiPV lines kept for the plan. */
export const MAX_PLAN_LINES = 3;

/** What the client sends for each turning point: nothing but chess. */
export interface PositionInput {
	id: number;
	/** position before the user's move */
	fen: string;
	/** the move played, SAN */
	played: string;
	/** the engine's line from `fen`, SAN; line[0] is the best move */
	line: string[];
	/** the engine's line after the move played (the opponent's best reply first), SAN; empty when the game is over */
	reply: string[];
	/** the opponent's move actually played next in the game, SAN; missing at the game's last move */
	next?: string;
	/** centipawns from the user's point of view, before and after the move played */
	evalBefore: number;
	evalAfter: number;
	/** the engine's line with the opponent to move instead (from ideaFen(fen)), SAN: their idea; empty or missing when the user was in check */
	idea?: string[];
	/** positional turning points: the engine's 3 best lines from `fen` (MultiPV, at most PLAN_PLIES each), SAN */
	planLines?: string[][];
	/**
	 * A slow slide (swings.ts): the rest of the input is its costliest move. `from` is the position before the stretch, `moves` every
	 * move of it (SAN, starting and ending with the user's), and the user's evals before and after it. Browser only: never sent to /api/review.
	 */
	slide?: { from: string; moves: string[]; evalStart: number; evalEnd: number };
}

export interface PositionFacts extends PositionInput {
	moveNumber: number;
	/** "18." or "18..." */
	movePrefix: string;
	best: string;
	tag: SwingTag;
	/** the better move's tactic ("winning the e5 pawn"), on a card that was positional; the card then counts as tactical, step 3 */
	missed?: string;
	/** the played move and the better move both capture on the same square: only the recapturing piece was wrong */
	recapture?: boolean;
	imbalances: Imbalance[];
	effects: MoveEffect[];
	/** loose pieces and forks behind the effects, with their squares */
	tactics: Tactic[];
	/** the thinking step (steps.ts) this move skipped */
	step: StepNumber;
	/** the opponent's idea in words ("…f7-f5, opening the f-file"), and its first move in UCI; null without one */
	ideaText: string | null;
	ideaUci: string | null;
	/** the plan the MultiPV lines share (plans.ts); null for tactical turning points */
	plan: Plan | null;
}

export interface GameFacts {
	side: Color;
	positions: PositionFacts[];
}

/** Plays a SAN line from `fen`: UCI and canonical SAN for each move, or null if any move isn't legal in turn. */
export function playLine(fen: string, line: string[]): { uci: string[]; san: string[] } | null {
	const game = new Chess(fen);
	const uci: string[] = [];
	const san: string[] = [];
	for (const move of line) {
		try {
			const m = game.move(move);
			uci.push(m.lan);
			san.push(m.san);
		} catch {
			return null;
		}
	}
	return { uci, san };
}

/** Builds the facts for a checked input, with moves in canonical SAN. Throws if a move isn't legal; validate.ts checks first. */
export function buildFacts(input: PositionInput): PositionFacts {
	const game = new Chess(input.fen);
	const side = game.turn();
	const played = playLine(input.fen, [input.played]);
	const line = playLine(input.fen, input.line);
	if (!played || !line || !line.uci.length) throw new Error('illegal move in facts');
	const moveNumber = game.moveNumber();
	const after = game.move(played.san[0]).after;
	const reply = playLine(after, input.reply);
	if (!reply) throw new Error('illegal move in facts');
	const tag = input.slide ? 'positional' : tagSwing(after, reply.uci, input.fen);
	const passed = ideaFen(input.fen);
	const idea = passed && input.idea?.length ? playLine(passed, input.idea) : null;
	const lines = (input.planLines ?? []).map((l) => playLine(input.fen, l));
	if ((input.idea?.length && !idea) || lines.some((l) => !l)) throw new Error('illegal move in facts');
	const facts: Omit<PositionFacts, 'step'> = {
		...input,
		played: played.san[0],
		line: line.san,
		reply: reply.san,
		moveNumber,
		movePrefix: `${moveNumber}${side === 'w' ? '.' : '...'}`,
		best: line.san[0],
		tag,
		imbalances: detectImbalances(input.fen, side),
		effects: detectMoveEffects(input.fen, played.uci[0], line.uci[0], tag === 'tactical', reply.uci[0]),
		tactics: detectTactics(input.fen, played.uci[0], reply.uci, input.next ? playLine(input.fen, [input.played, input.next])?.uci[1] : undefined),
		idea: idea?.san ?? [],
		planLines: lines.map((l) => l!.san),
		ideaText: idea ? describeIdea(passed!, idea.uci) : null,
		ideaUci: idea?.uci[0] ?? null,
		plan: tag === 'positional' ? extractPlan(input.fen, lines.map((l) => l!.uci), idea?.uci, slideMoves(input.slide), line.uci) : null,
	};
	// a slide is a plan missing over several moves: the imbalances step
	// a quiet-looking card whose better move was a tactic: step 3, and the headline names it (only when no move effect says more)
	const [mine, best] = [played.uci[0], line.uci[0]].map((uci) => new Chess(input.fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }));
	const recapture = !!mine.captured && !!best.captured && mine.to === best.to;
	// a card that names a tactic the move allowed is a tactical card: blunder check (step 6)
	if (!input.slide && input.reply.length && facts.tactics.some((t) => t.effect === 'allowed_fork' || t.effect === 'allowed_discovered')) return { ...facts, tag: 'tactical', step: 6 };
	const missed = !input.slide && !recapture && tag === 'positional' && !facts.effects.length ? missedTactic(input.fen, line.san, [played.san[0], ...reply.san]) : null;
	if (missed) return { ...facts, tag: 'tactical', missed, step: 3 };
	const full = recapture ? { ...facts, recapture } : facts;
	return { ...full, step: input.slide ? 4 : skippedStep(full) };
}

/** The user's moves in a slow slide, in long form ("Ne5-c6"), for the plan to leave out. */
function slideMoves(slide?: PositionInput['slide']): string[] {
	if (!slide) return [];
	const game = new Chess(slide.from);
	return slide.moves.map((san) => game.move(san)).filter((_, i) => i % 2 === 0).map(longMove);
}

/** The input for a turning point found in the browser; null when the engine gave no line. */
export function swingInput(swing: Swing, id: number, next?: string): PositionInput | null {
	const line = lineToSan(swing.ply.before, swing.before.pv.slice(0, MAX_LINE));
	if (!line.length) return null;
	const reply = lineToSan(swing.ply.after, swing.after.pv.slice(0, MAX_LINE));
	const passed = ideaFen(swing.ply.before);
	const idea = passed && swing.threat ? lineToSan(passed, swing.threat.pv.slice(0, MAX_IDEA)) : [];
	const planLines = (swing.lines ?? []).slice(0, MAX_PLAN_LINES).map((l) => lineToSan(swing.ply.before, l.slice(0, PLAN_PLIES))).filter((l) => l.length);
	const s = swing.slide;
	const slide = s ? { slide: { from: s.first.before, moves: lineToSan(s.first.before, s.moves), evalStart: s.startCp, evalEnd: s.endCp } } : {};
	return { id, fen: swing.ply.before, played: swing.ply.san, line, reply, ...(next ? { next } : {}), evalBefore: swing.before.cp, evalAfter: -swing.after.cp, idea, planLines, ...slide };
}
