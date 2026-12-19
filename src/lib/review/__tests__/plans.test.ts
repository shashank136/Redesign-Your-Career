import { describe, expect, it } from 'vitest';
import { describeIdea, ideaFen, lineThemes } from '../plans';
import { MATE_CP } from '../swings';

// The article's positions (the-amateurs-mind.mdx)
const POS3 = '1r4k1/5p1p/1p3np1/pR6/P1Pr3P/2R2B2/1P4P1/7K w - - 0 1';
const POS4 = 'r1br2k1/ppp2pbp/6p1/8/2qN1P2/2P1B3/PP3QPP/R4RK1 b - - 0 1';
const POS5 = 'r1bq1rk1/pppnnpbp/3p2p1/3Pp3/2P1P3/2NN4/PP2BPPP/R1BQ1RK1 w - - 0 1';

const kinds = (fen: string, line: string[]) => lineThemes(fen, line).map((t) => `${t.key} · ${t.moves} · ${t.text}`);

describe('lineThemes', () => {
	it('a pawn that hits an enemy pawn and is alone on its file opens that file (Position 5: c4-c5)', () => {
		expect(kinds(POS5, ['c4c5'])).toEqual(['pawn_break:c5 · c4-c5 · opening the c-file']);
	});

	it('a pawn that attacks a piece kicks it (Position 4: …c7-c5)', () => {
		expect(kinds(POS4, ['c7c5'])).toEqual(['pawn_kick:d4 · …c7-c5 · kicking the d4 knight']);
	});

	it('two moves of the same piece are a route, keyed by where it ends (Position 3: …Nf6-d7-c5)', () => {
		const black = ideaFen(POS3)!;
		expect(lineThemes(black, ['f6d7', 'f3e2', 'd7c5']).map((t) => [t.key, t.moves, t.text])).toEqual([['piece_route:n:c5', '…Nf6-d7-c5', 'the knight heading for c5']]);
	});

	it('a rook moving to a file without its own pawns', () => {
		expect(kinds(POS3, ['c3d3'])).toEqual(['rook_to_file:d · Rc3-d3 · a rook to the open d-file']);
	});

	it('a capture taken straight back is one trade, from the side to move', () => {
		const ruyLopez = 'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4';
		const [trade] = lineThemes(ruyLopez, ['b5c6', 'd7c6']);
		expect(trade).toMatchObject({ kind: 'trade', key: 'trade:b-n', moves: 'Bb5xc6 …d7xc6', text: 'trading the b5 bishop for the c6 knight', good: undefined });
	});

	it('only the side to move counts, and the king walks only in an endgame', () => {
		expect(kinds('8/5k2/8/8/8/8/5K2/8 w - - 0 1', ['f2e3', 'f7e7', 'e3d4'])).toEqual(['king_activation · Kf2-d4 · the king walking up to d4']);
		expect(kinds(POS5, ['g1h1'])).toEqual([]);
	});

	it('stops at the first illegal move', () => {
		expect(kinds(POS5, ['c4c5', 'a1a8'])).toEqual(['pawn_break:c5 · c4-c5 · opening the c-file']);
	});
});

describe('describeIdea (thinking step 1)', () => {
	it("names the opponent's best move with its theme (Position 5: Black's …f7-f5)", () => {
		expect(describeIdea(ideaFen(POS5)!, { cp: 30, pv: ['f7f5', 'g1h1', 'g8h8'] })).toBe('…f7-f5, opening the f-file');
	});

	it('shows a whole piece route', () => {
		expect(describeIdea(ideaFen(POS3)!, { cp: 0, pv: ['f6d7', 'f3e2', 'd7c5'] })).toBe('…Nf6-d7-c5, the knight heading for c5');
	});

	it('says what a capture takes, and when the line mates', () => {
		const scandi = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
		expect(describeIdea(ideaFen(scandi)!, { cp: 40, pv: ['d5e4'] })).toBe('…d5xe4, taking your e4 pawn');
		expect(describeIdea(ideaFen(scandi)!, { cp: MATE_CP, pv: ['d5e4'] })).toBe('…d5xe4, taking your e4 pawn, and it leads to mate');
	});

	it('a check or an attack on a loose piece beats the plan themes (before 16...Qf6: Qd4+)', () => {
		const beforeQf6 = ideaFen('r2q1r2/ppp3k1/6p1/3p2p1/1b4P1/2N1P2P/PP3P2/R2Q1RK1 b - - 1 16')!;
		expect(describeIdea(beforeQf6, { cp: 496, pv: ['d1d4', 'd8f6', 'd4f6'] })).toBe('Qd1-d4+, with check, hitting your b4 bishop');
	});

	it('has no idea without a line, and none when the user is in check', () => {
		expect(describeIdea(ideaFen(POS5)!, { cp: 0, pv: [] })).toBeNull();
		expect(ideaFen('rnb1kbnr/pppp1ppp/8/4p3/5PPq/8/PPPPP2P/RNBQKBNR w KQkq - 1 3')).toBeNull();
	});
});
