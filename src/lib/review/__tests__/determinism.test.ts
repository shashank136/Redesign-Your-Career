// The same game must give the same review on every run: the browser's engine settings (a fixed node count, GO) run the
// Sämisch–Nimzowitsch fixture twice, each time on a fresh engine as the browser does, and every card must match word for word.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { describe, expect, it } from 'vitest';
import { GO, startEngine } from '../../../scripts/imbalance-review/engine';
import { analyzeGame } from '../analyze';
import { buildFacts, swingInput } from '../facts';
import { ideaLine, ruleReview } from '../templates';
import { SAMISCH_GAME } from './fixtures';

const require = createRequire(import.meta.url);

function nodePort() {
	const child = spawn(process.execPath, [require('stockfish').findEngine('lite-single')], { stdio: 'pipe' });
	let listener: (line: string) => void = () => {};
	createInterface({ input: child.stdout }).on('line', (line) => listener(line));
	return { send: (cmd: string) => void child.stdin.write(`${cmd}\n`), listen: (on: (line: string) => void) => void (listener = on), terminate: () => void child.kill() };
}

async function review() {
	const engine = await startEngine(nodePort(), GO);
	const result = await analyzeGame(SAMISCH_GAME, 'w', engine.evaluate);
	engine.quit();
	if (result.kind !== 'done') throw new Error(result.kind);
	return result.swings.map((s, i) => {
		const f = buildFacts(swingInput(s, i + 1)!);
		return { move: `${f.movePrefix}${f.played}`, idea: ideaLine(f), setup: f.plan?.setup ?? [], ...ruleReview(f, 'w') };
	});
}

describe('deterministic review (the browser engine settings)', () => {
	it('uses a node count, not a time limit', () => {
		expect(GO).toMatch(/^go nodes \d+$/);
	});

	it('Sämisch–Nimzowitsch twice gives the same turning points, plans and text', async () => {
		const first = await review();
		const second = await review();
		expect(first.length).toBeGreaterThan(0);
		expect(second).toEqual(first);
	}, 600_000);
});
