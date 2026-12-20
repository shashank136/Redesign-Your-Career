import { describe, expect, it } from 'vitest';
import { parseGame, type Ply } from '../game';
import { DECIDED_LOW, findSwings, lineToSan, MATE_CP, SLIDE_DROP, tagSwing, winPercent } from '../swings';
import { evalsFor, IMMORTAL_GAME, MOCKUP_FEN, MOCKUP_GAME, OPERA_GAME, READER_GAME_BLACK, READER_MARKS, READER_PVS, SAMISCH_GAME, SAMISCH_MARKS } from './fixtures';

const plies = (pgn: string): Ply[] => {
	const g = parseGame(pgn);
	if ('error' in g) throw new Error(g.error);
	return g.plies;
};

describe('winPercent', () => {
	it('is 50 at equality and symmetric', () => {
		expect(winPercent(0)).toBe(50);
		for (const cp of [35, 120, 480, 2000]) expect(winPercent(cp) + winPercent(-cp)).toBeCloseTo(100, 10);
	});
	it('matches the formula at known points', () => {
		expect(winPercent(100)).toBeCloseTo(59.1, 1);
		expect(winPercent(-300)).toBeCloseTo(25, 0);
	});
	it('treats mate as a near-certain result', () => {
		expect(winPercent(MATE_CP)).toBeGreaterThan(99.99);
		expect(winPercent(-MATE_CP)).toBeLessThan(0.01);
	});
});

describe('findSwings', () => {
	it('mockup game (White): keeps the 3 biggest drops of 8+, in game order, skipping the opening and decided positions', () => {
		const p = plies(MOCKUP_GAME);
		// White moves sit at even ply indices: move n is ply 2(n-1).
		const evals = evalsFor(p, {
			8: 50, 9: -400, 10: 50, // 5.Nf3 drops 400cp, but it's the opening
			22: 50, 23: -150, //       12.Be1: drop ≈ 17.9
			25: -200, //               13.Bh4: drop ≈ 4.4, too small
			26: 100, 29: 0, //         15.Nf3: drop ≈ 9.10
			32: 0, 33: -60, //         17.Rac1: drop ≈ 5.5
			34: 150, 35: -100, //      18.Bxd7: drop ≈ 22.6
			38: 900, 39: 0, //         20.Rfc1: huge drop, but White was over 90%
			40: 50, 41: -50, //        21.Ne5: drop ≈ 9.18 (beats 15.Nf3 for third place)
		});
		const { swings, closest } = findSwings(p, evals, 'w');
		expect(closest).toBe(false);
		expect(swings.map((s) => `${s.ply.moveNumber}.${s.ply.san}`)).toEqual(['12.Be1', '18.Bxd7', '21.Ne5']);
		expect(swings[1].drop).toBeCloseTo(winPercent(150) - winPercent(-100), 10);
		expect(swings[1].winBefore).toBeCloseTo(63.5, 1);
	});

	it('a slow slide: three small drops in a row that add up to 10 points get a card of their own (Opera game, Black)', () => {
		const p = plies(OPERA_GAME);
		const evals = evalsFor(p, { 17: 0, 18: 30, 19: 30, 20: 80, 21: 80, 22: 120, 23: 1500, 24: 1500, 25: 1500, 26: MATE_CP }); // 2.8 + 4.5 + 3.6
		evals[33] = { cp: -MATE_CP, pv: [] };
		const { swings, closest } = findSwings(p, evals, 'b');
		expect(closest).toBe(false);
		expect(swings).toHaveLength(1);
		const [s] = swings;
		// the stretch 9...b5–11...Nbd7, anchored on its costliest move, 10...cxb5
		expect([s.slide!.first, s.slide!.last, s.ply].map((x) => `${x.moveNumber}...${x.san}`)).toEqual(['9...b5', '11...Nbd7', '10...cxb5']);
		expect(s.tag).toBe('positional');
		expect(s.drop).toBeGreaterThanOrEqual(SLIDE_DROP);
		expect(s.slide!.moves).toEqual(p.slice(s.slide!.first.index, s.slide!.last.index + 1).map((x) => x.uci)); // every move of the stretch, both sides
		expect([s.slide!.startCp + 0, s.slide!.endCp]).toEqual([0, -120]); // the user's score before and after it
	});

	it('Sämisch–Nimzowitsch (White, real evals): 20.e4 is the big drop, and the slow slide before it is 13.Nxc6–17.Qd1', () => {
		const p = plies(SAMISCH_GAME);
		const { swings, closest } = findSwings(p, evalsFor(p, SAMISCH_MARKS), 'w');
		expect(closest).toBe(false);
		const label = (s: (typeof swings)[number]) => (s.slide ? `${s.slide.first.moveNumber}.${s.slide.first.san}–${s.slide.last.moveNumber}.${s.slide.last.san} (costliest ${s.ply.moveNumber}.${s.ply.san})` : `${s.ply.moveNumber}.${s.ply.san}`);
		expect(swings.map((s) => `${label(s)} ${s.drop.toFixed(1)}`)).toEqual(['13.Nxc6–17.Qd1 (costliest 17.Qd1) 17.0', '20.e4 14.9']);
		// 17.Qd1–19.Rg1 loses only 7.6 between them by this engine (18.Nb1 even gains), short of SLIDE_DROP; 22–25 come after the big drop
		const drops = Object.fromEntries(p.filter((x) => x.color === 'w' && x.moveNumber >= 17 && x.moveNumber <= 19).map((x) => [x.san, winPercent(SAMISCH_MARKS[x.index]) - winPercent(SAMISCH_MARKS[x.index + 1])]));
		expect(Object.values(drops).reduce((a, b) => a + b, 0)).toBeLessThan(SLIDE_DROP);
	});

	it('a lost position is no turning point: a big drop from under DECIDED_LOW (27%) gets no card', () => {
		const p = plies(SAMISCH_GAME);
		// 23.Kh1 from −4.2 (17.6%) to −9.0: a big drop, but the game was already lost
		const { swings } = findSwings(p, evalsFor(p, { ...SAMISCH_MARKS, 44: -420, 45: -900 }), 'w');
		expect(winPercent(-420)).toBeLessThan(DECIDED_LOW);
		expect(swings.map((s) => s.ply.moveNumber)).not.toContain(23);
		// 22.Qg5 as the browser's engine sees it, −2.81 → −4.14 (26% → 18%): a big drop, but under the cutoff, so no card
		const qg5 = findSwings(p, evalsFor(p, { ...SAMISCH_MARKS, 42: -281, 43: -414 }), 'w').swings;
		expect(winPercent(-281)).toBeLessThan(DECIDED_LOW);
		expect(qg5.map((s) => s.ply.moveNumber)).not.toContain(22);
	});

	it('Opera game (Black): no drop of 8+ in a live position gives the single closest one', () => {
		const p = plies(OPERA_GAME);
		const evals = evalsFor(p, {
			17: 0, 18: 30, //   9...b5: drop ≈ 2.8
			19: 30, 20: 80, //  10...cxb5: drop ≈ 4.5 (the closest)
			21: 80, 22: 95, //  11...Nbd7: drop ≈ 1.3 (8.6 in all: short of a slow slide)
			23: 1500, 24: 1500, 25: 1500, 26: MATE_CP, // lost from here on: skipped
		});
		evals[33] = { cp: -MATE_CP, pv: [] }; // checkmated: "score mate 0"
		const { swings, closest } = findSwings(p, evals, 'b');
		expect(closest).toBe(true);
		expect(swings).toHaveLength(1);
		expect(`${swings[0].ply.moveNumber}...${swings[0].ply.san}`).toBe('10...cxb5');
	});

	it("Immortal game (White): ignores the opponent, missing evals, and tags each swing from the opponent's best reply", () => {
		const p = plies(IMMORTAL_GAME);
		const evals: (ReturnType<typeof evalsFor>[number] | undefined)[] = evalsFor(
			p,
			{
				16: -100, 18: -500, // 9...c6 is Black's move: never a swing for White
				20: 0, 21: -400, //    11.Rg1: drop ≈ 31
				28: 0, 29: -300, //    15.Bxf4: drop ≈ 25
			},
			{
				// after 11.Rg1: Black's best reply 11...h6 12.h4 wins nothing → positional
				21: ['h7h6', 'h2h4'],
				// after 15.Bxf4: Black's best reply 15...Qxf4 wins the bishop → tactical
				29: ['g5f4', 'a2a3'],
			},
		);
		evals[30] = undefined; // a missing eval can't make a swing (16.Nc3)
		const { swings, closest } = findSwings(p, evals, 'w');
		expect(closest).toBe(false);
		expect(swings.map((s) => `${s.ply.moveNumber}.${s.ply.san}:${s.tag}`)).toEqual(['11.Rg1:positional', '15.Bxf4:tactical']);
	});
});

describe('findSwings: the engine\'s own move', () => {
	it('is never a turning point, not even the closest one', () => {
		const p = plies(OPERA_GAME);
		// every Black move from move 9 is the engine's first choice, one of them with a small "drop" from search noise
		const evals = evalsFor(p, { 19: 30, 20: 80 }, Object.fromEntries(p.map((ply) => [ply.index, [ply.uci]])));
		expect(findSwings(p, evals, 'b')).toEqual({ closest: true, swings: [] });
		// a non-engine move with a small drop is still offered as the closest
		const pvs = Object.fromEntries(p.map((ply) => [ply.index, [ply.index === 19 ? 'd8d7' : ply.uci]]));
		const { swings } = findSwings(p, evalsFor(p, { 19: 30, 20: 80 }, pvs), 'b');
		expect(swings.map((s) => s.ply.san)).toEqual(['cxb5']);
	});
});

describe("tagSwing (the opponent's best reply after the user's move)", () => {
	it('tactical: the reply wins material within 4 plies', () => {
		expect(tagSwing('k2r4/8/8/3r4/8/8/3R4/K2R4 w - - 0 1', ['d2d5', 'd8d5', 'd1d5', 'a8b7'])).toBe('tactical');
	});
	it('positional: an even trade', () => {
		expect(tagSwing('k2r4/8/8/3r4/8/8/8/K2R4 w - - 0 1', ['d1d5', 'd8d5', 'a1b1', 'a8b8'])).toBe('positional');
	});
	it('positional: a half-finished exchange is judged after the recapture', () => {
		expect(tagSwing('k2r4/8/8/3r4/8/8/8/K2R4 w - - 0 1', ['d1d5', 'd8d5'])).toBe('positional');
	});
	it('positional: the user, not the opponent, comes out ahead', () => {
		expect(tagSwing('k2r4/3r4/8/8/8/8/8/K2R4 w - - 0 1', ['d1d7', 'd8d7', 'a1b1', 'd7d1'])).toBe('positional');
	});
	it('positional: a check that wins nothing', () => {
		expect(tagSwing('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', ['a1a8', 'e8e7', 'a8a7', 'e7e6'])).toBe('positional');
	});
	it('tactical: the reply mates', () => {
		expect(tagSwing('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['a1a8'])).toBe('tactical');
	});
	it("reads from Black's side when Black is the opponent", () => {
		expect(tagSwing('k2r4/8/8/3R4/8/8/3r4/K2R4 b - - 0 1', ['d2d1', 'a1a2'])).toBe('tactical');
	});
	it('positional: recapturing what the user just took is no gain (18.Bxd7 Nxd7)', () => {
		const after = '2r2rk1/pp1Bq1pp/4pn2/3p1p2/3P1P2/2P1PN2/PP2Q1PP/2R2RK1 b - - 0 18';
		expect(tagSwing(after, ['f6d7'], MOCKUP_FEN)).toBe('positional');
		expect(tagSwing(after, ['f6d7'])).toBe('tactical'); // counted from the position after the capture, it would look like a win
	});
	it('positional with no line (e.g. the game is over)', () => {
		expect(tagSwing(MOCKUP_FEN, [])).toBe('positional');
	});
});

describe("the reader's game as Black (real engine verdicts)", () => {
	it('finds 16...Qf6, 18...c5 and 19...cxd4, all tactical', () => {
		const g = parseGame(READER_GAME_BLACK);
		if ('error' in g) throw new Error(g.error);
		const { swings, closest } = findSwings(g.plies, evalsFor(g.plies, READER_MARKS, READER_PVS), 'b');
		expect(closest).toBe(false);
		expect(swings.map((s) => [s.ply.moveNumber, s.ply.san, s.tag])).toEqual([
			[16, 'Qf6', 'tactical'],
			[18, 'c5', 'tactical'],
			[19, 'cxd4', 'tactical'],
		]);
	});
});

describe('lineToSan', () => {
	it('converts UCI to SAN and stops at the first illegal move', () => {
		expect(lineToSan(MOCKUP_FEN, ['f3e5', 'd7b5', 'e2b5', 'zz99'])).toEqual(['Ne5', 'Bxb5', 'Qxb5']);
	});
});
