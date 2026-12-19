// Games and evals for the Imbalance Review tests.
import type { Ply } from '../game';
import type { Eval } from '../swings';

/** The mockup position (White to move, move 18): e5 outpost for White, bad light bishop for Black. */
export const MOCKUP_FEN = '2r2rk1/pp1bq1pp/4pn2/1B1p1p2/3P1P2/2P1PN2/PP2Q1PP/2R2RK1 w - - 0 18';

/** A legal game that reaches MOCKUP_FEN after 17...Rac8 (only the halfmove clock differs), then 18.Bxd7. */
export const MOCKUP_GAME =
	'1. d4 Nf6 2. e3 e6 3. c3 c5 4. f4 d6 5. Nf3 Be7 6. Nbd2 O-O 7. Ne5 c4 8. Bxc4 Ne4 9. Bb5 Nxd2 10. Bxd2 f5 ' +
	'11. O-O Nd7 12. Be1 Qe8 13. Bh4 d5 14. Bxe7 Qxe7 15. Nf3 Nf6 16. Qe2 Bd7 17. Rac1 Rac8 18. Bxd7 Nxd7 ' +
	'19. Rc2 Nf6 20. Rfc1 a6 21. Ne5 Nd7 22. Nxd7 Qxd7';

/** Morphy vs Duke Karl / Count Isouard, Paris 1858 (the "Opera game"); ends in mate. */
export const OPERA_GAME =
	'1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 ' +
	'10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#';

/** Anderssen vs Kieseritzky, London 1851 (the "Immortal game"). */
export const IMMORTAL_GAME =
	'1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 ' +
	'11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ ' +
	'20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7#';

/** A reader's real game, played as Black; Stockfish's three turning points are 16...Qf6, 18...c5 and 19...cxd4. */
export const READER_GAME_BLACK = `1. d4 d5 2. c4 e6 3. cxd5 exd5 4. Nc3 Nf6 5. Nf3 Bb4 6. Bg5 O-O 7. e3 Bg4
8. h3 Bh5 9. g4 Bg6 10. Bd3 Nc6 11. Bxg6 fxg6 12. Ne5 Nxe5 13. dxe5 h6
14. exf6 hxg5 15. fxg7 Kxg7 16. O-O Qf6 17. Qd4 Qxd4 18. exd4 c5 19. Nxd5
cxd4 20. Nxb4 a5 21. Nd3 1-0`;
/** The lite engine's verdicts (go depth 18 movetime 1500) around those moves, White's view, lines cut to 6 plies; for evalsFor. */
export const READER_MARKS = { 31: -6, 32: 474, 35: -15, 36: 169, 37: 165, 38: 547 };
export const READER_PVS = {
	31: ['b4c3', 'b2c3', 'c7c6', 'a2a4', 'd8f6', 'a1c1'],
	32: ['c3d5', 'f6e5', 'd5b4', 'a8d8', 'd1c2', 'f8h8'],
	35: ['c7c6', 'a1d1', 'f8f4', 'd1d3', 'a8e8', 'd3e3'],
	36: ['c3d5', 'a8d8', 'd5b4', 'c5b4', 'f1d1', 'd8d5'],
	37: ['a8d8', 'd5b4', 'c5b4', 'f1d1', 'd8d5', 'a1c1'],
	38: ['d5b4', 'a7a5', 'b4c2', 'f8d8', 'f1d1', 'd4d3'],
};
export const SCHOLARS_MATE = '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#';

/**
 * Evals for every position of a game from White-point-of-view centipawns. `marks` sets a position's score;
 * positions without one keep the previous score. `pvs` adds a best line to a position.
 */
export function evalsFor(plies: Ply[], marks: Record<number, number>, pvs: Record<number, string[]> = {}): Eval[] {
	const out: Eval[] = [];
	let white = 0;
	for (let i = 0; i <= plies.length; i++) {
		if (i in marks) white = marks[i];
		const toMove = i < plies.length ? plies[i].color : plies[plies.length - 1].color === 'w' ? 'b' : 'w';
		out.push({ cp: toMove === 'w' ? white : -white, pv: pvs[i] ?? [] });
	}
	return out;
}
