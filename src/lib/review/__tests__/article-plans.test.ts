// The six positions of "The Amateur's Mind", with the plans written in the article as the expected themes, run through the
// real engine (Node's build of the browser's Stockfish) and the plan reader. A fixed depth keeps the result the same on
// every run; the browser searches by time, so its answers can differ a little.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { startEngine } from '../../../scripts/imbalance-review/engine';
import { describeIdea, extractPlan, ideaFen, type Plan } from '../plans';

const require = createRequire(import.meta.url);
const GO = 'go depth 16';

interface Case {
	name: string;
	fen: string;
	/** the article's plan, in its own words */
	article: string;
	/** what the review must show to count as the same plan */
	expect: string;
	match: (plan: Plan, idea: string | null) => boolean;
}

const has = (plan: Plan, test: (moves: string, key: string) => boolean) => plan.themes.some((t) => test(t.moves, t.key));
const hedgehog = new Chess();
for (const m of 'c4 c5 Nf3 Nf6 g3 b6 Bg2 Bb7 O-O e6 Nc3 Be7 d4 cxd4 Qxd4 d6'.split(' ')) hedgehog.move(m);

const ARTICLE_CASES: Case[] = [
	{
		name: 'Position 1',
		fen: 'rn2k2r/pppbqpb1/4p1pp/4P3/8/2NB1N2/PPP2PPP/R2Q1RK1 w kq - 0 1',
		article: 'White wants knights on f6 or e4, and must act before Black castles.',
		expect: 'a white knight heading for e4 or f6',
		match: (p) => has(p, (_, k) => /^(piece_route:n:|outpost_reached:)(e4|f6)$/.test(k)),
	},
	{
		name: 'Position 2',
		fen: 'r4rk1/pp2qppp/1n3n2/4p3/4P3/2N3P1/PP2QPKP/R1BR4 w - - 0 1',
		article: 'Make the bishop the better piece: b2-b3 (takes c4 from the knight), Be3 or Qb5.',
		expect: 'b2-b3, Be3 or Qb5 in the plan, and no trade of the bishop',
		match: (p) => has(p, (m) => /^(b2-b3|Bc1-e3|Qe2-b5)/.test(m)) && !has(p, (_, k) => k.startsWith('trade:b-')),
	},
	{
		name: 'Position 3',
		fen: '1r4k1/5p1p/1p3np1/pR6/P1Pr3P/2R2B2/1P4P1/7K w - - 0 1',
		article: 'The bishop supports the queenside majority: c4-c5.',
		expect: 'the c4-c5 break',
		match: (p) => has(p, (m, k) => k.startsWith('pawn_break:') && m === 'c4-c5'),
	},
	{
		name: 'Position 4',
		fen: 'r1br2k1/ppp2pbp/6p1/8/2qN1P2/2P1B3/PP3QPP/R4RK1 b - - 0 1',
		article: 'Black takes the d4 knight’s home away: …c7-c5 kicks it.',
		expect: '…c7-c5 kicking the d4 knight',
		match: (p) => has(p, (m, k) => k === 'pawn_kick:d4' && m === '…c7-c5'),
	},
	{
		name: 'Position 5',
		fen: 'r1bq1rk1/pppnnpbp/3p2p1/3Pp3/2P1P3/2NN4/PP2BPPP/R1BQ1RK1 w - - 0 1',
		article: 'White plays c4-c5 on the queenside; Black plans …f7-f5 on the kingside.',
		expect: 'White: the queenside with a queenside pawn break; Black’s idea …f7-f5',
		match: (p, idea) => p.side === 'queenside' && has(p, (m, k) => k.startsWith('pawn_break:') && /^[a-c]/.test(m)) && !!idea?.startsWith('…f7-f5'),
	},
	{
		name: 'Position 6',
		fen: hedgehog.fen(),
		article: 'White avoids trades; Black waits for a well-timed …b5 or …d5.',
		expect: 'Black’s idea …b6-b5 or …d6-d5, and no trade in White’s plan',
		match: (p, idea) => (/^…(b6-b5|d6-d5)/.test(idea ?? '') || p.theirs.some((t) => /^…(b6-b5|d6-d5)/.test(t.moves))) && !has(p, (_, k) => k.startsWith('trade:')),
	},
];

function nodePort() {
	const child = spawn(process.execPath, [require('stockfish').findEngine('lite-single')], { stdio: 'pipe' });
	let listener: (line: string) => void = () => {};
	createInterface({ input: child.stdout }).on('line', (line) => listener(line));
	return { send: (cmd: string) => void child.stdin.write(`${cmd}\n`), listen: (on: (line: string) => void) => void (listener = on), terminate: () => void child.kill() };
}

describe("the article's six positions (real engine, depth 16)", () => {
	it('matches at least 4 of 6 (the known ones), and lists the misses', async () => {
		const engine = await startEngine(nodePort(), GO);
		const rows: { name: string; ok: boolean; got: string; expect: string }[] = [];
		for (const c of ARTICLE_CASES) {
			const passed = ideaFen(c.fen);
			const threat = passed ? await engine.evaluate(passed) : null;
			const { lines } = await engine.evaluate(c.fen, undefined, 3);
			const plan = extractPlan(c.fen, lines!, threat?.pv)!;
			const idea = passed && threat ? describeIdea(passed, threat.pv) : null;
			const got = `${plan.side ?? 'no side'} · ${plan.themes.map((t) => `${t.moves} (${t.kind})`).join(', ') || 'no shared theme'} · their idea ${idea ?? '-'} · their plan ${plan.theirs.map((t) => t.moves).join(', ') || '-'}`;
			rows.push({ name: c.name, ok: c.match(plan, idea), got, expect: c.expect });
		}
		engine.quit();
		const matched = rows.filter((r) => r.ok);
		console.log(`\nArticle plans matched: ${matched.length} of ${rows.length}\n${rows.map((r) => `${r.ok ? 'MATCH' : 'MISS '} ${r.name}: expected ${r.expect}\n       got ${r.got}`).join('\n')}`);
		// the target is 4 of 6: a change that loses one of today's matches fails here
		expect(matched.map((r) => r.name)).toEqual(expect.arrayContaining(['Position 3', 'Position 4', 'Position 5', 'Position 6']));
	}, 120_000);
});
