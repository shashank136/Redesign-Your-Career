import { describe, expect, it } from 'vitest';
import { buildFacts } from '../facts';
import { missedTactic } from '../steps';
import { ruleReview } from '../templates';

const RUY_A6 = 'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4';

describe('the better move as a tactic (replayed with chess.js)', () => {
	it('names the piece a line wins once equal trades cancel: Bxc6 dxc6 Nxe5 Qd4 wins the e5 pawn', () => {
		expect(missedTactic(RUY_A6, ['Bxc6', 'dxc6', 'Nxe5', 'Qd4'])).toBe('winning the e5 pawn');
	});
	it('an even trade or a quiet move is no tactic', () => {
		expect(missedTactic(RUY_A6, ['Bxc6', 'dxc6'])).toBeNull();
		expect(missedTactic(RUY_A6, ['O-O', 'Nf6', 'Re1'])).toBeNull();
	});
	it('a capture or a threat on a loose piece, and a check that hits one', () => {
		expect(missedTactic('4k3/8/8/8/1b6/8/8/1Q4K1 w - - 0 1', ['Qxb4'])).toBe('taking the loose b4 bishop');
		expect(missedTactic('4k3/8/8/8/1b6/8/8/3Q2K1 w - - 0 1', ['Qd2'])).toBe('hitting the loose b4 bishop');
		expect(missedTactic('4k3/8/8/8/1b6/8/8/3Q2K1 w - - 0 1', ['Qa4+'])).toBe('a check that hits the loose b4 bishop');
	});
	it('a positional card whose better move wins material becomes tactical, step 3, "You missed …"', () => {
		// 4.d3 in the Berlin: no move effect, so the better line's tactic names the card
		const f = buildFacts({ id: 1, fen: 'r1bqkb1r/pppp1ppp/2n2n2/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', played: 'd3', line: ['Bxc6', 'dxc6', 'Nxe5', 'Qd4'], reply: ['Bc5', 'O-O'], evalBefore: 30, evalAfter: 10 });
		expect([f.tag, f.step, f.missed]).toEqual(['tactical', 3, 'winning the e5 pawn']);
		expect(ruleReview(f, 'w').headline).toBe('You missed 4.Bxc6, winning the e5 pawn');
	});
	it('a turning point on a castling move builds (the rook lands where nothing stood before)', () => {
		expect(() => buildFacts({ id: 1, fen: RUY_A6, played: 'O-O', line: ['Ba4', 'Nf6'], reply: ['axb5', 'Nxe5'], evalBefore: 30, evalAfter: -300 })).not.toThrow();
	});
});
