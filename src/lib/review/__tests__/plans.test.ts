import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { detectImbalances } from '../imbalances';
import { playLine } from '../facts';
import { describeIdea, extractPlan, ideaFen, lineThemes, MAX_GROUPS, pawnsPoint, planUses, prophylaxis } from '../plans';
import { planText } from '../templates';
import { SAMISCH_E4 } from './fixtures';

// The article's positions (the-amateurs-mind.mdx)
const POS3 = '1r4k1/5p1p/1p3np1/pR6/P1Pr3P/2R2B2/1P4P1/7K w - - 0 1';
const POS4 = 'r1br2k1/ppp2pbp/6p1/8/2qN1P2/2P1B3/PP3QPP/R4RK1 b - - 0 1';
const POS5 = 'r1bq1rk1/pppnnpbp/3p2p1/3Pp3/2P1P3/2NN4/PP2BPPP/R1BQ1RK1 w - - 0 1';

// single key squares (piece_to) have their own test
const bigger = (fen: string, line: string[]) => lineThemes(fen, line).filter((t) => t.kind !== 'piece_to');
const kinds = (fen: string, line: string[]) => bigger(fen, line).map((t) => `${t.key} · ${t.moves} · ${t.text}`);

describe('lineThemes', () => {
	it('a pawn that hits an enemy pawn and is alone on its file opens that file (Position 5: c4-c5)', () => {
		expect(kinds(POS5, ['c4c5'])).toEqual(['pawn_break:d6 · c4-c5 · opening the c-file']);
	});

	it('a pawn that attacks a piece kicks it (Position 4: …c7-c5)', () => {
		expect(kinds(POS4, ['c7c5'])).toEqual(['pawn_kick:d4 · …c7-c5 · kicking the d4 knight']);
	});

	it('two moves of the same piece are a route, keyed by where it ends (Position 3: …Nf6-d7-c5)', () => {
		const black = ideaFen(POS3)!;
		expect(bigger(black, ['f6d7', 'f3e2', 'd7c5']).map((t) => [t.key, t.moves, t.text])).toEqual([['piece_route:n:c5', '…Nf6-d7-c5', 'the knight heading for c5']]);
	});

	it('a rook moving to a file without its own pawns', () => {
		expect(kinds(POS3, ['c3d3'])).toEqual(['rook_to_file:d · Rc3-d3 · a rook to the open d-file']);
	});

	it('a capture taken straight back is one trade, from the side to move', () => {
		const ruyLopez = 'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4';
		const [trade] = bigger(ruyLopez, ['b5c6', 'd7c6']);
		expect(trade).toMatchObject({ kind: 'trade', key: 'trade:b-n', moves: 'Bb5xc6 …d7xc6', text: 'trading the b5 bishop for the c6 knight', good: undefined });
	});

	it('only the side to move counts, and the king walks only in an endgame', () => {
		expect(kinds('8/5k2/8/8/8/8/5K2/8 w - - 0 1', ['f2e3', 'f7e7', 'e3d4'])).toEqual(['king_activation · Kf2-d4 · the king walking up to d4']);
		expect(kinds(POS5, ['g1h1'])).toEqual([]);
	});

	it('every square a piece goes to is a key square, even after one move', () => {
		expect(lineThemes(POS5, ['c1e3', 'f7f5', 'e3g5']).filter((t) => t.kind === 'piece_to').map((t) => `${t.key} · ${t.moves} · ${t.text}`)).toEqual(['piece_to:b:e3 · Bc1-e3 · a bishop on e3', 'piece_to:b:g5 · Be3-g5 · a bishop on g5']);
	});

	it('stops at the first illegal move', () => {
		expect(kinds(POS5, ['c4c5', 'a1a8'])).toEqual(['pawn_break:d6 · c4-c5 · opening the c-file']);
	});
});

describe('describeIdea (thinking step 1)', () => {
	it("names the opponent's best move with its theme (Position 5: Black's …f7-f5)", () => {
		expect(describeIdea(ideaFen(POS5)!, ['f7f5', 'g1h1', 'g8h8'])).toBe('…f7-f5, opening the f-file');
	});

	it('shows a whole piece route', () => {
		expect(describeIdea(ideaFen(POS3)!, ['f6d7', 'f3e2', 'd7c5'])).toBe('…Nf6-d7-c5, the knight heading for c5');
	});

	it('says what a capture takes', () => {
		const scandi = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
		expect(describeIdea(ideaFen(scandi)!, ['d5e4'])).toBe('…d5xe4, taking your e4 pawn');
	});

	it('a check or an attack on a loose piece beats the plan themes (before 16...Qf6: Qd4+)', () => {
		const beforeQf6 = ideaFen('r2q1r2/ppp3k1/6p1/3p2p1/1b4P1/2N1P2P/PP3P2/R2Q1RK1 b - - 1 16')!;
		expect(describeIdea(beforeQf6, ['d1d4', 'd8f6', 'd4f6'])).toBe('Qd1-d4+, with check, hitting your b4 bishop');
	});

	it('has no idea without a line, and none when the user is in check', () => {
		expect(describeIdea(ideaFen(POS5)!, [])).toBeNull();
		expect(ideaFen('rnb1kbnr/pppp1ppp/8/4p3/5PPq/8/PPPPP2P/RNBQKBNR w KQkq - 1 3')).toBeNull();
	});
});

// Real Stockfish MultiPV 3 lines (depth 18, 1.5 s), frozen so the test doesn't depend on engine timing.
const POS5_LINES = [
	'c1e3 f7f5 f2f3 b7b6 b2b4 c7c5 a2a4 a7a5 b4c5 b6c5 e3f2 g7h6',
	'c1e3 f7f5 f2f3 b7b6 b2b4 c7c5 a2a4 a7a5 b4c5 d7c5 a1b1 f5f4',
	'f2f3 a7a5 c1e3 b7b6 a2a3 c8a6 d3f2 f7f5 b2b4 g8h8 a1b1 e7g8',
].map((l) => l.split(' '));

describe('pawnsPoint ("play where your pawns point")', () => {
	it("reads Position 5 as the article does: White's d5-e4 chain points to the queenside, Black's d6-e5 to the kingside", () => {
		expect(pawnsPoint(POS5, 'w')).toBe('queenside');
		expect(pawnsPoint(POS5, 'b')).toBe('kingside');
	});
	it('needs a locked chain', () => {
		expect(pawnsPoint('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'w')).toBeNull();
	});
});

describe('prophylaxis', () => {
	const scandi = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
	it("is a move after which the opponent's idea is illegal, takes nothing or loses the piece", () => {
		expect(prophylaxis(scandi, ['e4e5'], 'd5e4')).toMatchObject({ key: 'prophylaxis:d5e4', moves: 'e4-e5', text: 'stopping …d5xe4' });
		expect(prophylaxis(scandi, ['b1c3'], 'd5e4')?.moves).toBe('Nb1-c3');
		expect(prophylaxis(scandi, ['g1f3'], 'd5e4')).toBeNull();
	});
});

describe('extractPlan', () => {
	it('keeps the themes 2 of the 3 lines share, counts moves by board side and picks the target line (Position 5)', () => {
		const plan = extractPlan(POS5, POS5_LINES, ['f7f5'])!;
		// Be3 (hitting c5) and Rb1 (on the b-file) back the break, so the three are one group; Black's side of the same lines is their plan
		expect(plan.themes.map((t) => t.key)).toEqual(['pawn_break:c5', 'piece_to:b:e3', 'piece_to:r:b1']);
		expect(plan.groups.map((g) => g.map((t) => t.key))).toEqual([['pawn_break:c5', 'piece_to:b:e3', 'piece_to:r:b1']]);
		expect(plan.theirs.map((t) => `${t.moves} · ${t.text}`)).toEqual(['…f7-f5 · opening the f-file', '…c7-c5 · opening the c-file']);
		expect(plan.moves).toEqual({ queenside: 10, centre: 3, kingside: 5 });
		expect([plan.side, plan.pawnsPoint]).toEqual(['queenside', 'queenside']);
		expect(plan.line).toEqual(POS5_LINES[1]); // the line sharing the most themes: the break, Be3 and Rb1
		// the target setup: that line up to Rb1, the last move of the plan (…Nxc5 only takes back)
		expect(plan.setup).toEqual(POS5_LINES[1].slice(0, 11));
		const end = new Chess(POS5);
		for (const m of plan.setup) end.move({ from: m.slice(0, 2), to: m.slice(2, 4) });
		expect(plan.target).toBe(end.fen());
		expect(planText(plan, POS5, 'w')).toBe('Plan: open the b-file with bxc5, backed by Be3 and Rb1. Where to play: the queenside (c5; your pawns point there too).');
	});

	it('with no shared theme the plan is thinking step 5, and a single line is not enough', () => {
		const plan = extractPlan(POS5, [['g1h1'], ['h2h3'], ['a2a3']])!;
		expect(plan.themes).toEqual([]);
		expect(planText(plan, POS5, 'w')).toBe('No single plan: improve your worst piece.');
		expect(extractPlan(POS5, [POS5_LINES[0]])).toBeNull();
	});

	it('Sämisch–Nimzowitsch, before 20.e4: one piece per group, the most shared first, at most two; the setup stops before …Ne4', () => {
		const lines = SAMISCH_E4.planLines.map((l) => playLine(SAMISCH_E4.fen, l)!.uci);
		const idea = playLine(ideaFen(SAMISCH_E4.fen)!, SAMISCH_E4.idea)!.uci;
		const plan = extractPlan(SAMISCH_E4.fen, lines, idea)!;
		// the dark bishop's route and the trade it ends in are one group (it reaches f4 in all three lines); Bf3 covers e4, where Black's knight is heading
		expect(plan.groups.map((g) => g.map((t) => t.key))).toEqual([['piece_route:b:d6', 'trade:b-b'], ['piece_to:b:f3']]);
		expect(plan.groups.length).toBeLessThanOrEqual(MAX_GROUPS);
		expect(plan.wants).toContainEqual({ square: 'e4', piece: 'n' });
		expect(plan.side).toBe('centre');
		// 20.Bf3 Nf6 21.Bf4, then …Ne4 would reach the square Black wants: the setup ends before it
		expect(plan.setup).toEqual(['g2f3', 'h5f6', 'd2f4']);
		expect(planText(plan, SAMISCH_E4.fen, 'w')).toBe("Plan: trade off your bad dark bishop with Bf4, and cover e4 with Bf3 before Black's knight gets there. Where to play: the centre (d6 and e4).");
	});

	it('each square a piece visits is dated by the move that reaches it (the target setup stops there)', () => {
		const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
		const squares = lineThemes(start, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f3g5']).filter((t) => t.kind === 'piece_to').map((t) => [t.key, t.ply]);
		expect(squares).toEqual([['piece_to:n:f3', 2], ['piece_to:n:g5', 4]]);
	});

	it('uses only the imbalances the plan touches', () => {
		const plan = extractPlan(POS3, [['c3d3'], ['c3d3', 'b8e8'], ['h1g1']])!;
		const used = detectImbalances(POS3, 'w').filter((i) => planUses(i, plan)).map((i) => i.text);
		expect(plan.themes.map((t) => t.key)).toEqual(['rook_to_file:d']);
		expect(used).toEqual(detectImbalances(POS3, 'w').filter((i) => i.squares.includes('d3') || i.text.includes('d-file')).map((i) => i.text));
	});
});
