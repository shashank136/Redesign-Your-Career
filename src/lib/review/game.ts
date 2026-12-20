// Reads a pasted PGN into plies for the Imbalance Review. Shared by the browser tool and its tests.
import { Chess } from 'chess.js';

export type Color = 'w' | 'b';

export interface Ply {
	/** 0-based ply number; also the index of the position before it */
	index: number;
	moveNumber: number;
	color: Color;
	san: string;
	/** e.g. e2e4, e7e8q */
	uci: string;
	/** FEN before and after the move */
	before: string;
	after: string;
}

/** `headers`: the PGN's tag pairs (Result, Termination …), for how the game ended */
export type ParsedGame = { plies: Ply[]; headers: Record<string, string> } | { error: string };

const SIDE = { w: 'White', b: 'Black' } as const;

/** Parses a PGN. A bad game gives a message that names the move, e.g. "Move 12 (White): "Nf7" isn't legal there." */
export function parseGame(pgn: string): ParsedGame {
	const game = new Chess();
	try {
		game.loadPgn(pgn.trim());
	} catch (e) {
		const move = /Invalid move in PGN: (\S+)/.exec(e instanceof Error ? e.message : '')?.[1];
		if (move) return { error: `Move ${game.moveNumber()} (${SIDE[game.turn()]}): "${move}" isn't legal there.` };
		return { error: "That doesn't read as a PGN. Paste the moves, e.g. 1. e4 e5 2. Nf3 Nc6." };
	}
	const moves = game.history({ verbose: true });
	if (!moves.length) return { error: 'Paste a game in PGN format first.' };
	return {
		headers: game.getHeaders() as Record<string, string>,
		plies: moves.map((m, index) => ({
			index,
			moveNumber: Number(m.before.split(' ')[5]),
			color: m.color,
			san: m.san,
			uci: m.lan,
			before: m.before,
			after: m.after,
		})),
	};
}
