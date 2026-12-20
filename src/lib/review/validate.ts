// Checks for /api/review: the request may hold only chess facts. The AI's answer is checked card by card: each move it
// names must be legal in that card's position or appear in the card's engine lines (played + refutation, Better, target
// setup, the opponent's idea, the plan lines), a run of moves must replay legally in turn, and the plan text keeps its plan.
import { Chess } from 'chess.js';
import { MAX_IDEA, MAX_LINE, MAX_PLAN_LINES, playLine, type PositionFacts, type PositionInput } from './facts';
import { ideaFen, PLAN_PLIES, type Theme } from './plans';
import type { Color } from './game';
import { lineToSan, MATE_CP } from './swings';
import { planText, REVIEW_KEYS, type Review } from './templates';

export const MAX_BODY = 8 * 1024;
const MAX_POSITIONS = 3;

export interface ReviewRequest {
	side: Color;
	token: string;
	positions: PositionInput[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const onlyKeys = (o: Record<string, unknown>, keys: readonly string[]) => Object.keys(o).every((k) => keys.includes(k)) && keys.every((k) => k in o);
const shortString = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const isEval = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MATE_CP;

const BASE_KEYS = ['id', 'fen', 'played', 'line', 'reply', 'evalBefore', 'evalAfter'];
const moves = (v: unknown, max: number): v is string[] => Array.isArray(v) && v.length <= max && v.every((m) => shortString(m, 10));

function position(v: unknown, side: Color): PositionInput | null {
	// the opponent's idea and the plan lines are optional, so a page from before they existed still gets its review
	if (!isObj(v) || !BASE_KEYS.every((k) => k in v) || !Object.keys(v).every((k) => [...BASE_KEYS, 'idea', 'planLines'].includes(k))) return null;
	const { id, fen, played, line, reply, evalBefore, evalAfter, idea = [], planLines = [] } = v;
	if (!Number.isInteger(id) || (id as number) < 1 || (id as number) > MAX_POSITIONS) return null;
	if (!shortString(fen, 100) || !shortString(played, 10) || !isEval(evalBefore) || !isEval(evalAfter)) return null;
	if (!Array.isArray(line) || line.length < 1 || line.length > MAX_LINE || !line.every((m) => shortString(m, 10))) return null;
	if (!Array.isArray(reply) || reply.length > MAX_LINE || !reply.every((m) => shortString(m, 10))) return null;
	try {
		if (new Chess(fen).turn() !== side) return null; // the user is the side to move in every position
	} catch {
		return null;
	}
	if (!playLine(fen, [played]) || !playLine(fen, line) || !playLine(fen, [played, ...reply])) return null;
	if (!moves(idea, MAX_IDEA) || !Array.isArray(planLines) || planLines.length > MAX_PLAN_LINES || !planLines.every((l) => moves(l, PLAN_PLIES) && l.length > 0)) return null;
	// the idea is played from the same position with the opponent to move; there is none when the user is in check
	const passed = ideaFen(fen);
	if (idea.length && (!passed || !playLine(passed, idea))) return null;
	if (!planLines.every((l) => playLine(fen, l))) return null;
	return { id: id as number, fen, played, line: line as string[], reply: reply as string[], evalBefore, evalAfter, idea, planLines: planLines as string[][] };
}

/** The parsed request, or null for anything that isn't exactly the expected chess facts. */
export function parseReviewRequest(body: unknown, owner = false): ReviewRequest | null {
	// the owner's page (/api/me/review) is signed in by Cloudflare Access and sends no Turnstile token
	if (!isObj(body) || !onlyKeys(body, owner ? ['side', 'positions'] : ['side', 'token', 'positions'])) return null;
	const { side, token = '', positions } = body;
	if ((side !== 'w' && side !== 'b') || (!owner && !shortString(token, 2048))) return null;
	if (!Array.isArray(positions) || positions.length < 1 || positions.length > MAX_POSITIONS) return null;
	const out = positions.map((p) => position(p, side));
	if (out.some((p) => !p)) return null;
	const ids = new Set(out.map((p) => p!.id));
	if (ids.size !== out.length) return null;
	return { side, token: token as string, positions: out as PositionInput[] };
}

// Text that is unmistakably a move: castling, piece moves, pawn captures, promotions, and numbered pawn moves ("18.e4").
// A bare square like "e5" is read as a square, not a move.
const MOVE = /\bO-O(?:-O)?|\b[KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|\b[a-h]x[a-h][1-8](?:=[QRBN])?|\b[a-h][18]=[QRBN]|\b\d+\.(?:\.\.)?\s?[a-h][1-8](?:=[QRBN])?/g;
const strip = (san: string) => san.replace(/^\d+\.(?:\.\.)?\s?/, '').replace(/[+#!?]+$/, '');

/** The moves a text mentions, without check marks or move numbers. */
export const movesIn = (text: string) => (text.match(MOVE) ?? []).map(strip);

/** Plan themes the AI's plan text may not leave out, and the squares that name each: where the break lands, any square the route goes to ("with Bf4" names the d2-f4-d6 route). */
const KEPT: Partial<Record<Theme['kind'], (t: Theme) => string[]>> = { pawn_break: (t) => [t.squares[1]], pawn_kick: (t) => [t.squares[0]], piece_route: (t) => t.squares.slice(1) };

const LIMIT: Record<(typeof REVIEW_KEYS)[number], number> = { headline: 80, imbalances: 400, plan: 300, miss: 400, better: 300, rule: 240 };

/**
 * The first balanced {...} block in a model's answer, skipping code fences and any prose around it
 * (braces inside JSON strings don't count). Null when there is none.
 */
export function firstObject(text: string): string | null {
	const start = text.indexOf('{');
	if (start < 0) return null;
	let depth = 0;
	let inString = false;
	for (let i = start; i < text.length; i++) {
		const c = text[i];
		if (inString) {
			if (c === '\\') i++;
			else if (c === '"') inString = false;
		} else if (c === '"') inString = true;
		else if (c === '{') depth++;
		else if (c === '}' && --depth === 0) return text.slice(start, i + 1);
	}
	return null;
}

/** A card's engine lines in SAN: played + refutation, Better, target setup, the opponent's idea and the plan lines. */
function cardLines(f: PositionFacts): string[][] {
	const setup = f.plan?.setup.length ? lineToSan(f.fen, f.plan.setup) : [];
	return [[f.played, ...f.reply], f.line, setup, f.idea ?? [], ...(f.planLines ?? [])].filter((l) => l.length).map((l) => l.map(strip));
}

/** Runs of moves the text names in a row ("g4 then Nxe5", "13.g4 Bg6 14.Nxe5"): only spaces, commas, "then", "followed by" and move numbers between them. */
export function phrasesIn(text: string): string[][] {
	const out: string[][] = [];
	let last = -1;
	for (const m of text.matchAll(MOVE)) {
		const gap = last < 0 ? null : text.slice(last, m.index);
		if (gap !== null && /^[\s,]*(?:(?:and )?then|followed by)?[\s,]*(?:\d+\.(?:\.\.)?\s?|…)?$/i.test(gap)) out.at(-1)!.push(strip(m[0]));
		else out.push([strip(m[0])]);
		last = m.index + m[0].length;
	}
	return out;
}

/** The first move of a run written without its number ("with Nfxe5" instead of "with 17.Nfxe5"), or null. */
export function unnumbered(text: string, known: Set<string> = new Set()): string | null {
	let last = -1;
	for (const m of text.matchAll(MOVE)) {
		const gap = last < 0 ? null : text.slice(last, m.index);
		const inRun = gap !== null && /^[\s,]*(?:(?:and )?then|followed by)?[\s,]*(?:\d+\.(?:\.\.)?\s?|…)?$/i.test(gap);
		last = m.index + m[0].length;
		if (inRun || known.has(strip(m[0])) || /^\d/.test(m[0]) || /\d+\.(?:\.\.)?\s?$/.test(text.slice(0, m.index))) continue;
		return strip(m[0]);
	}
	return null;
}

/** Plays SAN moves from `fen` in turn; false at the first one that isn't legal there. */
function replays(fen: string | null, moves: string[]): boolean {
	if (!fen) return false;
	const game = new Chess(fen);
	try {
		for (const m of moves) game.move(m);
		return true;
	} catch {
		return false;
	}
}

/**
 * A phrase is fine when it is a stretch of one of the card's engine lines, or plays legally in turn from the card's
 * position with every move after the first taken from those lines (the first may be any legal move of the user's).
 */
function phraseOk(phrase: string[], f: PositionFacts, lines: string[][]): boolean {
	if (lines.some((l) => l.some((_, i) => phrase.every((m, j) => l[i + j] === m)))) return true;
	const known = new Set(lines.flat());
	return replays(f.fen, phrase) && phrase.slice(1).every((m) => known.has(m));
}

/** A card whose AI text failed a check: its id, the check's name and, for a move check, the move (SAN). Never the AI's text. */
export interface CardFailure {
	id: number;
	check: string;
	move?: string;
}

/**
 * The AI's reviews, card by card: the ones that pass every check, and a short failure record for each one that doesn't
 * (that card keeps its rule-based text). A string only when the whole answer is unusable (not JSON, no positions array).
 */
export function parseAiReviews(content: string, facts: PositionFacts[]): { reviews: Map<number, Review>; failed: CardFailure[] } | string {
	let json: unknown;
	try {
		json = JSON.parse(firstObject(content) ?? '');
	} catch {
		return 'not_json';
	}
	if (!isObj(json) || !Array.isArray(json.positions)) return 'schema';
	const reviews = new Map<number, Review>();
	const failed: CardFailure[] = [];
	const items = new Map<number, unknown>();
	for (const item of json.positions) if (isObj(item) && typeof item.id === 'number' && !items.has(item.id)) items.set(item.id, item);
	for (const f of facts) {
		const item = items.get(f.id);
		const fail = cardFailure(item, f);
		if (typeof fail === 'object' && 'check' in fail) failed.push({ id: f.id, ...fail });
		else reviews.set(f.id, fail);
	}
	return { reviews, failed };
}

/** One card's checks: its review, or which check failed. */
function cardFailure(item: unknown, f: PositionFacts): Review | { check: string; move?: string } {
	if (item === undefined) return { check: 'missing' };
	if (!isObj(item) || !onlyKeys(item, ['id', ...REVIEW_KEYS])) return { check: 'schema_keys' };
	const lines = cardLines(f);
	// moves the card's own facts write out, word for word: its lines, and the routes in the sentences sent with them ("…Nf7-g5+")
	const prose = new Set(movesIn([f.ideaText ?? '', f.plan ? planText(f.plan, f.fen, new Chess(f.fen).turn()) : ''].join(' ')));
	const known = new Set([...lines.flat(), ...prose]);
	const review = {} as Review;
	for (const key of REVIEW_KEYS) {
		const text = item[key];
		if (!shortString(text, LIMIT[key])) return { check: `length:${key}` };
		// the plan text must keep the plan: moves only from its consensus line, and every break and route still named by its square
		if (key === 'plan' && f.plan?.themes.length) {
			const own = new Set([...lineToSan(f.fen, f.plan.line).map(strip), ...prose]);
			const bad = movesIn(text).find((m) => !own.has(m));
			if (bad) return { check: 'move:plan', move: bad };
		} else {
			const bad = phrasesIn(text).find((ph) => !ph.every((m) => prose.has(m)) && !phraseOk(ph, f, lines));
			if (bad) return { check: bad.length > 1 ? `sequence:${key}` : `move:${key}`, move: bad.join(' ') };
		}
		if (key === 'plan' && f.plan) {
			const dropped = f.plan.themes.find((t) => KEPT[t.kind] && !KEPT[t.kind]!(t).some((sq) => text.includes(sq)));
			if (dropped) return { check: `plan_dropped:${dropped.kind}` };
		}
		const bare = unnumbered(text, known);
		if (bare) return { check: `unnumbered:${key}`, move: bare };
		review[key] = text;
	}
	return review;
}
