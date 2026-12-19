import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildFacts, swingInput, type PositionInput } from '../facts';
import { parseGame } from '../game';
import { promptFacts } from '../prompt';
import { STEPS, stepSummary } from '../steps';
import { findSwings } from '../swings';
import { evalsFor, MOCKUP_FEN, READER_GAME_BLACK, READER_MARKS, READER_PVS } from './fixtures';

const facts = (input: Omit<PositionInput, 'id' | 'evalBefore' | 'evalAfter'>) => buildFacts({ id: 1, evalBefore: 0, evalAfter: -150, ...input });

describe('the step a turning point skipped', () => {
	const reader = () => {
		const g = parseGame(READER_GAME_BLACK);
		if ('error' in g) throw new Error(g.error);
		return findSwings(g.plies, evalsFor(g.plies, READER_MARKS, READER_PVS), 'b').swings.map((s, i) => buildFacts(swingInput(s, i + 1)!));
	};

	it('your game: 16...Qf6 and 18...c5 skipped the blunder check (6), 19...cxd4 their threats (2)', () => {
		const f = reader();
		expect(f.map((p) => `${p.played} ${p.step}`)).toEqual(['Qf6 6', 'c5 6', 'cxd4 2']);
		expect(stepSummary(f.map((p) => p.step))).toBe('This game: blunder check skipped 2×, their checks, captures and threats skipped 1×');
	});

	it('step 2 comes before step 6 when a move both ignored a threat and loosened another piece', () => {
		// 19...cxd4: the b4 bishop was attacked before and is still loose (ignored_threat); nothing outranks it
		expect(reader()[2].tactics.map((t) => t.effect)).toContain('ignored_threat');
	});

	it('step 6 also for a tactical swing no detector names (a back-rank mate)', () => {
		expect(facts({ fen: '6k1/1p3ppp/8/8/8/8/5PPP/R5K1 b - - 0 30', played: 'b6', line: ['h6'], reply: ['Ra8#'] }).step).toBe(6);
	});

	it('step 3: the engine wanted 30.Nxd5, winning the queen, and you played 30.Ke2', () => {
		const f = facts({ fen: '4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 30', played: 'Ke2', line: ['Nxd5', 'Kd7'], reply: [] });
		expect([f.tag, f.step]).toEqual(['positional', 3]);
		// a capture that only trades is no step 3
		expect(facts({ fen: '4k3/8/4p3/3n4/8/2N5/8/4K3 w - - 0 30', played: 'Ke2', line: ['Nxd5', 'exd5'], reply: ['Ke7'] }).step).not.toBe(3);
	});

	it('step 5: the engine freed the shut-in c1 bishop with 20.d4; you played 20.h3', () => {
		const f = facts({ fen: '4k3/pppp4/8/8/8/8/1P1P3P/2B1K3 w - - 0 20', played: 'h3', line: ['d4'], reply: ['a5'] });
		expect([f.tag, f.step]).toEqual(['positional', 5]);
		// the same bishop, but the move played freed it as well: no step 5
		expect(facts({ fen: '4k3/pppp4/8/8/8/8/1P1P3P/2B1K3 w - - 0 20', played: 'd3', line: ['d4'], reply: ['a5'] }).step).toBe(4);
	});

	it('step 4: any other positional swing (18.Bxd7 traded off the bad bishop)', () => {
		expect(buildFacts({ id: 1, fen: MOCKUP_FEN, played: 'Bxd7', line: ['Ne5', 'Bxb5', 'Qxb5'], reply: ['Nxd7'], evalBefore: 188, evalAfter: 45 }).step).toBe(4);
	});

	it('steps 2 and 6 need a tactical swing: a loose piece the opponent cannot win is step 4 or 5', () => {
		const f = facts({ fen: MOCKUP_FEN, played: 'Kh1', line: ['Bd3', 'a6'], reply: ['a6'] });
		expect(f.tag).toBe('positional');
		expect([4, 5]).toContain(f.step);
	});

	it('the summary counts the most skipped first', () => {
		expect(stepSummary([4, 2, 4])).toBe('This game: imbalances skipped 2×, their checks, captures and threats skipped 1×');
		expect(stepSummary([3])).toBe('This game: my checks, captures and threats skipped 1×');
		expect(stepSummary([])).toBeNull();
	});

	it('the AI and "Copy prompt" get the step', () => {
		const p = promptFacts({ side: 'b', positions: reader() }).positions;
		expect(p.map((x) => x.skipped_step.number)).toEqual([6, 6, 2]);
		expect(p[0].skipped_step).toEqual({ number: 6, name: 'The blunder check', check: STEPS[5].ask });
	});
});

describe('the step names', () => {
	it('match the article word for word, in order', () => {
		const mdx = readFileSync('src/content/blog/the-amateurs-mind.mdx', 'utf8');
		const section = mdx.slice(mdx.indexOf('## How I look for candidate moves'), mdx.indexOf('## Where I'));
		const names = [...section.matchAll(/^\d\. \*\*(.+?)\.\*\*/gm)].map((m) => m[1]);
		expect(names).toEqual(STEPS.map((s) => s.name));
	});
});
