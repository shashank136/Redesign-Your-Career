// The evaluation graph's numbers: the user's score at every position, and where the move numbers go. Drawing: scripts/imbalance-review/graph.ts.
import type { Color, Ply } from './game';
import { MATE_CP, type Eval } from './swings';

/** Scores past this many pawns are drawn at the edge. */
export const GRAPH_CLAMP = 5;

/**
 * The user's score in pawns at each position (index 0 = before the first move, last = after the final move),
 * or null where the engine didn't look (the opening). A mate counts as ±GRAPH_CLAMP.
 */
export function userScores(plies: Ply[], evals: (Eval | undefined)[], user: Color): (number | null)[] {
	return Array.from({ length: plies.length + 1 }, (_, i) => {
		const cp = userCp(plies, evals, user, i);
		if (cp === null) return null;
		return Math.abs(cp) >= MATE_CP ? Math.sign(cp) * GRAPH_CLAMP : cp / 100;
	});
}

/** The user's score in centipawns at position i (plies.length = after the final move), or null where the engine didn't look. */
export function userCp(plies: Ply[], evals: (Eval | undefined)[], user: Color, i: number): number | null {
	const e = evals[i];
	if (!e) return null;
	const mover: Color = i < plies.length ? plies[i].color : plies[i - 1].color === 'w' ? 'b' : 'w';
	return mover === user ? e.cp : -e.cp;
}

/** Move numbers 1, 5, 10, 15… under the graph, each at the position after White's move with that number. */
export function moveTicks(plies: Ply[]): { n: number; at: number }[] {
	return plies.filter((p) => p.color === 'w' && (p.moveNumber === 1 || p.moveNumber % 5 === 0)).map((p) => ({ n: p.moveNumber, at: p.index + 1 }));
}
