import { describe, expect, it } from 'vitest';
import { MATE_CP } from '../swings';
import { endingLine, repeatedIdea } from '../templates';

describe('end-of-game line (only from the headers)', () => {
	const lostOnTime = { Result: '0-1', Termination: 'Opponent won on time' };
	it('a user who lost on time while 2+ up', () => {
		expect(endingLine(lostOnTime, 'w', 590)).toBe('You were winning (+5.9 at the end) and lost on time.');
		expect(endingLine({ Result: '1-0', Termination: 'Time forfeit' }, 'b', MATE_CP)).toBe('You were winning (a forced mate at the end) and lost on time.');
	});
	it('resignation and abandonment get their own wording', () => {
		expect(endingLine({ Result: '0-1', Termination: 'Opponent won by resignation' }, 'w', 250)).toBe('You were winning (+2.5 at the end) and resigned.');
		expect(endingLine({ Result: '0-1', Termination: 'Opponent won - game abandoned' }, 'w', 250)).toBe('You were winning (+2.5 at the end) and lost by abandonment.');
	});
	it('says nothing without the headers, under +2, for a win or draw, or for another ending', () => {
		expect(endingLine({ Result: '0-1' }, 'w', 590)).toBeNull();
		expect(endingLine({}, 'w', 590)).toBeNull();
		expect(endingLine(lostOnTime, 'w', 150)).toBeNull();
		expect(endingLine(lostOnTime, 'b', 590)).toBeNull();
		expect(endingLine({ Result: '1/2-1/2', Termination: 'Game drawn by timeout vs insufficient material' }, 'w', 590)).toBeNull();
		expect(endingLine({ Result: '0-1', Termination: 'Opponent won by checkmate' }, 'w', 590)).toBeNull();
	});
});

describe('repeated missed idea', () => {
	// White to move, Black's bishop on h5: g4 kicks it (Ruy-style pin on f3)
	const A = 'r2qkb1r/1pp2ppp/p1np1n2/4p2b/B3P3/2PP1N1P/PP3PP1/RNBQ1RK1 w kq - 1 9';
	const B = 'r2q1rk1/1pp1bppp/p1np1n2/4p2b/B3P3/2PP1N1P/PP1N1PP1/R1BQ1RK1 w - - 3 10';
	it('the same move twice: "Twice the engine wanted g4, kicking the h5 bishop."', () => {
		expect(repeatedIdea([{ fen: A, best: 'g2g4' }, { fen: B, best: 'g2g4' }])).toBe('Twice the engine wanted g4, kicking the h5 bishop.');
	});
	it('different moves that hit the same piece', () => {
		const X = 'rn1qk2r/ppp2ppp/4pn2/3p4/1b1P4/2N1PN2/PP3PPP/R2QKB1R w KQkq - 0 7';
		expect(repeatedIdea([{ fen: X, best: 'a2a3' }, { fen: X, best: 'd1a4' }])).toBe('Twice the engine wanted to hit the b4 bishop (7.a3 and 7.Qa4+).');
	});
	it('one spot, or none alike: no line', () => {
		expect(repeatedIdea([{ fen: A, best: 'g2g4' }])).toBeNull();
		// nothing to kick, hit or take: the moves are named instead
		expect(repeatedIdea([{ fen: A, best: 'b1d2' }, { fen: 'r2qkb1r/1pp2ppp/p1np1n2/4p2b/B3P3/2PP1N1P/PP3PP1/RNBQ1RK1 w kq - 1 10', best: 'b1d2' }])).toBe('Twice the engine wanted Nbd2 (moves 9 and 10).');
		expect(repeatedIdea([{ fen: A, best: 'g2g4' }, { fen: B, best: 'b2b4' }])).toBeNull();
	});

	it('the other direction: won on time (or resigned, abandoned) while at −2 or worse says so; a close game says nothing', () => {
		const h = (Termination: string) => ({ Result: '0-1', Termination });
		expect(endingLine(h('garuda136 won on time'), 'b', -774)).toBe('You were losing (−7.7 at the end) and won on time.');
		expect(endingLine(h('White resigned'), 'b', -300)).toBe('You were losing (−3.0 at the end) and your opponent resigned.');
		expect(endingLine(h('garuda136 won on time'), 'b', -150)).toBeNull();
		expect(endingLine(h('garuda136 won on time'), 'b', 500)).toBeNull();
	});
});
