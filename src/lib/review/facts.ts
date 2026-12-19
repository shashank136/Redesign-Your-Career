// The chess facts behind one turning point. Built from a small input (FEN, moves, evals) by the same code in
// the browser and in /api/review, so the server never trusts imbalances or tags sent by a client.
import { Chess } from 'chess.js';
import type { Color } from './game';
import { detectImbalances, detectMoveEffects, detectTactics, type Imbalance, type MoveEffect, type Tactic } from './imbalances';
import { skippedStep, type StepNumber } from './steps';
import { lineToSan, tagSwing, type Swing, type SwingTag } from './swings';

/** At most this many moves of the engine line are kept. */
export const MAX_LINE = 6;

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
	const tag = tagSwing(after, reply.uci, input.fen);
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
		effects: detectMoveEffects(input.fen, played.uci[0], line.uci[0], tag === 'tactical'),
		tactics: detectTactics(input.fen, played.uci[0]),
	};
	return { ...facts, step: skippedStep(facts) };
}

/** The input for a turning point found in the browser; null when the engine gave no line. */
export function swingInput(swing: Swing, id: number): PositionInput | null {
	const line = lineToSan(swing.ply.before, swing.before.pv.slice(0, MAX_LINE));
	if (!line.length) return null;
	const reply = lineToSan(swing.ply.after, swing.after.pv.slice(0, MAX_LINE));
	return { id, fen: swing.ply.before, played: swing.ply.san, line, reply, evalBefore: swing.before.cp, evalAfter: -swing.after.cp };
}
