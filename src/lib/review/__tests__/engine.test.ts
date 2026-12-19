import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { describe, expect, it } from 'vitest';
import { parseInfo, startEngine, type UciPort } from '../../../scripts/imbalance-review/engine';
import { MATE_CP } from '../swings';
import { MOCKUP_FEN } from './fixtures';

const require = createRequire(import.meta.url);

/** Node's build of the same engine (the npm package) as a child process, behind the port the browser uses for its Worker. */
function nodePort(): UciPort & { terminated: boolean } {
	const child = spawn(process.execPath, [require('stockfish').findEngine('lite-single')], { stdio: 'pipe' });
	let listener: (line: string) => void = () => {};
	createInterface({ input: child.stdout }).on('line', (line) => listener(line));
	const port = {
		terminated: false,
		send: (cmd: string) => void child.stdin.write(`${cmd}\n`),
		listen: (onLine: (line: string) => void) => void (listener = onLine),
		terminate: () => {
			port.terminated = true;
			child.kill();
		},
	};
	return port;
}

describe('parseInfo', () => {
	it('reads cp scores and the line', () => {
		expect(parseInfo('info depth 18 seldepth 24 multipv 1 score cp 188 nodes 1 nps 1 pv b5d3 a7a6 c1c2')).toEqual({ cp: 188, pv: ['b5d3', 'a7a6', 'c1c2'] });
	});
	it('maps mate scores to ±MATE_CP; mate 0 means the side to move is mated', () => {
		expect(parseInfo('info depth 5 score mate 2 pv d1h5 g7g6')?.cp).toBe(MATE_CP);
		expect(parseInfo('info depth 5 score mate -3 pv e8e7')?.cp).toBe(-MATE_CP);
		expect(parseInfo('info depth 0 score mate 0')).toEqual({ cp: -MATE_CP, pv: [] });
	});
	it('skips bound, secondary and score-less lines', () => {
		expect(parseInfo('info depth 12 score cp 40 lowerbound pv e2e4')).toBeNull();
		expect(parseInfo('info depth 12 multipv 2 score cp 30 pv d2d4')).toBeNull();
		expect(parseInfo('info depth 12 multipv 2 score cp 30 pv d2d4', 2)).toEqual({ cp: 30, pv: ['d2d4'] });
		expect(parseInfo('info depth 12 score cp 30 pv d2d4', 2)).toBeNull();
		expect(parseInfo('info string NNUE evaluation using nn.nnue')).toBeNull();
		expect(parseInfo('bestmove e2e4 ponder e7e5')).toBeNull();
	});
});

describe('engine (real Stockfish, shallow search)', () => {
	it('evaluates positions in turn, including a mated one', async () => {
		const port = nodePort();
		const engine = await startEngine(port, 'go depth 8');
		const a = await engine.evaluate(MOCKUP_FEN);
		expect(Number.isFinite(a.cp)).toBe(true);
		expect(a.pv[0]).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
		// Fool's mate: White to move is checkmated
		const b = await engine.evaluate('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
		expect(b).toEqual({ cp: -MATE_CP, pv: [] });
		engine.quit();
		expect(port.terminated).toBe(true);
	}, 20000);

	it('searches MultiPV lines when asked, and single lines again after', async () => {
		const engine = await startEngine(nodePort(), 'go depth 8');
		const multi = await engine.evaluate(MOCKUP_FEN, undefined, 3);
		expect(multi.lines).toHaveLength(3);
		expect(multi.lines![0]).toEqual(multi.pv);
		expect(new Set(multi.lines!.map((l) => l[0])).size).toBe(3);
		const single = await engine.evaluate(MOCKUP_FEN);
		expect(single.lines).toBeUndefined();
		engine.quit();
	}, 20000);

	it('kills the engine and rejects with AbortError when cancelled mid-search', async () => {
		const port = nodePort();
		const engine = await startEngine(port, 'go infinite');
		const ac = new AbortController();
		const pending = engine.evaluate(MOCKUP_FEN, ac.signal);
		setTimeout(() => ac.abort(), 100);
		await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
		expect(port.terminated).toBe(true);
		await expect(engine.evaluate(MOCKUP_FEN)).rejects.toMatchObject({ name: 'AbortError' });
	}, 20000);
});

describe('public/engine', () => {
	it('serves the same lite single-threaded build as the pinned npm package', () => {
		for (const file of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) {
			const served = readFileSync(new URL(`../../../../public/engine/${file}`, import.meta.url));
			expect(served.equals(readFileSync(require.resolve(`stockfish/bin/${file}`))), file).toBe(true);
		}
	});
});
