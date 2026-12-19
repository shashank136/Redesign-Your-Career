// Turning points: win % from engine scores, the user's biggest drops, and whether the opponent's reply wins material.
import { Chess } from 'chess.js';
import type { Color, Ply } from './game';

/** A mate score counts as this many centipawns. */
export const MATE_CP = 10000;
/** Moves 1-8 are treated as opening theory and never reviewed. */
export const OPENING_MOVES = 8;
/** A drop must be at least this many win-% points to count as a turning point. */
export const MIN_DROP = 8;
export const MAX_SWINGS = 3;
/** Positions already decided (mover under 10% or over 90%) are skipped. */
const DECIDED_LOW = 10;
const DECIDED_HIGH = 90;

/** An engine verdict on a position, from the side to move's point of view. */
export interface Eval {
	cp: number;
	/** best line in UCI, e.g. ['f3e5', 'f6d7'] */
	pv: string[];
}

export type SwingTag = 'tactical' | 'positional';

export interface Swing {
	ply: Ply;
	/** engine verdict before the move (user to move) and after it (opponent to move) */
	before: Eval;
	after: Eval;
	/** the user's win % before and after the move */
	winBefore: number;
	winAfter: number;
	drop: number;
	tag: SwingTag;
	/** the engine's verdict with the opponent to move instead (their idea, plans.ts); missing when the user was in check */
	threat?: Eval;
	/** positional turning points: the engine's 3 best lines (MultiPV) from the position before the move, for the plan */
	lines?: string[][];
}

export interface SwingResult {
	swings: Swing[];
	/** true when nothing reached MIN_DROP and `swings` holds only the closest one */
	closest: boolean;
}

/** Win % for the side whose score this is. */
export const winPercent = (cp: number): number => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** White's material minus Black's, in pawns. */
function material(game: Chess): number {
	let sum = 0;
	for (const row of game.board()) for (const sq of row) if (sq) sum += (sq.color === 'w' ? 1 : -1) * VALUE[sq.type];
	return sum;
}

const uciMove = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** Plays a UCI line from a FEN and returns it in SAN; stops at the first move that isn't legal. */
export function lineToSan(fen: string, uci: string[]): string[] {
	const game = new Chess(fen);
	const out: string[] = [];
	for (const m of uci) {
		try {
			out.push(game.move(uciMove(m)).san);
		} catch {
			break;
		}
	}
	return out;
}

/**
 * Tactical when the opponent's best reply wins material: `fen` is the position after the user's move (opponent to move)
 * and `pv` the engine's line from there. Material is counted against `from`, the position before the user's move, so
 * recapturing what the user just took is no gain. It is compared after 4 plies of the line (or at the end of a shorter
 * one), which ends on the user's reply so a half-finished exchange doesn't count; a line that mates there is tactical too.
 */
export function tagSwing(fen: string, pv: string[], from = fen): SwingTag {
	const game = new Chess(fen);
	const sign = game.turn() === 'w' ? 1 : -1; // the opponent's point of view
	const start = sign * material(new Chess(from));
	for (const m of pv.slice(0, 4)) {
		try {
			game.move(uciMove(m));
		} catch {
			break;
		}
		if (game.isCheckmate()) return 'tactical';
	}
	return sign * material(game) - start >= 1 ? 'tactical' : 'positional';
}

/**
 * The user's turning points. `evals[i]` is the verdict on the position before ply i (evals[plies.length] is
 * the final position); entries may be missing for the opening. Returns up to 3 drops of MIN_DROP or more,
 * biggest first, then put back in game order. With none, returns the single biggest drop as `closest`
 * (or no swing at all when every move was the engine's first choice).
 */
export function findSwings(plies: Ply[], evals: (Eval | undefined)[], user: Color): SwingResult {
	const candidates: Swing[] = [];
	for (const ply of plies) {
		if (ply.color !== user || ply.moveNumber <= OPENING_MOVES) continue;
		const before = evals[ply.index];
		const after = evals[ply.index + 1];
		if (!before || !after || before.pv[0] === ply.uci) continue; // the engine's own first choice is never a turning point
		const winBefore = winPercent(before.cp);
		const winAfter = 100 - winPercent(after.cp);
		candidates.push({ ply, before, after, winBefore, winAfter, drop: winBefore - winAfter, tag: 'positional' });
	}
	const live = candidates.filter((s) => s.winBefore >= DECIDED_LOW && s.winBefore <= DECIDED_HIGH);
	const bySize = (a: Swing, b: Swing) => b.drop - a.drop;
	let picked = live.filter((s) => s.drop >= MIN_DROP).sort(bySize).slice(0, MAX_SWINGS);
	const closest = picked.length === 0;
	if (closest) picked = (live.length ? live : candidates).sort(bySize).slice(0, 1);
	return {
		closest,
		swings: picked.sort((a, b) => a.ply.index - b.ply.index).map((s) => ({ ...s, tag: tagSwing(s.ply.after, s.after.pv, s.ply.before) })),
	};
}
