import type { PositionInput } from '../facts';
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
/** Sämisch–Nimzowitsch, Copenhagen 1923 ("the Immortal Zugzwang Game"), reviewed as White. */
export const SAMISCH_GAME =
	'1. d4 Nf6 2. c4 e6 3. Nf3 b6 4. g3 Bb7 5. Bg2 Be7 6. Nc3 O-O 7. O-O d5 8. Ne5 c6 9. cxd5 cxd5 10. Bf4 a6 11. Rc1 b5 12. Qb3 Nc6 ' +
	'13. Nxc6 Bxc6 14. h3 Qd7 15. Kh2 Nh5 16. Bd2 f5 17. Qd1 b4 18. Nb1 Bb5 19. Rg1 Bd6 20. e4 fxe4 21. Qxh5 Rxf2 22. Qg5 Raf8 ' +
	'23. Kh1 R8f5 24. Qe3 Bd3 25. Rce1 h6 0-1';
/** Its real evals from move 9 on (Node's build of the browser's Stockfish, depth 18 / 1.5 s), White's point of view. */
export const SAMISCH_MARKS: Record<number, number> = {
	16: 85, 17: 6, 18: 5, 19: 0, 20: 40, 21: 32, 22: 31, 23: 0, 24: 27, 25: 9, 26: 9, 27: -43, 28: -46, 29: -91, 30: -96, 31: -107, 32: -15,
	33: -75, 34: -76, 35: -66, 36: -71, 37: -105, 38: -93, 39: -276, 40: -261, 41: -286, 42: -294, 43: -393, 44: -394, 45: -466, 46: -450,
	47: -623, 48: -558, 49: -592, 50: -567,
};
/** The position before 20.e4, and the engine's facts there (depth 16): its line, its reply to 20.e4, Black's idea and three plan lines. */
export const SAMISCH_E4 = {
	id: 1,
	fen: 'r4rk1/3q2pp/p2bp3/1b1p1p1n/1p1P4/6PP/PP1BPPBK/1NRQ2R1 w - - 4 20',
	played: 'e4',
	line: ['Bf3', 'Nf6', 'Bf4', 'Ne4', 'Bxd6', 'Qxd6'],
	reply: ['fxe4', 'Qxh5', 'Rxf2', 'a3', 'bxa3', 'bxa3'],
	evalBefore: -76,
	evalAfter: -215,
	idea: ['f4', 'Bf3', 'fxg3+', 'fxg3', 'Qf7', 'a3', 'bxa3', 'bxa3', 'Qg6'],
	planLines: [
		'Bf3 Nf6 Bf4 Ne4 Bxd6 Qxd6 Kg2 a5 e3 Rac8 Nd2 Qa6'.split(' '),
		'a3 a5 Bf3 Nf6 Bf4 Ne4 Qb3 Nxf2 axb4 axb4 Bxd5 exd5'.split(' '),
		'Qe1 a5 Bf3 Nf6 Bf4 Ne4 Nd2 a4 Bxd6 Qxd6 Bg2 a3'.split(' '),
	],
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

/** Ruy Lopez as White (lost on time while winning), with its headers; the three turning points' facts from the browser's 900k-node search. */
export const RUY_GAME = `[Result "0-1"]
[Termination "Tri-Apple won on time"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 dxc6 5. Nc3 Bd6 6. O-O Bg4 7. d3 Nf6 8. h3 Bh5 9. Bg5 O-O 10. Nb1 Re8 11. Nbd2 h6 12. Bh4 Be7 13. Qe1 Bd6 14. Qe3 Re6 15. Nc4 Qd7 16. Bxf6 Rxf6 17. Ncxe5 Bxe5 18. Nxe5 Qe6 19. f4 Qc8 20. Kh2 Re6 21. g4 f6 22. Nc4 Bf7 23. f5 Re8 24. Nd2 Qd7 25. Nf3 Rad8 26. a3 Qd6+ 27. Kg2 h5 28. g5 h4 29. Nxh4 fxg5 30. Qxg5 Qh6 31. Qxh6 gxh6 32. Rg1 Kh7 33. Kf3 Rg8 0-1`;
export const RUY_INPUTS: PositionInput[] = [{"id": 1, "fen": "r2qr1k1/1pp1bpp1/p1p2n1p/4p2b/4P2B/3P1N1P/PPPN1PP1/R2Q1RK1 w - - 2 13", "played": "Qe1", "line": ["g4", "Bg6", "Nxe5", "c5", "Ndc4", "Nd7"], "reply": ["Nd7", "Bxe7", "Qxe7", "Kh2", "a5", "a4"], "evalBefore": 218, "evalAfter": 11, "idea": ["Nh7", "Bxe7", "Qxe7", "Qe1", "Nf8", "Kh2", "f6", "Nh4", "Ne6", "g3"], "planLines": [["g4", "Bg6", "Nxe5", "c5", "Ndc4", "Nd7", "Bxe7", "Qxe7", "f4", "b5", "Nxd7", "bxc4"], ["Bxf6", "Bxf6", "g4", "Bg6", "Qe2", "Bg5", "Nxg5", "Qxg5", "Kg2", "Qe7", "Rh1", "Rad8"], ["Nc4", "Nd7", "Bxe7", "Qxe7", "g4", "Bg6", "Kh2", "Rad8", "Qe2", "Qf6", "Ne3", "Nf8"]]}, {"id": 2, "fen": "r5k1/1ppq1pp1/p1pbrn1p/4p2b/2N1P2B/3PQN1P/PPP2PP1/R4RK1 w - - 8 16", "played": "Bxf6", "line": ["g4", "Bxg4", "hxg4", "Nxg4", "Qe2", "Rg6"], "reply": ["Bxf3", "Bxg7", "Bxg2", "Kxg2", "Kxg7", "Qe2"], "evalBefore": 287, "evalAfter": 35, "idea": ["Nh7", "g4", "Bg6", "Bg3", "f6", "Nh4", "Bf7", "Nf5", "Bf8", "f4"], "planLines": [["g4", "Bxg4", "hxg4", "Nxg4", "Qe2", "Rg6", "Kh1", "Nf6", "Bg3", "Qh3+", "Nh2", "Nh5"], ["Bxf6", "Bxf3", "Bxg7", "Bxg2", "Kxg2", "Kxg7", "Kh2", "b5", "Nxd6", "Qxd6", "f4", "exf4"], ["Bg3", "Bxf3", "Qxf3", "Nh7", "a4", "Rae8", "a5", "Nf6", "Kh1", "Nh7", "Qg4", "Nf8"]]}, {"id": 3, "fen": "r5k1/1ppq1pp1/p1pb1r1p/4p2b/2N1P3/3PQN1P/PPP2PP1/R4RK1 w - - 0 17", "played": "Ncxe5", "line": ["Nfxe5", "Qe7", "f4", "g5", "Qg3", "Bc5+"], "reply": ["Qe6", "d4", "Re8", "Rae1", "c5", "d5"], "evalBefore": 319, "evalAfter": 53, "idea": ["Bxf3", "Kh2", "Bh5", "g3", "Re8", "Nxd6", "Rxd6", "f4", "exf4", "gxf4"], "planLines": [["Nfxe5", "Qe8", "Nxd6", "cxd6", "Nc4", "b5", "Nd2", "Bg6", "f4", "Bf5", "Rae1", "Bd7"], ["Ncxe5", "Qe6", "d4", "Re8", "Rae1", "c5", "d5", "Qc8", "g4", "c6", "Rd1", "Bxe5"], ["Nh4", "Bg6", "g4", "b5", "Nd2", "Bh7", "a4", "Rb8", "Nf5", "Bf8", "Kh2"]]}];

/** Played as Black, won on time while losing (−7.7 at the end): 24...Qd4 allows a discovered check, 27...Rxe4 a fork, 43...Rg3+ misses 43...Rh2+. */
export const GARUDA_GAME = `[Termination "garuda136 won on time"]
[Result "0-1"]

1. e4 e5 2. Bc4 Nf6 3. d3 Be7 4. f4 d5 5. exd5 exf4 6. Bxf4 O-O 7. Nf3 Re8 8. O-O Bc5+ 9. Kh1 Bg4 10. h3 Bh5 11. Nbd2 a6 12. Bg5 b5 13. Bxf6 Qxf6 14. Bb3 Qxb2 15. Ne4 Ba7 16. d6 cxd6 17. Nxd6 Re7 18. Ng5 Bxd1 19. Raxd1 h6 20. Ngxf7 Kh7 21. Bd5 Nc6 22. Bxc6 Rf8 23. Be4+ Kg8 24. Bd5 Qd4 25. Nxh6+ Kh7 26. Be4+ Kxh6 27. Rxf8 Rxe4 28. Nf5+ Kg6 29. Nxd4 Rxd4 30. c3 Ra4 31. Rd2 Be3 32. Rc2 Bc5 33. Rc8 Bd6 34. c4 Bg3 35. c5 Rf4 36. Kg1 Bf2+ 37. Kh2 Rf6 38. c6 Bd4 39. Ra8 Be5+ 40. g3 Rf3 41. Rxa6 Rxg3 42. Kh1 Rxh3+ 43. Kg2 Rg3+ 44. Kf1 Rxd3 45. c7+ Kh7 46. c8=R Rd1+ 0-1`;

/** The game's turning points at 900k nodes (as the browser sends them). */
export const GARUDA_INPUTS: PositionInput[] = [{"id": 1, "next": "Nxh6+", "fen": "5rk1/b3rNp1/p2N3p/1p1B4/8/3P3P/PqP3P1/3R1R1K b - - 4 24", "played": "Qd4", "line": ["Kh7", "Ng5+", "hxg5", "Rxf8", "Qxc2", "Rdf1"], "reply": ["Nf5", "Qb4", "N7d6+", "Ref7", "Rde1", "Kh7"], "evalBefore": 85, "evalAfter": -515, "idea": ["Ng5+", "Rff7", "Ndxf7", "Qf6", "Ne5+", "Kf8", "Nh7+", "Ke8", "Nxf6+", "gxf6"], "planLines": [["Kh7", "Ng5+", "hxg5", "Rxf8", "Qxc2", "Rdf1", "Qxd3", "Bg8+", "Kg6", "Nc8", "Re3", "Nxa7"], ["Rfxf7", "Nxf7", "Kh7", "Nd8", "Re8", "Be4+", "Kg8", "Nc6", "Bc5", "Rde1"], ["g6", "Nh8+", "Kxh8", "Rxf8+", "Kh7", "Rdf1", "h5", "Ne4", "Bd4", "Rc8", "Be5", "Rc6"]]}, {"id": 2, "next": "Nf5+", "fen": "5R2/b3r1p1/p2N3k/1p6/3qB3/3P3P/P1P3P1/3R3K b - - 0 27", "played": "Rxe4", "line": ["Qxd6", "Rh8+", "Kg5", "h4+", "Kf6", "Rf1+"], "reply": ["Nf5+", "Kh7", "Nxd4", "Rxd4", "Ra8", "Bc5"], "evalBefore": 504, "evalAfter": -617, "idea": ["Nf5+", "Kg5", "h4+", "Kh5", "Bf3+", "Kg6", "Nxe7+", "Kh7", "Be4+", "Qxe4"], "planLines": []}, {"id": 3, "next": "Kg2", "fen": "8/6p1/R1P3k1/1p2b3/8/3P3r/P1R3K1/8 b - - 1 43", "played": "Rg3+", "line": ["Rh2+", "Kf3", "Rxc2", "Ke4", "Bc7", "Kd5"], "reply": ["Kf2", "Bc7", "Ra7", "Rh3", "Kg1", "Bb6+"], "evalBefore": 292, "evalAfter": -705, "idea": ["c7+", "Kg5", "Kxh3", "Bxc7", "Rxc7", "Kf5", "Re7", "b4", "Rd6", "Kf4"], "planLines": [["Rh2+", "Kf3", "Rxc2", "Ke4", "Bc7", "Kd5", "Kf6", "a4", "bxa4", "Ra7", "Bf4", "Rxa4"], ["Rg3+", "Kf1", "Kh7", "c7", "Bxc7", "Rxc7", "Rg4", "Rf7"], ["Rg3+", "Kf1", "Kh7", "c7", "Bxc7", "Rxc7", "Rf3+", "Kg1", "Rg3+", "Kf2", "Rh3", "Re6"]]}];
