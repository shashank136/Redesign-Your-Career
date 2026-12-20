// PGN → engine verdicts → turning points. The engine is passed in, so tests can use known evals.
import { parseGame, type Color, type Ply } from './game';
import { ideaFen } from './plans';
import { findSwings, OPENING_MOVES, type Eval, type Swing } from './swings';

/** Games shorter than this many moves are not reviewed. */
export const MIN_MOVES = 10;
/** MultiPV lines searched for a plan. */
export const PLAN_LINES = 3;

/** With `multipv` above 1 the engine also returns that many lines, best first (engine.ts). */
export type Evaluate = (fen: string, signal?: AbortSignal, multipv?: number) => Promise<Eval & { lines?: string[][] }>;

export interface Progress {
	/** positions analysed so far, and how many in all */
	done: number;
	total: number;
	/** the move being analysed, for "Analyzing move N of M" */
	moveNumber: number;
	lastMove: number;
	/** after the game itself: the opponent's idea at each turning point, then the plans at the positional ones */
	stage?: 'ideas' | 'plans';
}

export type AnalyzeResult =
	| { kind: 'error'; message: string }
	| { kind: 'short'; message: string }
	| { kind: 'done'; plies: Ply[]; headers: Record<string, string>; swings: Swing[]; closest: boolean; /** engine verdict per position (index i = before ply i, last = the final position), side to move's view; empty in the opening */ evals: (Eval | undefined)[] };

/** Throws an AbortError if `signal` is aborted, including while a position is being analysed. */
export async function analyzeGame(pgn: string, user: Color, evaluate: Evaluate, onProgress?: (p: Progress) => void, signal?: AbortSignal): Promise<AnalyzeResult> {
	const parsed = parseGame(pgn);
	if ('error' in parsed) return { kind: 'error', message: parsed.error };
	const { plies, headers } = parsed;
	const lastMove = plies[plies.length - 1].moveNumber;
	if (lastMove < MIN_MOVES) return { kind: 'short', message: `This game is under ${MIN_MOVES} moves, so there's nothing past the opening to review.` };

	// Only positions after the opening are needed: before and after each of the user's later moves.
	const first = plies.findIndex((p) => p.moveNumber > OPENING_MOVES);
	const fens = [...plies.slice(first).map((p) => p.before), plies[plies.length - 1].after];
	const evals: (Eval | undefined)[] = [];
	for (const [i, fen] of fens.entries()) {
		signal?.throwIfAborted();
		onProgress?.({ done: i, total: fens.length, moveNumber: plies[first + i]?.moveNumber ?? lastMove, lastMove });
		evals[first + i] = await evaluate(fen, signal);
	}
	signal?.throwIfAborted();
	onProgress?.({ done: fens.length, total: fens.length, moveNumber: lastMove, lastMove });
	const found = findSwings(plies, evals, user);
	// Thinking step 1: the same search with the opponent to move shows what they want to do next.
	for (const swing of found.swings) {
		const fen = ideaFen(swing.ply.before);
		if (!fen) continue;
		onProgress?.({ done: fens.length, total: fens.length, moveNumber: swing.ply.moveNumber, lastMove, stage: 'ideas' });
		swing.threat = await evaluate(fen, signal);
	}
	// The plan: three engine lines from the position before a positional turning point, read for shared themes (plans.ts).
	for (const swing of found.swings) {
		if (swing.tag !== 'positional') continue;
		onProgress?.({ done: fens.length, total: fens.length, moveNumber: swing.ply.moveNumber, lastMove, stage: 'plans' });
		swing.lines = (await evaluate(swing.ply.before, signal, PLAN_LINES)).lines;
	}
	signal?.throwIfAborted();
	return { kind: 'done', plies, headers, ...found, evals };
}
