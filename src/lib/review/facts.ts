// The chess facts behind one turning point. Built from a small input (FEN, moves, evals) by the same code in
// the browser and in /api/review, so the server never trusts imbalances or tags sent by a client.
import { Chess } from 'chess.js';
import type { Color } from './game';
import { detectImbalances, detectMoveEffects, detectTactics, type Imbalance, type MoveEffect, type Tactic } from './imbalances';
import { describeIdea, extractPlan, ideaFen, longMove, PLAN_PLIES, type Plan } from './plans';
import { skippedStep, type StepNumber } from './steps';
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
	/** centipawns from the user's point of view, before and after the move played */
	evalBefore: number;
	evalAfter: number;
	/** the engine's line with the opponent to move instead (from ideaFen(fen)), SAN: their idea; empty or missing when the user was in check */
	idea?: string[];
	/** positional turning points: the engine's 3 best lines from `fen` (MultiPV, at most PLAN_PLIES each), SAN */
	planLines?: string[][];
	/** a slow slide (swings.ts): every move of the stretch from `fen`, SAN, starting and ending with the user's; `evalAfter` is after the last one. Browser only: never sent to /api/review */
	slide?: string[];
	/** a slow slide's costliest move, as its own turning point (no idea or plan lines): "better" is anchored on it */
	worst?: PositionInput;
}

export interface PositionFacts extends PositionInput {
	moveNumber: number;
	/** "18." or "18..." */
	movePrefix: string;
	best: string;
	tag: SwingTag;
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
	/** a slow slide's costliest move, with the plan of the whole stretch */
	worst?: PositionFacts;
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
	const { worst: _w, ...rest } = input;
	const facts: Omit<PositionFacts, 'step'> = {
		...rest,
		played: played.san[0],
		line: line.san,
		reply: reply.san,
		moveNumber,
		movePrefix: `${moveNumber}${side === 'w' ? '.' : '...'}`,
		best: line.san[0],
		tag,
		imbalances: detectImbalances(input.fen, side),
		effects: detectMoveEffects(input.fen, played.uci[0], line.uci[0], tag === 'tactical', reply.uci[0]),
		tactics: detectTactics(input.fen, played.uci[0]),
		idea: idea?.san ?? [],
		planLines: lines.map((l) => l!.san),
		ideaText: idea ? describeIdea(passed!, idea.uci) : null,
		ideaUci: idea?.uci[0] ?? null,
		plan: tag === 'positional' ? extractPlan(input.fen, lines.map((l) => l!.uci), idea?.uci, slideMoves(input.fen, input.slide)) : null,
	};
	const worst = input.worst ? buildFacts(input.worst) : undefined;
	if (worst) worst.plan = facts.plan; // its "covers e4" reasons come from the stretch's plan
	// a slide is a plan missing over several moves: the imbalances step
	return { ...facts, ...(worst ? { worst } : {}), step: input.slide ? 4 : skippedStep(facts) };
}

/** The user's moves in a slow slide, in long form ("Ne5-c6"), for the plan to leave out. */
function slideMoves(fen: string, slide?: string[]): string[] {
	if (!slide) return [];
	const game = new Chess(fen);
	return slide.map((san) => game.move(san)).filter((_, i) => i % 2 === 0).map(longMove);
}

/** The input for a turning point found in the browser; null when the engine gave no line. */
export function swingInput(swing: Swing, id: number): PositionInput | null {
	const line = lineToSan(swing.ply.before, swing.before.pv.slice(0, MAX_LINE));
	if (!line.length) return null;
	const reply = lineToSan(swing.ply.after, swing.after.pv.slice(0, MAX_LINE));
	const passed = ideaFen(swing.ply.before);
	const idea = passed && swing.threat ? lineToSan(passed, swing.threat.pv.slice(0, MAX_IDEA)) : [];
	const planLines = (swing.lines ?? []).slice(0, MAX_PLAN_LINES).map((l) => lineToSan(swing.ply.before, l.slice(0, PLAN_PLIES))).filter((l) => l.length);
	const w = swing.slide?.worst;
	const worstLine = w ? lineToSan(w.ply.before, w.before.pv.slice(0, MAX_LINE)) : [];
	const worst = w && worstLine.length ? { worst: { id, fen: w.ply.before, played: w.ply.san, line: worstLine, reply: lineToSan(w.ply.after, w.after.pv.slice(0, MAX_LINE)), evalBefore: w.before.cp, evalAfter: -w.after.cp } } : {};
	const slide = swing.slide ? { slide: lineToSan(swing.ply.before, swing.slide.moves), evalAfter: swing.slide.endCp, ...worst } : {};
	return { id, fen: swing.ply.before, played: swing.ply.san, line, reply, evalBefore: swing.before.cp, evalAfter: -swing.after.cp, idea, planLines, ...slide };
}
