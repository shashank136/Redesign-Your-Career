// Checks for /api/review: the request may hold only chess facts, and the AI's answer must match the schema and
// mention no move that isn't the move played, the best move, part of the engine line, the opponent's best reply line,
// the opponent's idea line or one of the plan's engine lines.
import { Chess } from 'chess.js';
import { MAX_IDEA, MAX_LINE, MAX_PLAN_LINES, playLine, type PositionFacts, type PositionInput } from './facts';
import { ideaFen, PLAN_PLIES, type Theme } from './plans';
import type { Color } from './game';
import { lineToSan, MATE_CP } from './swings';
import { REVIEW_KEYS, type Review } from './templates';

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
export function parseReviewRequest(body: unknown): ReviewRequest | null {
	if (!isObj(body) || !onlyKeys(body, ['side', 'token', 'positions'])) return null;
	const { side, token, positions } = body;
	if ((side !== 'w' && side !== 'b') || !shortString(token, 2048)) return null;
	if (!Array.isArray(positions) || positions.length < 1 || positions.length > MAX_POSITIONS) return null;
	const out = positions.map((p) => position(p, side));
	if (out.some((p) => !p)) return null;
	const ids = new Set(out.map((p) => p!.id));
	if (ids.size !== out.length) return null;
	return { side, token, positions: out as PositionInput[] };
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
	const allowed = new Set([f.played, f.best, ...f.line, ...f.reply, ...(f.idea ?? []), ...(f.planLines ?? []).flat()].map(strip));
	const review = {} as Review;
	for (const key of REVIEW_KEYS) {
		const text = item[key];
		if (!shortString(text, LIMIT[key])) return { check: `length:${key}` };
		// the plan text must keep the plan: moves only from its consensus line, and every break and route still named by its square
		const own = key === 'plan' && f.plan?.themes.length ? new Set(lineToSan(f.fen, f.plan.line).map(strip)) : allowed;
		const bad = movesIn(text).find((m) => !own.has(m));
		if (bad) return { check: `move:${key}`, move: bad };
		if (key === 'plan' && f.plan) {
			const dropped = f.plan.themes.find((t) => KEPT[t.kind] && !KEPT[t.kind]!(t).some((sq) => text.includes(sq)));
			if (dropped) return { check: `plan_dropped:${dropped.kind}` };
		}
		review[key] = text;
	}
	return review;
}
