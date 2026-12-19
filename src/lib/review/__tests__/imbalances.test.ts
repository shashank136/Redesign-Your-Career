import { describe, expect, it } from 'vitest';
import type { Color } from '../game';
import { detectImbalances, detectMoveEffects, type Imbalance } from '../imbalances';
import { MOCKUP_FEN } from './fixtures';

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
	it('gave_up_outpost: d5 takes away the pawn that guarded e5', () => {
		expect(detectMoveEffects('4k3/pp6/8/8/3P4/8/PP3PPP/4K3 w - - 0 30', 'd4d5', 'e1e2', false)).toContain('gave_up_outpost');
	});
	it('ignored_development: a6 when Nc6 develops', () => {
		const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
		expect(detectMoveEffects(fen, 'a7a6', 'b8c6', false)).toEqual(['ignored_development']);
		expect(detectMoveEffects(fen, 'g8f6', 'b8c6', false)).toEqual([]);
	});
	it('missed_tactic comes from a tactical swing; an illegal move gives nothing', () => {
		expect(detectMoveEffects(MOCKUP_FEN, 'b5d3', 'f3e5', true)).toEqual(['missed_tactic']);
		expect(detectMoveEffects(MOCKUP_FEN, 'a1a8', undefined, false)).toEqual([]);
	});
});
