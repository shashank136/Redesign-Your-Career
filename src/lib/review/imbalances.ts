// Silman's imbalances, read from a position by fixed rules (no engine), and what a move did to them.
// Pure functions shared by the browser and the /api/review route, which recomputes them from the FEN.
import { Chess, type Square } from 'chess.js';
import type { Color } from './game';

export const IMBALANCE_TYPES = [
	'material',
	'exchange',
	'bad_bishop',
	'outpost',
	'bishop_pair',
	'king_safety',
	'passed_pawn',
	'development',
	'uncastled_king',
	'open_file',
	'space',
	'isolated_pawn',
	'backward_pawn',
	'doubled_pawn',
	'pawn_islands',
] as const;
export type ImbalanceType = (typeof IMBALANCE_TYPES)[number];

export const MOVE_EFFECTS = [
	'traded_good_piece_for_bad_bishop',
	'gave_up_outpost',
	'created_hole',
	'weakened_king_shield',
	'opened_file_toward_king',
	'opened_file_for_opponent',
	'ignored_development',
	'allowed_fork',
	'allowed_discovered',
	'ignored_threat',
	'removed_defender',
	'left_piece_undefended',
	'missed_tactic',
] as const;
export type MoveEffect = (typeof MOVE_EFFECTS)[number];

export type Who = 'user' | 'opponent';

export interface Imbalance {
	type: ImbalanceType;
	/** whose feature it is (the side with the bad bishop, the outpost, the isolated pawn …) */
	owner: Who;
	/** who it helps */
	favours: Who | 'neutral';
	squares: string[];
	/** short label for a chip, e.g. "e5 outpost", "bad light bishop" */
	text: string;
}

/** Most important first; detectImbalances sorts by this. */
const RANK: Record<ImbalanceType, number> = Object.fromEntries(IMBALANCE_TYPES.map((t, i) => [t, i])) as Record<ImbalanceType, number>;

const FILES = 'abcdefgh';
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 } as const;
type Kind = keyof typeof VALUE;
interface Piece {
	sq: string;
	type: Kind;
	color: Color;
	file: number; // 0-7
	rank: number; // 1-8
}

const sq = (file: number, rank: number) => `${FILES[file]}${rank}` as Square;
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const isLight = (p: { file: number; rank: number }) => (p.file + p.rank - 1) % 2 === 1;
/** rank counted from the given side: 1 = its back rank */
const rel = (rank: number, c: Color) => (c === 'w' ? rank : 9 - rank);
const ahead = (c: Color) => (c === 'w' ? 1 : -1);

/** A position, read once, with the helpers the rules share. */
class Pos {
	readonly game: Chess;
	readonly pieces: Piece[];
	constructor(fen: string) {
		this.game = new Chess(fen);
		this.pieces = this.game.board().flatMap((row) => row.filter((s) => s !== null).map((s) => ({ sq: s.square, type: s.type as Kind, color: s.color, file: s.square.charCodeAt(0) - 97, rank: Number(s.square[1]) })));
	}
	of(color: Color, type?: Kind) {
		return this.pieces.filter((p) => p.color === color && (!type || p.type === type));
	}
	at(file: number, rank: number) {
		return this.pieces.find((p) => p.file === file && p.rank === rank);
	}
	pawnsOnFile(color: Color, file: number) {
		return this.of(color, 'p').filter((p) => p.file === file);
	}
	attacked(square: string, by: Color) {
		return this.game.isAttacked(square as Square, by);
	}
	material(color: Color) {
		return this.of(color).reduce((s, p) => s + VALUE[p.type], 0);
	}
	king(color: Color) {
		return this.of(color, 'k')[0];
	}
}

const pawnWord = (n: number) => (n === 1 ? 'a pawn' : `${n} pawns`);

/** Squares the enemy pawns can never attack: no enemy pawn on an adjacent file further up the board (from `owner`'s side). */
function isHole(pos: Pos, owner: Color, file: number, rank: number) {
	const enemy = other(owner);
	return ![file - 1, file + 1].some((f) => f >= 0 && f < 8 && pos.pawnsOnFile(enemy, f).some((p) => (owner === 'w' ? p.rank > rank : p.rank < rank)));
}

/** Holes for `owner` in the enemy half (relative ranks 5-6, files b-g) that an own pawn defends. */
function outposts(pos: Pos, owner: Color): string[] {
	const out: string[] = [];
	for (let file = 1; file <= 6; file++)
		for (const r of [5, 6]) {
			const rank = owner === 'w' ? r : 9 - r;
			const here = pos.at(file, rank);
			if (here?.type === 'p') continue;
			if (!isHole(pos, owner, file, rank)) continue;
			const supported = [file - 1, file + 1].some((f) => pos.at(f, rank - ahead(owner))?.type === 'p' && pos.at(f, rank - ahead(owner))?.color === owner);
			if (supported) out.push(sq(file, rank));
		}
	return out;
}

/** Holes in `side`'s own half (relative ranks 3-4, files b-g) that the enemy could use. */
function holesIn(pos: Pos, side: Color): string[] {
	const enemy = other(side);
	const out: string[] = [];
	for (let file = 1; file <= 6; file++)
		for (const r of [3, 4]) {
			const rank = side === 'w' ? r : 9 - r;
			if (pos.at(file, rank)?.type === 'p') continue;
			if (isHole(pos, enemy, file, rank)) out.push(sq(file, rank));
		}
	return out;
}

/**
 * A bishop hemmed in by its own pawns: 3+ own pawns on its colour, and it stands behind one of them that is
 * a centre pawn (c-f files) blocked by an enemy pawn, so the wall can't move.
 */
function badBishops(pos: Pos, color: Color): Piece[] {
	const pawns = pos.of(color, 'p');
	const enemy = other(color);
	return pos.of(color, 'b').filter((b) => {
		const same = pawns.filter((p) => isLight(p) === isLight(b));
		const wall = same.some((p) => {
			const front = pos.at(p.file, p.rank + ahead(color));
			return p.file >= 2 && p.file <= 5 && front?.type === 'p' && front.color === enemy && rel(b.rank, color) < rel(p.rank, color);
		});
		return same.length >= 3 && wall;
	});
}

interface PawnFacts {
	isolated: Piece[];
	doubled: number[]; // files
	backward: Piece[];
	passed: Piece[];
	islands: number;
}

function pawnFacts(pos: Pos, color: Color): PawnFacts {
	const enemy = other(color);
	const pawns = pos.of(color, 'p');
	const files = new Set(pawns.map((p) => p.file));
	const isolated = pawns.filter((p) => !files.has(p.file - 1) && !files.has(p.file + 1));
	const doubled = [...files].filter((f) => pos.pawnsOnFile(color, f).length > 1).sort();
	const passed = pawns.filter((p) => ![p.file - 1, p.file, p.file + 1].some((f) => pos.pawnsOnFile(enemy, f).some((e) => (color === 'w' ? e.rank > p.rank : e.rank < p.rank))));
	// Backward: has neighbours, but all of them are further advanced, and the square in front is covered by an enemy pawn.
	const backward = pawns.filter((p) => {
		if (isolated.includes(p) || passed.includes(p)) return false;
		const neighbours = pawns.filter((n) => Math.abs(n.file - p.file) === 1);
		if (!neighbours.every((n) => rel(n.rank, color) > rel(p.rank, color))) return false;
		const front = p.rank + ahead(color);
		return [p.file - 1, p.file + 1].some((f) => {
			const e = pos.at(f, front + ahead(color));
			return e?.type === 'p' && e.color === enemy;
		});
	});
	let islands = 0;
	for (let f = 0; f < 8; f++) if (files.has(f) && !files.has(f - 1)) islands++;
	return { isolated, doubled, backward, passed, islands };
}

/** Squares in the enemy half (relative ranks 5-8) that `color` attacks. */
function space(pos: Pos, color: Color): number {
	let n = 0;
	for (let file = 0; file < 8; file++) for (const r of [5, 6, 7, 8]) if (pos.attacked(sq(file, color === 'w' ? r : 9 - r), color)) n++;
	return n;
}

const backRankMinors = (pos: Pos, color: Color) => [...pos.of(color, 'n'), ...pos.of(color, 'b')].filter((p) => rel(p.rank, color) === 1);
const uncastled = (pos: Pos, color: Color) => {
	const k = pos.king(color);
	return !!k && rel(k.rank, color) === 1 && k.file >= 3 && k.file <= 5;
};

/** King-shield weakness: 2 per missing shield pawn, 1 per advanced one, 1 per king-zone square the enemy attacks. */
function kingDanger(pos: Pos, color: Color): { score: number; squares: string[] } {
	const k = pos.king(color);
	// Only a king tucked away on a wing; one still in the centre is covered by uncastled_king.
	if (!k || rel(k.rank, color) > 2 || (k.file >= 3 && k.file <= 4)) return { score: 0, squares: [] };
	let score = 0;
	const squares: string[] = [];
	for (let f = Math.max(0, k.file - 1); f <= Math.min(7, k.file + 1); f++) {
		const shield = pos.pawnsOnFile(color, f).map((p) => rel(p.rank, color));
		if (shield.includes(2)) continue;
		if (shield.includes(3)) score += 1;
		else score += 2;
		squares.push(sq(f, color === 'w' ? 2 : 7));
	}
	for (let f = k.file - 1; f <= k.file + 1; f++)
		for (let r = k.rank - 1; r <= k.rank + 1; r++) if (f >= 0 && f < 8 && r >= 1 && r <= 8 && pos.attacked(sq(f, r), other(color))) score += 1;
	return { score, squares };
}

const kingShield = (fen: string, color: Color) => kingDanger(new Pos(fen), color).score;

/** `color`'s outpost squares (outposts() above), for the plan themes in plans.ts. */
export const outpostSquares = (fen: string, color: Color) => outposts(new Pos(fen), color);
/** The squares of `color`'s bad bishops (badBishops() above). */
export const badBishopSquares = (fen: string, color: Color) => badBishops(new Pos(fen), color).map((b) => b.sq);

/** All imbalances in a position, from `user`'s point of view, most important first. */
export function detectImbalances(fen: string, user: Color): Imbalance[] {
	const pos = new Pos(fen);
	const out: Imbalance[] = [];
	const who = (c: Color): Who => (c === user ? 'user' : 'opponent');
	const add = (type: ImbalanceType, owner: Color, favours: Color | 'neutral', squares: string[], text: string) =>
		out.push({ type, owner: who(owner), favours: favours === 'neutral' ? 'neutral' : who(favours), squares, text });

	for (const c of ['w', 'b'] as const) {
		const e = other(c);
		// Material and the exchange
		const diff = pos.material(c) - pos.material(e);
		const rooks = pos.of(c, 'r').length - pos.of(e, 'r').length;
		const minors = pos.of(c, 'n').length + pos.of(c, 'b').length - pos.of(e, 'n').length - pos.of(e, 'b').length;
		if (rooks > 0 && minors < 0) add('exchange', c, c, pos.of(c, 'r').map((p) => p.sq), 'up the exchange');
		else if (diff > 0) add('material', c, c, [], `up ${pawnWord(diff)}`);

		// Bishops
		const bishops = pos.of(c, 'b');
		if (bishops.length >= 2 && new Set(bishops.map(isLight)).size === 2 && pos.of(e, 'b').length < 2) add('bishop_pair', c, c, bishops.map((b) => b.sq), 'bishop pair');
		for (const b of badBishops(pos, c)) {
			const pawns = pos.of(c, 'p').filter((p) => isLight(p) === isLight(b)).map((p) => p.sq);
			add('bad_bishop', c, e, [b.sq, ...pawns], `bad ${isLight(b) ? 'light' : 'dark'} bishop`);
		}

		// Outposts
		for (const s of outposts(pos, c)) add('outpost', c, c, [s], `${s} outpost`);

		// Pawns
		const pf = pawnFacts(pos, c);
		for (const p of pf.passed) add('passed_pawn', c, c, [p.sq], `passed ${FILES[p.file]}-pawn`);
		for (const p of pf.isolated) add('isolated_pawn', c, e, [p.sq], `isolated ${FILES[p.file]}-pawn`);
		for (const p of pf.backward) add('backward_pawn', c, e, [p.sq], `backward ${FILES[p.file]}-pawn`);
		for (const f of pf.doubled) add('doubled_pawn', c, e, pos.pawnsOnFile(c, f).map((p) => p.sq), `doubled ${FILES[f]}-pawns`);
		const theirIslands = pawnFacts(pos, e).islands;
		if (pf.islands > theirIslands) add('pawn_islands', c, e, [], `${pf.islands} pawn islands against ${theirIslands}`);

		// Space
		const mine = space(pos, c);
		const theirs = space(pos, e);
		if (mine - theirs >= 4) add('space', c, c, [], `more space (${mine} squares to ${theirs})`);

		// Files: a rook or queen on an open file, or on a file that's half-open for it
		for (let f = 0; f < 8; f++) {
			if (pos.pawnsOnFile(c, f).length) continue;
			const heavy = [...pos.of(c, 'r'), ...pos.of(c, 'q')].filter((p) => p.file === f);
			if (!heavy.length) continue;
			const open = pos.pawnsOnFile(e, f).length === 0;
			add('open_file', c, c, heavy.map((p) => p.sq), `${open ? 'open' : 'half-open'} ${FILES[f]}-file`);
		}

		// King safety and development (development only until move 15)
		const danger = kingDanger(pos, c);
		if (danger.score - kingDanger(pos, e).score >= 2) add('king_safety', c, e, danger.squares, 'weakened king');
		if (pos.game.moveNumber() <= 15) {
			const lag = backRankMinors(pos, c);
			if (lag.length > backRankMinors(pos, e).length) add('development', c, e, lag.map((p) => p.sq), `${lag.length} minor piece${lag.length > 1 ? 's' : ''} undeveloped`);
			if (uncastled(pos, c) && !uncastled(pos, e)) add('uncastled_king', c, e, [pos.king(c).sq], 'king not castled');
		}
	}
	return out.sort((a, b) => RANK[a.type] - RANK[b.type]);
}

const uciMove = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** Plays a UCI move; null if it isn't legal. */
function play(fen: string, uci: string) {
	const game = new Chess(fen);
	try {
		return game.move(uciMove(uci));
	} catch {
		return null;
	}
}

const develops = (fen: string, uci: string, color: Color) => {
	const m = play(fen, uci);
	if (!m) return false;
	return m.san.startsWith('O-O') || ((m.piece === 'n' || m.piece === 'b') && rel(Number(m.from[1]), color) === 1);
};

export type TacticEffect = 'allowed_fork' | 'allowed_discovered' | 'ignored_threat' | 'removed_defender' | 'left_piece_undefended';
/** A tactical effect and the user's pieces it concerns, e.g. { effect: 'removed_defender', squares: ['d5'] }. */
export interface Tactic {
	effect: TacticEffect;
	squares: string[];
	/** allowed_fork: the opponent's forking move, SAN */
	move?: string;
}

const pieceAt = (game: Chess, square: string) => game.get(square as Square);
const valueOf = (type: string) => VALUE[type as Kind];
const minValue = (game: Chess, squares: Square[]) => Math.min(...squares.map((s) => valueOf(pieceAt(game, s)!.type)));
/** Some attacker is worth no more than the piece: trading on it is at least even for the attacker. */
function threatened(game: Chess, square: string) {
	const p = pieceAt(game, square);
	if (!p) return false; // after castling the rook stands where nothing stood before
	const att = game.attackers(square as Square, other(p.color));
	return att.length > 0 && minValue(game, att) <= valueOf(p.type);
}
/** Attacked and either undefended or attacked by something cheaper. */
function loose(game: Chess, square: string) {
	const p = pieceAt(game, square);
	if (!p) return false; // after castling the rook stands where nothing stood before
	const att = game.attackers(square as Square, other(p.color));
	if (!att.length) return false;
	return game.attackers(square as Square, p.color).length === 0 || minValue(game, att) < valueOf(p.type);
}
const pieceSquares = (game: Chess, color: Color) =>
	game.board().flatMap((row) => row.filter((s) => s && s.color === color && s.type !== 'k').map((s) => s!.square as string));

/** The opponent's safe moves that attack two or more loose user pieces (not pawns; the king counts), keyed "from-to". */
function forks(fen: string, user: Color): Map<string, { san: string; squares: string[] }> {
	const out = new Map<string, { san: string; squares: string[] }>();
	let game: Chess;
	try {
		game = new Chess(fen);
	} catch {
		return out;
	}
	for (const m of game.moves({ verbose: true })) {
		const g = new Chess(m.after);
		const forker = valueOf(m.piece);
		const att = g.attackers(m.to, user);
		if (att.length && (g.attackers(m.to, other(user)).length === 0 || minValue(g, att) < forker)) continue; // it would just be taken
		const targets = g.board().flatMap((row) =>
			row.filter((s) => s && s.color === user && s.type !== 'p' && g.attackers(s.square, other(user)).includes(m.to) && (s.type === 'k' || valueOf(s.type) > forker || g.attackers(s.square, user).length === 0)).map((s) => s!.square as string),
		);
		if (targets.length >= 2) out.set(`${m.from}-${m.to}`, { san: m.san, squares: targets });
	}
	return out;
}

/**
 * A discovered attack in the opponent's reply: moving away uncovers a line from another of their bishops, rooks or queens
 * onto one of the user's pieces (not a pawn) that it didn't hit before, and that piece is the king, undefended, worth
 * more than the attacker, or the moving piece gives check (two threats at once). Returns that piece's square.
 */
function discovered(fen: string, reply: { from: string; to: string; after: string }, user: Color): string | null {
	const pre = new Chess(fen);
	const g = new Chess(reply.after);
	const them = other(user);
	const found: string[] = [];
	for (const s of g.board().flat()) {
		if (!s || s.color !== them || !'brq'.includes(s.type) || s.square === reply.to) continue;
		for (const t of g.board().flat()) {
			if (!t || t.color !== user || t.type === 'p') continue;
			if (!g.attackers(t.square, them).includes(s.square) || pre.attackers(t.square, them).includes(s.square)) continue;
			if (t.type === 'k' || g.isCheck() || !g.attackers(t.square, user).length || valueOf(t.type) > valueOf(s.type)) found.push(t.square);
		}
	}
	// a check from the uncovered piece is the means; the other piece it opens onto is what's won (the f8 rook)
	return found.find((q) => pieceAt(g, q)!.type !== 'k') ?? found[0] ?? null;
}

/** Plays UCI moves in turn from `fen`; stops at the first illegal one. */
function replayLine(fen: string, ucis: string[]) {
	const out: NonNullable<ReturnType<typeof play>>[] = [];
	for (const u of ucis) {
		const m = play(out.at(-1)?.after ?? fen, u);
		if (!m) break;
		out.push(m);
	}
	return out;
}

/** The position with the other side to move (en passant cleared), or null when that isn't a legal position. */
export function passTurn(fen: string): string | null {
	const f = fen.split(' ');
	f[1] = f[1] === 'w' ? 'b' : 'w';
	f[3] = '-';
	try {
		const g = new Chess(f.join(' '));
		return g.isCheck() ? null : g.fen();
	} catch {
		return null;
	}
}

/**
 * Loose pieces and forks the user's move caused or left, counted by attackers and defenders before and after it.
 * Each piece gets one label, first match: ignored_threat (threatened before, loose after), removed_defender
 * (the piece that moved defended it, and it's loose now), left_piece_undefended (attacked with no defender after).
 * allowed_fork: a safe opponent move now hits two loose pieces, and that fork wasn't there before the move.
 */
export function detectTactics(before: string, playedUci: string, replyUcis: string[] = [], nextUci?: string): Tactic[] {
	const move = play(before, playedUci);
	if (!move) return [];
	const user = move.color;
	const pre = new Chess(before);
	const post = new Chess(move.after);
	const found: Record<Exclude<TacticEffect, 'allowed_fork' | 'allowed_discovered'>, string[]> = { ignored_threat: [], removed_defender: [], left_piece_undefended: [] };
	for (const square of pieceSquares(post, user)) {
		if (square === move.to) continue; // the moved piece itself
		if (threatened(pre, square) && loose(post, square)) found.ignored_threat.push(square);
		else if (pre.attackers(square as Square, user).includes(move.from) && loose(post, square)) found.removed_defender.push(square);
		else if (post.attackers(square as Square, other(user)).length && !post.attackers(square as Square, user).length) found.left_piece_undefended.push(square);
	}
	const out: Tactic[] = [];
	const passed = passTurn(before);
	const old = passed ? forks(passed, user) : new Map();
	// With the engine's reply known, a fork counts only if it is real: the reply hits two pieces from its square, and after the
	// defence the same piece takes one of them (28.Nf5+ Kh7 29.Nxd4). 25.Nf5 Qb4 26.N7d6+ is not a fork: the blow is the discovery.
	const line = replyUcis.length ? replayLine(move.after, replyUcis.slice(0, 3)) : [];
	const now = forks(move.after, user);
	let fork = line.length ? undefined : [...now].find(([key]) => !old.has(key))?.[1]; // no reply to test: any new fork
	if (line[0]) {
		const hit = now.get(`${line[0].from}-${line[0].to}`);
		if (hit && (!line[2] || (line[2].from === line[0].to && !!line[2].captured && hit.squares.includes(line[2].to)))) fork = hit;
	}
	if (fork) out.push({ effect: 'allowed_fork', squares: fork.squares, move: fork.san });
	else {
		// a discovered attack: in the move the opponent actually played (25.Nxh6+ opens the f-file onto f8), else in the engine's next two
		const actual = nextUci ? play(move.after, nextUci) : null;
		for (const [m, from] of [[actual, move.after], [line[0], move.after], [line[2], line[1]?.after]] as const) {
			const target = m && from && discovered(from, m, user);
			if (target) {
				out.push({ effect: 'allowed_discovered', squares: [target], move: m.san });
				break;
			}
		}
	}
	for (const effect of ['ignored_threat', 'removed_defender', 'left_piece_undefended'] as const) if (found[effect].length) out.push({ effect, squares: found[effect] });
	return out;
}

export interface OpenedFile {
	file: string;
	/** the first of the user's pieces or pawns the opponent's rook or queen now looks at down the file (the king if it's there); null if none in sight */
	target: string | null;
	king: boolean;
	/** the opponent's pawn capture that opened it (UCI), when it wasn't the user's own pawn leaving the file */
	by: string | null;
}

/**
 * A file the user's pawn move opened for the opponent's rook or queen: the user's pawn left its file by capturing, or the
 * opponent's best reply takes that pawn with a pawn and leaves the file free of their own pawns (20.e4 fxe4 opens the f-file).
 */
export function openedFile(before: string, playedUci: string, replyUci?: string): OpenedFile | null {
	const move = play(before, playedUci);
	if (!move || move.piece !== 'p') return null;
	const user = move.color;
	const enemy = other(user);
	const reply = replyUci ? play(move.after, replyUci) : null;
	const own = move.from[0] !== move.to[0] && new Pos(move.after).pawnsOnFile(user, move.from.charCodeAt(0) - 97).length === 0;
	const theirs = !!reply && reply.piece === 'p' && reply.to === move.to && new Pos(reply.after).pawnsOnFile(enemy, reply.from.charCodeAt(0) - 97).length === 0;
	if (!own && !theirs) return null;
	const file = theirs ? reply!.from[0] : move.from[0];
	const game = new Chess(theirs ? reply!.after : move.after);
	const heavy = [1, 2, 3, 4, 5, 6, 7, 8].map((r) => `${file}${r}` as Square).filter((q) => game.get(q)?.color === enemy && 'rq'.includes(game.get(q)!.type));
	if (!heavy.length) return null;
	// look down the file from the opponent's heavy piece nearest the user's side
	const step = user === 'w' ? -1 : 1;
	const from = heavy.sort((a, b) => (Number(a[1]) - Number(b[1])) * step)[heavy.length - 1];
	let target: string | null = null;
	for (let r = Number(from[1]) + step; r >= 1 && r <= 8; r += step) {
		const p = game.get(`${file}${r}` as Square);
		if (!p) continue;
		if (p.color === user) target = `${file}${r}`;
		break;
	}
	return { file, target, king: !!target && game.get(target as Square)?.type === 'k', by: theirs ? reply!.lan : null };
}

/**
 * What the user's move did, judged against the position before it and the engine's best move.
 * `tactical` is the swing tag from swings.ts; a tactical swing always gets missed_tactic.
 */
export function detectMoveEffects(before: string, playedUci: string, bestUci: string | undefined, tactical: boolean, replyUci?: string): MoveEffect[] {
	const move = play(before, playedUci);
	if (!move) return [];
	const user = move.color;
	const enemy = other(user);
	const pre = new Pos(before);
	const post = new Pos(move.after);
	const out: MoveEffect[] = [];

	if (move.captured === 'b' && (move.piece === 'b' || move.piece === 'n') && badBishops(pre, enemy).some((b) => b.sq === move.to)) out.push('traded_good_piece_for_bad_bishop');
	const lostOutposts = outposts(pre, user).filter((s) => !outposts(post, user).includes(s));
	if (lostOutposts.length) out.push('gave_up_outpost');
	const opened = openedFile(before, playedUci, replyUci);
	if (opened) out.push(opened.king ? 'opened_file_toward_king' : 'opened_file_for_opponent');
	if (move.piece === 'p') {
		const newHoles = holesIn(post, user).filter((s) => !holesIn(pre, user).includes(s));
		if (newHoles.length) out.push('created_hole');
		if (kingShield(move.after, user) - kingShield(before, user) >= 2) out.push('weakened_king_shield');
	}
	const lagging = backRankMinors(pre, user).length > 0 || uncastled(pre, user);
	if (pre.game.moveNumber() <= 15 && lagging && bestUci && !develops(before, playedUci, user) && develops(before, bestUci, user)) out.push('ignored_development');
	for (const t of detectTactics(before, playedUci, replyUci ? [replyUci] : [])) out.push(t.effect);
	if (tactical) out.push('missed_tactic');
	return out;
}
