// Stockfish (lite, single-threaded WASM) in a Web Worker, spoken to over UCI. Created only when the reader
// clicks Analyze, so the article never downloads the engine otherwise. One engine per analysis.
import { MATE_CP, type Eval } from '../../lib/review/swings';

export const ENGINE_URL = '/engine/stockfish-19-lite-single.js';
export const GO = 'go depth 18 movetime 1500';

/** The engine as text lines in and out: a Web Worker in the browser, Node's stockfish build in tests. */
export interface UciPort {
	send(cmd: string): void;
	listen(onLine: (line: string) => void, onError: (err: Error) => void): void;
	terminate(): void;
}

export function workerPort(url = ENGINE_URL): UciPort {
	const worker = new Worker(url);
	return {
		send: (cmd) => worker.postMessage(cmd),
		listen(onLine, onError) {
			worker.onmessage = (e: MessageEvent) => typeof e.data === 'string' && onLine(e.data);
			worker.onerror = (e: ErrorEvent) => {
				e.preventDefault();
				onError(new Error('The engine failed to load.'));
			};
		},
		terminate: () => worker.terminate(),
	};
}

/**
 * The score and line from an `info` line, from the side to move's view; null for lines without a score or
 * for bound (lowerbound/upperbound) and secondary (multipv > 1) lines. Mate scores become ±MATE_CP;
 * "mate 0" means the side to move is mated.
 */
export function parseInfo(line: string): Eval | null {
	if (!line.startsWith('info ') || / (lower|upper)bound/.test(line)) return null;
	const multipv = / multipv (\d+)/.exec(line);
	if (multipv && multipv[1] !== '1') return null;
	const score = / score (cp|mate) (-?\d+)/.exec(line);
	if (!score) return null;
	const n = Number(score[2]);
	const cp = score[1] === 'cp' ? n : n > 0 ? MATE_CP : -MATE_CP;
	const pv = / pv (.+)$/.exec(line)?.[1].trim().split(/\s+/) ?? [];
	return { cp, pv };
}

const abortError = () => new DOMException('Analysis cancelled', 'AbortError');

export interface Engine {
	/** Resolves with the engine's last full verdict when it sends `bestmove`. Calls must not overlap. */
	evaluate(fen: string, signal?: AbortSignal): Promise<Eval>;
	quit(): void;
}

/** Starts the engine and waits until it is ready. Aborting kills the worker. */
export async function startEngine(port: UciPort = workerPort(), go = GO, signal?: AbortSignal): Promise<Engine> {
	let onLine: (line: string) => void = () => {};
	let fail: (err: Error) => void = () => {};
	let dead: Error | null = null;
	port.listen(
		(line) => onLine(line),
		(err) => {
			dead = err;
			fail(err);
		},
	);
	const quit = () => {
		dead ??= abortError();
		port.terminate();
	};

	const waitFor = (word: string, send: string[], signal?: AbortSignal) =>
		new Promise<string>((resolve, reject) => {
			if (dead) return reject(dead);
			const onAbort = () => {
				quit();
				reject(abortError());
			};
			if (signal?.aborted) return onAbort();
			signal?.addEventListener('abort', onAbort, { once: true });
			fail = (err) => {
				signal?.removeEventListener('abort', onAbort);
				reject(err);
			};
			onLine = (line) => {
				if (!line.startsWith(word)) return void collect(line);
				signal?.removeEventListener('abort', onAbort);
				resolve(line);
			};
			send.forEach((cmd) => port.send(cmd));
		});

	let latest: Eval | null = null;
	const collect = (line: string) => {
		const info = parseInfo(line);
		if (info) latest = info;
	};
	const takeLatest = () => {
		const out = latest;
		latest = null;
		return out;
	};

	await waitFor('uciok', ['uci'], signal);
	await waitFor('readyok', ['ucinewgame', 'isready'], signal);

	return {
		async evaluate(fen, signal) {
			takeLatest();
			await waitFor('bestmove', [`position fen ${fen}`, go], signal);
			const result = takeLatest();
			if (!result) throw new Error('The engine gave no score.');
			return result;
		},
		quit,
	};
}
