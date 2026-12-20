import { describe, expect, it } from 'vitest';
import { parseGame, type Ply } from '../game';
import { moveTicks, userScores } from '../graph';
import { MATE_CP } from '../swings';
import { READER_GAME_BLACK } from './fixtures';

const plies = (parseGame(READER_GAME_BLACK) as { plies: Ply[] }).plies;

describe('graph numbers', () => {
	it("scores are the user's, in pawns: Black's = −White's, mate drawn at ±5, the unanalysed opening null", () => {
		const evals: { cp: number; pv: string[] }[] = [];
		evals[30] = { cp: 474, pv: [] }; // White to move (16.O-O), +4.74 for White
		evals[31] = { cp: 120, pv: [] }; // Black to move
		evals[plies.length] = { cp: -MATE_CP, pv: [] }; // after 21.Nd3, Black to move and mated
		const s = userScores(plies, evals, 'b');
		expect([s[0], s[30], s[31], s[plies.length]]).toEqual([null, -4.74, 1.2, -5]);
		expect(s).toHaveLength(plies.length + 1);
		expect(userScores(plies, evals, 'w')[30]).toBe(4.74);
	});

	it("move numbers 1, 5, 10, 15, 20 sit at the position after White's move", () => {
		expect(moveTicks(plies)).toEqual([1, 5, 10, 15, 20].map((n) => ({ n, at: 2 * n - 1 })));
	});
});
