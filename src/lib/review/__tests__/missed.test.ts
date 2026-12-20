import { describe, expect, it } from 'vitest';
import { buildFacts } from '../facts';
import { missedTactic } from '../steps';
import { ruleReview } from '../templates';
import { RUY_INPUTS } from './fixtures';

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

describe('Ruy Lopez as White: "winning X" is measured against the move played', () => {
	const cards = RUY_INPUTS.map(buildFacts);
	it('13.Qe1 and 16.Bxf6 missed g4 (the played lines win nothing back)', () => {
		expect(cards.slice(0, 2).map((f) => [f.tag, f.step, ruleReview(f, 'w').headline])).toEqual([
			['tactical', 3, 'You missed 13.g4, winning the e5 pawn'],
			['tactical', 3, 'You missed 16.g4, winning material'],
		]);
	});
	it('17.Ncxe5 took on e5 too: no "missed", no step 3, the right recapture named', () => {
		const f = cards[2];
		const r = ruleReview(f, 'w');
		expect([f.tag, f.step === 3, f.recapture]).toEqual(['positional', false, true]);
		expect(r.headline).toBe('You took back with the wrong knight');
		expect(r.better).toBe("17.Nfxe5 was the right recapture: take with the f3 knight. It stops Black's idea, …Bh5xf3."); // not "hits the d7 queen": 17.Ncxe5 hits it too
	});
});
