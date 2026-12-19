import { describe, expect, it } from 'vitest';
import { parseGame, type Color } from '../game';
import { detectImbalances, detectMoveEffects, detectTactics, openedFile, type Imbalance } from '../imbalances';
import { MOCKUP_FEN, READER_GAME_BLACK, SAMISCH_E4 } from './fixtures';

/** "owner/favours:text" for each imbalance, e.g. "user/user:e5 outpost". */
const read = (fen: string, user: Color) => detectImbalances(fen, user).map((i: Imbalance) => `${i.owner}/${i.favours}:${i.text}`);

describe('detectImbalances', () => {
	it('mockup: White has the e5 outpost, Black the bad light bishop', () => {
		const got = detectImbalances(MOCKUP_FEN, 'w');
		expect(got).toContainEqual({ type: 'outpost', owner: 'user', favours: 'user', squares: ['e5'], text: 'e5 outpost' });
		expect(got.find((i) => i.type === 'bad_bishop')).toMatchObject({ owner: 'opponent', favours: 'user', text: 'bad light bishop', squares: expect.arrayContaining(['d7', 'd5', 'e6', 'f5']) });
		expect(got.filter((i) => i.type === 'bad_bishop')).toHaveLength(1); // White's b5 bishop is outside its chain
	});

	it('mockup: everything else, most important first, and mirrored for Black', () => {
		expect(read(MOCKUP_FEN, 'w')).toEqual([
			'user/user:up a pawn',
			'opponent/user:bad light bishop',
			'user/user:e5 outpost',
			'opponent/opponent:e4 outpost',
			'opponent/opponent:half-open c-file',
			'user/opponent:backward e-pawn',
			'opponent/user:backward e-pawn',
			'opponent/user:2 pawn islands against 1',
		]);
		expect(read(MOCKUP_FEN, 'b')[1]).toBe('user/opponent:bad light bishop');
	});

	it('start position: nothing', () => {
		expect(read('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'w')).toEqual([]);
	});

	it('Italian: no bad bishops while the bishops sit outside the chain; development and the uncastled king', () => {
		expect(read('r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQ1RK1 b kq - 0 5', 'b')).toEqual(['opponent/user:2 minor pieces undeveloped', 'user/opponent:king not castled']);
	});

	it('French advance: both bad bishops behind blocked centre pawns, and Black is behind in development', () => {
		const got = read('rnbqkbnr/pp3ppp/4p3/2ppP3/3P4/5N2/PPP2PPP/RNBQKB1R b KQkq - 1 4', 'b');
		expect(got).toContain('user/opponent:bad light bishop');
		expect(got).toContain('opponent/user:bad dark bishop');
		expect(got).toContain('user/opponent:4 minor pieces undeveloped');
	});

	it('bishop pair (and the material that comes with it)', () => {
		expect(read('4k3/pppn1ppp/8/8/8/8/PPP2PPP/2B1KB2 w - - 0 30', 'w')).toEqual(expect.arrayContaining(['user/user:bishop pair', 'user/user:up 3 pawns']));
	});

	it('the exchange: rook against a minor piece', () => {
		expect(read('4k3/ppp2ppp/4b3/8/8/8/PPP2PPP/3RK3 b - - 0 30', 'b')[0]).toBe('opponent/opponent:up the exchange');
	});

	it('material from the losing side', () => {
		expect(read('4k3/ppp2ppp/8/8/8/8/PPP2PPP/3QK3 b - - 0 30', 'b')[0]).toBe('opponent/opponent:up 9 pawns');
	});

	it('isolated queen pawn', () => {
		expect(read('r1bq1rk1/pp2bppp/2n1pn2/8/3P4/2NB1N2/PP3PPP/R1BQ1RK1 w - - 0 10', 'w')).toContain('user/opponent:isolated d-pawn');
	});

	it('doubled pawns', () => {
		expect(read('4k3/ppp2ppp/8/8/8/2P5/P1P2PPP/4K3 w - - 0 30', 'b')).toContain('opponent/user:doubled c-pawns');
	});

	it('passed pawn and pawn islands', () => {
		const got = read('4k3/pp6/8/3P4/8/8/PP6/4K3 w - - 0 40', 'w');
		expect(got).toContain('user/user:passed d-pawn');
		expect(got).toContain('user/opponent:2 pawn islands against 1');
	});

	it('backward pawn: the Sicilian d6 pawn', () => {
		expect(read('r1bqkb1r/1p3ppp/p1np1n2/4p3/4P3/1NN5/PPP1BPPP/R1BQK2R w KQkq - 0 8', 'w')).toContain('opponent/user:backward d-pawn');
	});

	it('open and half-open files with a rook on them', () => {
		const got = read('3r2k1/ppp2ppp/8/8/8/8/PPP2PPP/4R1K1 w - - 0 25', 'w');
		expect(got).toContain('user/user:open e-file');
		expect(got).toContain('opponent/opponent:open d-file');
	});

	it('space: the King\'s Indian four pawns centre', () => {
		expect(read('rnbq1rk1/ppp1ppbp/3p1np1/8/2PPP3/2N2N2/PP3PPP/R1BQKB1R w KQ - 0 6', 'w')).toEqual(['user/opponent:king not castled', 'user/user:more space (7 squares to 3)']);
	});

	it('king safety is left to uncastled_king while the king is in the centre', () => {
		expect(detectImbalances('r1bqk2r/pp1nbppp/2p1p3/3pP3/2PP1P2/2N2N2/PP4PP/R1BQKB1R w KQkq - 0 8', 'w').map((i) => i.type)).not.toContain('king_safety');
	});

	it('king safety: a castled king with its shield gone', () => {
		expect(read('6k1/5ppp/8/8/8/6P1/5P2/6K1 w - - 0 40', 'w')).toContain('user/opponent:weakened king');
	});
});

describe('detectMoveEffects', () => {
	it('mockup: 18.Bxd7 trades the good bishop for the bad one', () => {
		expect(detectMoveEffects(MOCKUP_FEN, 'b5d7', 'b5d3', false)).toEqual(['traded_good_piece_for_bad_bishop']);
		expect(detectMoveEffects(MOCKUP_FEN, 'b5d3', 'b5d3', false)).toEqual([]);
	});
	it('created_hole: c4 next to e4 leaves d4 and d3 for the enemy', () => {
		expect(detectMoveEffects('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'c2c4', 'g1f3', false)).toContain('created_hole');
	});
	it('weakened_king_shield: g4 in front of the castled king', () => {
		expect(detectMoveEffects('r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7', 'g2g4', 'c1g5', false)).toContain('weakened_king_shield');
	});
	it('opened_file_for_opponent: exd5 hands the e-file to the rook on e8', () => {
		expect(detectMoveEffects('r3r1k1/ppp2ppp/8/3p4/4P3/8/PPP2PPP/R3R1K1 w - - 0 20', 'e4d5', 'a1d1', false)).toContain('opened_file_for_opponent');
	});
	it('opened_file_for_opponent through the reply: 20.e4 fxe4 opens the f-file onto f2 (Sämisch–Nimzowitsch), named before the hole', () => {
		expect(openedFile(SAMISCH_E4.fen, 'e2e4', 'f5e4')).toEqual({ file: 'f', target: 'f2', king: false, by: 'f5e4' });
		expect(detectMoveEffects(SAMISCH_E4.fen, 'e2e4', 'g2f3', false, 'f5e4')).toEqual(['opened_file_for_opponent', 'created_hole']);
		// without the reply, or when the reply doesn't take with a pawn, no file opens
		expect(openedFile(SAMISCH_E4.fen, 'e2e4')).toBeNull();
		expect(openedFile(SAMISCH_E4.fen, 'e2e4', 'h5f6')).toBeNull();
	});
	it('opened_file_toward_king: the same capture with the king on the f-file', () => {
		const fen = 'r4rk1/6pp/8/5p2/8/8/4P1PP/R4K2 w - - 0 1';
		expect(openedFile(fen, 'e2e4', 'f5e4')).toEqual({ file: 'f', target: 'f1', king: true, by: 'f5e4' });
		expect(detectMoveEffects(fen, 'e2e4', 'a1a7', false, 'f5e4')).toContain('opened_file_toward_king');
	});
	it('gave_up_outpost: d5 takes away the pawn that guarded e5', () => {
		expect(detectMoveEffects('4k3/pp6/8/8/3P4/8/PP3PPP/4K3 w - - 0 30', 'd4d5', 'e1e2', false)).toContain('gave_up_outpost');
	});
	it('ignored_development: a6 when Nc6 develops', () => {
		const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
		expect(detectMoveEffects(fen, 'a7a6', 'b8c6', false)).toEqual(['ignored_development', 'left_piece_undefended']); // 2...a6 also leaves e5 hanging to Nf3
		expect(detectMoveEffects(fen, 'g8f6', 'b8c6', false)).toEqual(['left_piece_undefended']); // the Petrov: e5 is left to Nf3
	});
	it('missed_tactic comes from a tactical swing; an illegal move gives nothing', () => {
		expect(detectMoveEffects(MOCKUP_FEN, 'b5d3', 'f3e5', true)).toEqual(['missed_tactic']);
		expect(detectMoveEffects(MOCKUP_FEN, 'a1a8', undefined, false)).toEqual([]);
	});
});

describe('detectTactics (attackers and defenders before and after the move)', () => {
	const reader = () => {
		const g = parseGame(READER_GAME_BLACK);
		if ('error' in g) throw new Error(g.error);
		return (moveNumber: number) => g.plies.find((p) => p.moveNumber === moveNumber && p.color === 'b')!;
	};
	it('16...Qf6: took the defender from d5, and 17.Nxd5 forks the queen and the b4 bishop', () => {
		const p = reader()(16);
		expect(detectTactics(p.before, p.uci)).toEqual([
			{ effect: 'allowed_fork', squares: ['f6', 'b4'], move: 'Nxd5' },
			{ effect: 'removed_defender', squares: ['d5'] },
		]);
	});
	it('18...c5: left d5 undefended', () => {
		const p = reader()(18);
		expect(detectTactics(p.before, p.uci)).toEqual([{ effect: 'left_piece_undefended', squares: ['d5'] }]);
	});
	it('19...cxd4: ignored the threat to Bb4 from Nd5', () => {
		const p = reader()(19);
		expect(detectTactics(p.before, p.uci)).toEqual([{ effect: 'ignored_threat', squares: ['b4'] }]);
	});
	it('nothing loose and no fork: an ordinary developing move', () => {
		expect(detectTactics('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', 'b8c6')).toEqual([]);
	});
	it('a fork that was already there is not "allowed" by this move', () => {
		// Nc7+ already forks the king and the a8 rook; ...h6 changes nothing
		expect(detectTactics('r3k3/7p/8/1N6/8/8/8/4K3 b - - 0 1', 'h7h6')).toEqual([]);
	});
	it('allowed_fork only when the fork square stops being covered', () => {
		// the d8 bishop guards c7: ...h6 keeps it there, ...Be7 lets Nc7+ hit the king and the a8 rook
		const fen = 'r2bk3/7p/8/1N6/8/8/8/4K3 b - - 0 1';
		expect(detectTactics(fen, 'h7h6')).toEqual([]);
		expect(detectTactics(fen, 'd8e7')).toEqual([{ effect: 'allowed_fork', squares: ['a8', 'e8'], move: 'Nc7+' }]);
	});
	it('an illegal move gives nothing', () => {
		expect(detectTactics(MOCKUP_FEN, 'a1a8')).toEqual([]);
	});
});
