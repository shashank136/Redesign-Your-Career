import { describe, expect, it } from 'vitest';
import { buildFacts } from '../facts';
import { ruleReview } from '../templates';
import { parseAiReviews } from '../validate';
import { GARUDA_INPUTS } from './fixtures';

const cards = GARUDA_INPUTS.map(buildFacts);
const review = (i: number) => ruleReview(cards[i], 'b');

describe('Garuda game as Black: forks, discovered attacks and the tag that goes with them', () => {
	it('24...Qd4: not a fork (25.Nf5 Qb4 and the knight takes nothing); 25.Nxh6+, played in the game, opens the f-file onto f8: tactical, step 6', () => {
		expect(cards[0].tactics).toEqual([{ effect: 'allowed_discovered', squares: ['f8'], move: 'Nxh6+' }]);
		expect([cards[0].tag, cards[0].step]).toEqual(['tactical', 6]);
		expect(review(0).headline).toBe('You allowed a discovered attack on f8');
		// without the game's move, the engine's line only uncovers check on g8
		const engineOnly = buildFacts({ ...GARUDA_INPUTS[0], next: undefined });
		expect(ruleReview(engineOnly, 'b').headline).toBe('You allowed a discovered check');
	});

	it('27...Rxe4: 28.Nf5+ is a fork (king h6 and queen d4, then 29.Nxd4): tactical, step 6, Better 27...Qxd6', () => {
		expect(cards[1].tactics).toEqual([{ effect: 'allowed_fork', squares: ['h6', 'd4'], move: 'Nf5+' }]);
		expect([cards[1].tag, cards[1].step]).toEqual(['tactical', 6]);
		expect(review(1).headline).toBe('You allowed White a fork');
		expect(review(1).better).toMatch(/^27\.\.\.Qxd6 was better/);
	});

	it('43...Rg3+ still misses 43...Rh2+, winning the c2 rook (step 3)', () => {
		expect([cards[2].tag, cards[2].step]).toEqual(['tactical', 3]);
		expect(review(2).headline).toBe('You missed 43...Rh2+, winning the c2 rook');
	});

	it('a card naming a tactic is tagged tactical, with step 6 for one the move allowed and step 3 for one missed', () => {
		for (const [i, c] of cards.entries()) {
			const h = review(i).headline;
			if (/fork|discovered/.test(h)) expect([c.tag, c.step]).toEqual(['tactical', 6]);
			if (/^You missed/.test(h)) expect([c.tag, c.step]).toEqual(['tactical', 3]);
		}
	});

	it('AI text may repeat a move or route the facts write out unnumbered ("Nf7-g5+", "Nd6-f5+"); a move the facts lack still needs its number and a legal replay', () => {
		const text = (miss: string) => JSON.stringify({ positions: [{ id: 1, headline: 'You allowed a discovered check', imbalances: 'Your king on g8 sits on the d5 bishop\'s diagonal.', plan: 'Improve your worst piece.', miss, better: '24...Kh7 was better.', rule: 'Check what every enemy piece uncovers when it moves.' }] });
		const facts = [cards[0]];
		const ok = (miss: string) => parseAiReviews(text(miss), facts);
		const failed = (r: ReturnType<typeof ok>) => (typeof r === 'string' ? r : r.failed.map((f) => `${f.check}:${f.move ?? ''}`).join());
		expect(failed(ok("24...Qd4 let White's idea Nf7-g5+ come with tempo."))).toBe('');
		expect(failed(ok('24...Qd4 allowed 25.Nf5, and later N7d6+.'))).toBe('');
		expect(failed(ok('24...Qd4 allowed Rd2.'))).toMatch(/miss:Rd2$/);
		expect(failed(ok('24...Qd4 allowed 25.Qh5.'))).not.toBe('');
	});
});
