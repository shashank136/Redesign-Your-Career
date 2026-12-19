import { describe, expect, it } from 'vitest';
import { analyzeGame, type Progress } from '../analyze';
import { parseGame } from '../game';
import { ideaFen } from '../plans';
import type { Eval } from '../swings';
import { evalsFor, MOCKUP_GAME, SCHOLARS_MATE } from './fixtures';

const mockPlies = () => {
	const g = parseGame(MOCKUP_GAME);
	if ('error' in g) throw new Error(g.error);
	return g.plies;
};

/** A stand-in engine that answers from a table of evals keyed by FEN. */
function tableEngine(marks: Record<number, number>) {
	const plies = mockPlies();
	const evals = evalsFor(plies, marks);
	const byFen = new Map<string, Eval>();
	[...plies.map((p) => p.before), plies[plies.length - 1].after].forEach((fen, i) => byFen.set(fen, evals[i]));
	const asked: string[] = [];
	const multipv: (number | undefined)[] = [];
	return {
		asked,
		multipv,
		evaluate: async (fen: string, _signal?: AbortSignal, n?: number) => {
			asked.push(fen);
			multipv.push(n);
			return byFen.get(fen)!;
		},
	};
}

describe('parseGame', () => {
	it('reads plies with move numbers, colours, SAN, UCI and FENs', () => {
		const g = parseGame('[Event "x"]\n\n1. e4 e5 2. Nf3 {a comment} Nc6 1-0');
		if ('error' in g) throw new Error(g.error);
		expect(g.plies.map((p) => `${p.moveNumber}${p.color}:${p.san}:${p.uci}`)).toEqual(['1w:e4:e2e4', '1b:e5:e7e5', '2w:Nf3:g1f3', '2b:Nc6:b8c6']);
		expect(g.plies[1].before).toBe(g.plies[0].after);
	});
	it('names the illegal move, its number and side', () => {
		expect(parseGame('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 dxc6 5. Kxe8')).toEqual({ error: 'Move 5 (White): "Kxe8" isn\'t legal there.' });
		expect(parseGame('1. e4 e5 2. Nf3 Qxa1')).toEqual({ error: 'Move 2 (Black): "Qxa1" isn\'t legal there.' });
	});
	it('rejects text that is not a PGN, and an empty paste', () => {
		expect(parseGame('hello [[[')).toHaveProperty('error');
		expect(parseGame('   ')).toEqual({ error: 'Paste a game in PGN format first.' });
	});
});

describe('analyzeGame', () => {
	it('evaluates only the positions after the opening and reports progress', async () => {
		const engine = tableEngine({ 34: 150, 35: -100 });
		const progress: Progress[] = [];
		const result = await analyzeGame(MOCKUP_GAME, 'w', engine.evaluate, (p) => progress.push(p));
		// 44 plies; moves 1-8 are plies 0-15, so positions 16..44 are analysed, then the one turning point with the opponent
		// to move (their idea) and, as it is positional, its position again for three lines (the plan).
		expect(engine.asked).toHaveLength(31);
		expect(engine.asked[0]).toBe(mockPlies()[16].before);
		expect(progress[0]).toEqual({ done: 0, total: 29, moveNumber: 9, lastMove: 22 });
		expect(progress.at(-3)).toEqual({ done: 29, total: 29, moveNumber: 22, lastMove: 22 });
		expect(progress.at(-2)).toEqual({ done: 29, total: 29, moveNumber: 18, lastMove: 22, stage: 'ideas' });
		expect(progress.at(-1)).toEqual({ done: 29, total: 29, moveNumber: 18, lastMove: 22, stage: 'plans' });
		expect(result.kind).toBe('done');
		if (result.kind !== 'done') return;
		expect(result.closest).toBe(false);
		expect(result.swings.map((s) => s.ply.san)).toEqual(['Bxd7']);
		expect(engine.asked.slice(-2)).toEqual([ideaFen(result.swings[0].ply.before), result.swings[0].ply.before]);
		expect(engine.multipv.at(-1)).toBe(3);
	});

	it('gives a message for games under 10 moves without starting the engine', async () => {
		const engine = tableEngine({});
		const result = await analyzeGame(SCHOLARS_MATE, 'b', engine.evaluate);
		expect(result.kind).toBe('short');
		expect(engine.asked).toHaveLength(0);
	});

	it('passes PGN errors through', async () => {
		const result = await analyzeGame('1. e4 e5 2. Ke3', 'w', tableEngine({}).evaluate);
		expect(result).toEqual({ kind: 'error', message: 'Move 2 (White): "Ke3" isn\'t legal there.' });
	});

	it('stops with an AbortError when cancelled', async () => {
		const engine = tableEngine({});
		const ac = new AbortController();
		const evaluate = async (fen: string) => {
			if (engine.asked.length === 3) ac.abort();
			return engine.evaluate(fen);
		};
		await expect(analyzeGame(MOCKUP_GAME, 'w', evaluate, undefined, ac.signal)).rejects.toMatchObject({ name: 'AbortError' });
		expect(engine.asked).toHaveLength(4);
	});
});
