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
/** A slow slide: at least SLIDE_MOVES (at most SLIDE_MAX) of the user's moves in a row, none a big drop, losing SLIDE_DROP win-% points between them. */
export const SLIDE_MOVES = 3;
export const SLIDE_MAX = 5;
export const SLIDE_DROP = 10;
/** Positions already decided (mover under 27%, about −2.7, or over 90%) are skipped: a lost position is no turning point. */
export const DECIDED_LOW = 27;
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
	/** a slow slide: `ply` is its costliest move (the card is anchored there); the stretch's first and last moves, every move of it (UCI) and the user's score before and after it */
	slide?: { first: Ply; last: Ply; moves: string[]; startCp: number; endCp: number };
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
	const all: Swing[] = []; // every reviewed move of the user's, the engine's own choices too, for slow slides
	for (const ply of plies) {
		if (ply.color !== user || ply.moveNumber <= OPENING_MOVES) continue;
		const before = evals[ply.index];
		const after = evals[ply.index + 1];
		if (!before || !after) continue;
		const winBefore = winPercent(before.cp);
		const winAfter = 100 - winPercent(after.cp);
		const swing: Swing = { ply, before, after, winBefore, winAfter, drop: winBefore - winAfter, tag: 'positional' };
		all.push(swing);
		if (before.pv[0] !== ply.uci) candidates.push(swing); // the engine's own first choice is never a turning point
	}
	const live = candidates.filter((s) => s.winBefore >= DECIDED_LOW && s.winBefore <= DECIDED_HIGH);
	const bySize = (a: Swing, b: Swing) => b.drop - a.drop;
	let picked = live.filter((s) => s.drop >= MIN_DROP).sort(bySize).slice(0, MAX_SWINGS);
	const firstBig = Math.min(Infinity, ...picked.map((s) => s.ply.index));
	const slide = picked.length < MAX_SWINGS ? findSlide(all, plies, evals, firstBig) : null;
	const closest = picked.length === 0 && !slide;
	if (closest) picked = (live.length ? live : candidates).sort(bySize).slice(0, 1);
	return {
		closest,
		swings: [...picked.map((s) => ({ ...s, tag: tagSwing(s.ply.after, s.after.pv, s.ply.before) })), ...(slide ? [slide] : [])].sort((a, b) => a.ply.index - b.ply.index),
	};
}

/**
 * The slow slide that hurt most before the game's first big drop (anywhere when there is none): SLIDE_MOVES to SLIDE_MAX of the
 * user's moves in a row, none a big drop and all played while the game was still open, whose drops add up to SLIDE_DROP or
 * more, starting and ending with a move that lost something (the first one not the engine's choice). Null when there is none.
 */
export function findSlide(moves: Swing[], plies: Ply[], evals: (Eval | undefined)[], before = Infinity): Swing | null {
	let best: { from: number; to: number; sum: number } | null = null;
	for (let i = 0; i < moves.length; i++)
		for (let n = SLIDE_MOVES; n <= SLIDE_MAX && i + n <= moves.length; n++) {
			const run = moves.slice(i, i + n);
			const a = run[0];
			const z = run[n - 1];
			if (z.ply.index >= before || z.ply.moveNumber - a.ply.moveNumber !== n - 1) break; // past the big drop, or a gap
			if (run.some((m) => m.drop >= MIN_DROP || m.winBefore < DECIDED_LOW || m.winBefore > DECIDED_HIGH)) break; // a big drop, or the game already decided
			if (a.drop <= 0 || z.drop <= 0 || a.before.pv[0] === a.ply.uci) continue;
			const sum = run.reduce((t, m) => t + m.drop, 0);
			if (sum >= SLIDE_DROP && (!best || sum > best.sum)) best = { from: i, to: i + n - 1, sum };
		}
	if (!best) return null;
	const a = moves[best.from];
	const z = moves[best.to];
	const end = evals[z.ply.index + 1]!;
	// the card is anchored on the costliest move of the stretch: its board, idea, plan and better move
	const worst = moves.slice(best.from, best.to + 1).reduce((w, m) => (m.drop > w.drop ? m : w));
	return {
		...worst,
		winBefore: a.winBefore,
		winAfter: z.winAfter,
		drop: best.sum,
		tag: 'positional',
		slide: { first: a.ply, last: z.ply, moves: plies.slice(a.ply.index, z.ply.index + 1).map((p) => p.uci), startCp: a.before.cp, endCp: -end.cp },
	};
}
