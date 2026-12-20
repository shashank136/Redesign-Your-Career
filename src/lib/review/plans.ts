// What an engine line is trying to do, read from its moves by fixed rules: piece routes, pawn breaks, rooks to files,
// outposts, trades and king walks. Used for the opponent's idea (thinking step 1) and, across MultiPV lines, the plan.
import { Chess, type Move, type Square } from 'chess.js';
import type { Color } from './game';
import { badBishopSquares, outpostSquares, passTurn, type Imbalance } from './imbalances';

export type ThemeKind = 'piece_route' | 'pawn_break' | 'pawn_kick' | 'rook_to_file' | 'outpost_reached' | 'trade' | 'king_activation' | 'prophylaxis' | 'piece_to';

export interface Theme {
	kind: ThemeKind;
	/** the same idea in two lines has the same key, e.g. "pawn_break:e4" (the pawn it hits), "piece_route:n:c5" */
	key: string;
	/** the moves, Silman style: "f7-f5", "Nf6-d7-c5" (Black's prefixed with "…") */
	moves: string;
	/** what it does: "opening the f-file", "heading for the c5 outpost" */
	text: string;
	/** index in the line of its first move */
	ply: number;
	/** the squares it uses: a route's path, a break's pawn and target, a rook's new square … */
	squares: string[];
	/** trades only: true when it swaps off the side's bad bishop or the opponent's outpost piece, false for the reverse */
	good?: boolean;
	/** themes of one piece: the square it stood on at the start of the line, so a route and the trade it ends in group together */
	piece?: string;
}

const PIECE: Record<string, string> = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', k: 'king', p: 'pawn' };
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const uciMove = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
const fileOf = (square: string) => square[0];
const rankOf = (square: string) => Number(square[1]);

/** "f7-f5", "Nf6xd5", "…Qd8-h4+": the long form of a move, with "…" for Black. */
export function longMove(m: Move): string {
	if (m.san.startsWith('O-O')) return `${m.color === 'b' ? '…' : ''}${m.san}`;
	const piece = m.piece === 'p' ? '' : m.piece.toUpperCase();
	const check = /[+#]$/.exec(m.san)?.[0] ?? '';
	return `${m.color === 'b' ? '…' : ''}${piece}${m.from}${m.captured ? 'x' : '-'}${m.to}${m.promotion ? `=${m.promotion.toUpperCase()}` : ''}${check}`;
}

/** Plays a UCI line from `fen`; stops at the first move that isn't legal. */
function play(fen: string, uci: string[]): Move[] {
	const game = new Chess(fen);
	const out: Move[] = [];
	for (const u of uci) {
		try {
			out.push(game.move(uciMove(u)));
		} catch {
			break;
		}
	}
	return out;
}

const pawnsOn = (game: Chess, color: Color, file: string) => [1, 2, 3, 4, 5, 6, 7, 8].filter((r) => game.get(`${file}${r}` as Square)?.type === 'p' && game.get(`${file}${r}` as Square)?.color === color).length;

/** Queens off and at most a rook and a minor piece (or less) each, besides pawns. */
function isEndgame(fen: string): boolean {
	const pieces = new Chess(fen).board().flat().filter((s) => s && s.type !== 'p' && s.type !== 'k');
	if (pieces.some((s) => s!.type === 'q')) return false;
	return (['w', 'b'] as const).every((c) => pieces.filter((s) => s!.color === c).reduce((n, s) => n + VALUE[s!.type], 0) <= 8);
}

/** Chebyshev distance from the four centre squares. */
const fromCentre = (square: string) => Math.max(Math.abs(square.charCodeAt(0) - 100.5), Math.abs(rankOf(square) - 4.5));

/** The themes of `side`'s moves in a UCI line from `fen` (side defaults to the side to move), in line order. */
export function lineThemes(fen: string, uci: string[], side: Color = new Chess(fen).turn()): Theme[] {
	const moves = play(fen, uci);
	const out: Theme[] = [];
	// a piece's path, and the ply it reached each square after the first (plies[j] for path[j + 1])
	const routes = new Map<string, { piece: string; path: string[]; plies: number[]; ply: number; color: Color }>();
	const done: { piece: string; path: string[]; plies: number[]; ply: number; color: Color }[] = [];
	const endgame = isEndgame(fen);
	let king: { from: string; to: string; ply: number; color: Color } | null = null;
	let traded = -1; // the last ply of the last trade, so a recapture isn't counted as a second one
	// where each piece stood at the start of the line: of the piece that moves on each ply, and of the one it takes
	const at = new Map<string, string>();
	const movedFrom: string[] = [];
	const takenFrom: (string | undefined)[] = [];
	for (const m of moves) {
		movedFrom.push(at.get(m.from) ?? m.from);
		takenFrom.push(m.captured ? (at.get(m.to) ?? m.to) : undefined);
		at.delete(m.from);
		at.set(m.to, movedFrom.at(-1)!);
	}

	moves.forEach((m, i) => {
		const before = i === 0 ? fen : moves[i - 1].after;
		const after = new Chess(m.after);
		// a captured piece's route ends where it was taken
		const taken = routes.get(m.to);
		if (taken && taken.color !== m.color) {
			done.push(taken);
			routes.delete(m.to);
		}
		if (m.color !== side) return;

		if (m.piece === 'p') {
			const dir = side === 'w' ? 1 : -1;
			const hits = [-1, 1]
				.map((df) => `${String.fromCharCode(m.to.charCodeAt(0) + df)}${rankOf(m.to) + dir}`)
				.filter((s) => /^[a-h][1-8]$/.test(s))
				.map((s) => ({ square: s, piece: after.get(s as Square) }))
				.filter((h) => h.piece && h.piece.color !== side);
			const pawn = hits.find((h) => h.piece!.type === 'p');
			const kicked = hits.find((h) => 'nbrq'.includes(h.piece!.type));
			// a capture that leaves its own file with no pawn of ours opens it for our rooks
			const opened = m.captured && fileOf(m.from) !== fileOf(m.to) && pawnsOn(after, side, fileOf(m.from)) === 0 ? fileOf(m.from) : null;
			if (pawn || opened) {
				const lone = pawnsOn(after, side, fileOf(m.to)) === 1;
				const text = opened ? `opening the ${opened}-file` : lone ? `opening the ${fileOf(m.to)}-file` : `hitting the ${pawn!.square} pawn`;
				// keyed by the enemy pawn it goes for, so b2-b4 hitting c5 and b4xc5 are the same break
				const target = m.captured === 'p' ? m.to : (pawn?.square ?? m.to);
				out.push({ kind: 'pawn_break', key: `pawn_break:${target}`, moves: longMove(m), text, ply: i, squares: [m.from, m.to, ...(pawn ? [pawn.square] : [])] });
			}
			if (kicked) out.push({ kind: 'pawn_kick', key: `pawn_kick:${kicked.square}`, moves: longMove(m), text: `kicking the ${kicked.square} ${PIECE[kicked.piece!.type]}`, ply: i, squares: [m.to, kicked.square] });
		} else if (m.piece === 'k') {
			if (endgame && !m.san.startsWith('O-O') && (fromCentre(m.to) < fromCentre(m.from) || (rankOf(m.to) - rankOf(m.from)) * (side === 'w' ? 1 : -1) > 0))
				king = king ? { ...king, to: m.to } : { from: m.from, to: m.to, ply: i, color: m.color };
		} else {
			const route = routes.get(m.from) ?? { piece: m.piece, path: [m.from], plies: [], ply: i, color: m.color };
			routes.delete(m.from);
			route.path.push(m.to);
			route.plies.push(i);
			routes.set(m.to, route);
			if (m.piece === 'r' && fileOf(m.from) !== fileOf(m.to) && pawnsOn(after, side, fileOf(m.to)) === 0) {
				const open = pawnsOn(after, other(side), fileOf(m.to)) === 0;
				out.push({ kind: 'rook_to_file', key: `rook_to_file:${fileOf(m.to)}`, moves: longMove(m), text: `a rook to the ${open ? 'open' : 'half-open'} ${fileOf(m.to)}-file`, ply: i, squares: [m.to], piece: movedFrom[i] });
			}
			if ((m.piece === 'n' || m.piece === 'b') && outpostSquares(m.after, side).includes(m.to))
				out.push({ kind: 'outpost_reached', key: `outpost_reached:${m.to}`, moves: longMove(m), text: `a ${PIECE[m.piece]} on the ${m.to} outpost`, ply: i, squares: [m.to], piece: movedFrom[i] });
		}

		// a trade: a capture of a piece, taken straight back on the same square
		const next = moves[i + 1];
		const prev = moves[i - 1];
		const pair = m.captured && m.captured !== 'p' && next?.to === m.to && next.captured ? { first: m, back: next, at: before, ply: i } : null;
		const theirs = prev?.captured && prev.captured !== 'p' && m.captured && prev.to === m.to && prev.color !== side ? { first: prev, back: m, at: i > 1 ? moves[i - 2].after : fen, ply: i - 1 } : null;
		const t = pair ?? theirs;
		if (t && t.ply > traded) {
			traded = t.ply + 1;
			// what `side` gave up and what it took, with the squares they stood on before the trade began
			const mine = t.first.color === side;
			const gave = mine ? { piece: t.first.piece, square: t.first.from } : { piece: t.first.captured!, square: t.first.to };
			const took = mine ? { piece: t.first.captured!, square: t.first.to } : { piece: t.first.piece, square: t.first.from };
			const good = badBishopSquares(t.at, side).includes(gave.square) || outpostSquares(t.at, other(side)).includes(took.square) ? true : badBishopSquares(t.at, other(side)).includes(took.square) || outpostSquares(t.at, side).includes(gave.square) ? false : undefined;
			const text = good === true ? (gave.piece === 'b' && badBishopSquares(t.at, side).includes(gave.square) ? `trading off the bad bishop on ${gave.square}` : `trading off the ${PIECE[took.piece]} on the ${took.square} outpost`) : good === false ? `trading the ${PIECE[gave.piece]} for the bad bishop on ${took.square}` : `trading the ${gave.square} ${PIECE[gave.piece]} for the ${took.square} ${PIECE[took.piece]}`;
			out.push({ kind: 'trade', key: `trade:${gave.piece}-${took.piece}`, moves: `${longMove(t.first)} ${longMove(t.back)}`, text, ply: t.ply, good, squares: [gave.square, took.square], piece: mine ? movedFrom[t.ply] : takenFrom[t.ply] });
		}
	});

	for (const r of [...done, ...routes.values()]) {
		if (r.color !== side || r.path.length < 3) continue; // at least two moves of the same piece
		const end = r.path.at(-1)!;
		const outpost = outpostSquares(moves.at(-1)?.after ?? fen, side).includes(end) && (r.piece === 'n' || r.piece === 'b');
		const moves_ = `${side === 'b' ? '…' : ''}${r.piece.toUpperCase()}${r.path.join('-')}`;
		out.push({ kind: 'piece_route', key: `piece_route:${r.piece}:${end}`, moves: moves_, text: `the ${PIECE[r.piece]} heading for ${outpost ? `the ${end} outpost` : end}`, ply: r.ply, squares: r.path, piece: r.path[0] });
	}
	// every square a piece goes to, one move is enough: lines that agree on it share a key square (lowest priority)
	for (const r of [...done, ...routes.values()])
		for (let j = 1; r.color === side && j < r.path.length; j++)
			out.push({ kind: 'piece_to', key: `piece_to:${r.piece}:${r.path[j]}`, moves: `${side === 'b' ? '…' : ''}${r.piece.toUpperCase()}${r.path[j - 1]}-${r.path[j]}`, text: `a ${PIECE[r.piece]} on ${r.path[j]}`, ply: r.plies[j - 1], squares: [r.path[j - 1], r.path[j]], piece: r.path[0] });
	const k = king as { from: string; to: string; ply: number } | null;
	if (k && k.to !== k.from) out.push({ kind: 'king_activation', key: 'king_activation', moves: `${side === 'b' ? '…' : ''}K${k.from}-${k.to}`, text: `the king walking up to ${k.to}`, ply: k.ply, squares: [k.from, k.to] });
	return out.sort((a, b) => a.ply - b.ply);
}

/** The position to ask the engine for the opponent's idea: the same board with them to move. Null when the user is in check. */
export const ideaFen = (fen: string): string | null => (new Chess(fen).isCheck() ? null : passTurn(fen));

/** Which theme names the idea's first move, first match. */
const IDEA_ORDER: ThemeKind[] = ['pawn_break', 'pawn_kick', 'outpost_reached', 'piece_route', 'rook_to_file', 'trade', 'king_activation'];

/**
 * The opponent's idea in words, from the engine's line in the passed position (`ideaFen`): "…f7-f5, opening the f-file",
 * "…Nf6-d7-c5, the knight heading for the c5 outpost", "Qd1-d4+, with check, hitting your b4 bishop". Null without a line.
 */
export function describeIdea(fen: string, pv: string[]): string | null {
	const [first] = play(fen, pv.slice(0, 1));
	if (!first) return null;
	// forcing moves first (thinking step 2): what it takes, the check, and the pieces it hits
	const after = new Chess(first.after);
	const hit = after
		.board()
		.flat()
		.filter((s) => s && s.color !== first.color && s.type !== 'p' && s.type !== 'k' && after.attackers(s.square, first.color).includes(first.to as Square))
		.filter((s) => VALUE[s!.type] > VALUE[first.piece] || after.attackers(s!.square, s!.color).length === 0)
		.map((s) => `your ${s!.square} ${PIECE[s!.type]}`);
	const forcing = [
		first.captured && `taking your ${first.captured === 'p' ? `${first.to} pawn` : PIECE[first.captured]}`,
		after.isCheck() && 'with check',
		hit.length && `hitting ${hit.join(' and ')}`,
	].filter(Boolean);
	if (forcing.length) return `${longMove(first)}, ${forcing.join(', ')}`;
	const themes = lineThemes(fen, pv.slice(0, 10)).filter((t) => t.ply === 0);
	const theme = IDEA_ORDER.map((k) => themes.find((t) => t.kind === k)).find((t) => t);
	if (theme) return `${theme.kind === 'piece_route' ? theme.moves : longMove(first)}, ${theme.text}`;
	return longMove(first);
}

/** Most important first when the lines share more themes than the review shows. */
const PRIORITY: ThemeKind[] = ['pawn_break', 'pawn_kick', 'outpost_reached', 'piece_route', 'rook_to_file', 'prophylaxis', 'trade', 'king_activation', 'piece_to'];
const byPriority = (a: Theme, b: Theme) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind) || a.ply - b.ply;
/** At most this many shared themes make the plan, and this many the opponent's. */
export const MAX_THEMES = 4;
const MAX_THEIRS = 2;

/** One theme per key that CONSENSUS of the lines share, taken from the first line that has it. */
function consensus(per: Theme[][]): Theme[] {
	const count = new Map<string, number>();
	for (const themes of per) for (const key of new Set(themes.map((t) => t.key))) count.set(key, (count.get(key) ?? 0) + 1);
	const out: Theme[] = [];
	for (const t of per.flat()) if (count.get(t.key)! >= CONSENSUS && !out.some((x) => x.key === t.key)) out.push(t);
	return out;
}

/** Plies of each engine line read for the plan (MultiPV lines run 10-12 plies). */
export const PLAN_PLIES = 12;
/** A theme counts when this many of the lines share it. */
export const CONSENSUS = 2;

export type BoardSide = 'queenside' | 'centre' | 'kingside';
const boardSide = (square: string): BoardSide => ('abc'.includes(fileOf(square)) ? 'queenside' : 'de'.includes(fileOf(square)) ? 'centre' : 'kingside');

/** The side to move's first move in `line` as prophylaxis: after it, the opponent's idea (a UCI move from ideaFen) is illegal, takes nothing it used to, or loses the piece. */
export function prophylaxis(fen: string, line: string[], idea: string): Theme | null {
	const passed = ideaFen(fen);
	const [own] = play(fen, line.slice(0, 1));
	const [want] = passed ? play(passed, [idea]) : [];
	if (!own || !want) return null;
	const [now] = play(own.after, [idea]);
	const lost = (m: Move) => {
		const g = new Chess(m.after);
		const att = g.attackers(m.to, other(m.color));
		return att.length > 0 && (g.attackers(m.to, m.color).length === 0 || Math.min(...att.map((sq) => VALUE[g.get(sq)!.type])) < VALUE[m.piece]);
	};
	const stopped = !now || now.captured !== want.captured || (lost(now) && !lost(want));
	if (!stopped) return null;
	return { kind: 'prophylaxis', key: `prophylaxis:${idea}`, moves: longMove(own), text: `stopping ${longMove(want)}`, ply: 0, squares: [own.from, own.to, want.to], ...(own.piece === 'p' ? {} : { piece: own.from }) };
}

/**
 * The way `side`'s locked pawn chain points, from its base to its head ("play where your pawns point"). Only pawns blocked
 * by an enemy pawn count; the longest diagonal chain of 2 or more wins. Null without one, or when two chains disagree.
 */
export function pawnsPoint(fen: string, side: Color): 'queenside' | 'kingside' | null {
	const game = new Chess(fen);
	const dir = side === 'w' ? 1 : -1;
	const at = (f: number, r: number, c: Color) => f >= 0 && f < 8 && r >= 1 && r <= 8 && game.get(`${'abcdefgh'[f]}${r}` as Square)?.type === 'p' && game.get(`${'abcdefgh'[f]}${r}` as Square)?.color === c;
	const locked = (f: number, r: number) => at(f, r, side) && at(f, r + dir, other(side));
	const found: { len: number; way: number }[] = [];
	for (let f = 0; f < 8; f++)
		for (let r = 2; r <= 7; r++) {
			if (!locked(f, r) || locked(f - 1, r + dir) || locked(f + 1, r + dir)) continue; // start from each chain's head
			for (const way of [-1, 1]) {
				let len = 1;
				while (locked(f - way * len, r - dir * len)) len++;
				if (len >= 2) found.push({ len, way });
			}
		}
	const longest = Math.max(0, ...found.map((c) => c.len));
	const ways = new Set(found.filter((c) => c.len === longest).map((c) => c.way));
	return ways.size === 1 ? ([...ways][0] > 0 ? 'kingside' : 'queenside') : null;
}

export interface Plan {
	/** the themes of the chosen groups (main first), at most MAX_THEMES; empty when the lines agree on nothing */
	themes: Theme[];
	/** the same themes by piece or pawn break, the main one first; at most MAX_GROUPS */
	groups: Theme[][];
	/** the side to move's moves in all the lines, by board side (a-c, d-e, f-h) */
	moves: Record<BoardSide, number>;
	/** where the main group plays (its key square's side of the board) */
	side: BoardSide | null;
	/** the opponent's themes 2 of the 3 lines share (their plan inside the same lines), most important first */
	theirs: Theme[];
	/** squares the opponent's pieces head for (their plan and their idea), for "cover e4 before Black's knight gets there" */
	wants: { square: string; piece: string }[];
	/** pieces the opponent's idea kicks with its first move ("…b5-b4" hits c3), for "before …b5-b4 hits it" */
	threats: { square: string; move: string }[];
	/** where the side's locked pawn chain points; null without one */
	pawnsPoint: 'queenside' | 'kingside' | null;
	/** the line with the most shared themes (UCI, at most PLAN_PLIES): the moves the AI may name in the plan */
	line: string[];
	/** the start of `line` up to the setup, stopped before the opponent gains something, and the position there: the target setup */
	setup: string[];
	target: string;
}

/** At most this many groups (one piece's route and trade, one pawn break …) make the plan sentence. */
export const MAX_GROUPS = 2;
/** The square a theme is about: where a route or trade ends, the pawn a break hits, the piece a kick hits. */
export function keySquare(t: Theme): string {
	switch (t.kind) {
		case 'trade':
			return t.squares[1];
		case 'pawn_break':
			return t.key.split(':')[1]; // the enemy pawn it goes for
		case 'pawn_kick':
			return t.squares[1];
		case 'prophylaxis':
			return t.squares[2];
		default:
			return t.squares.at(-1)!;
	}
}

/** The plan in MultiPV lines from `fen` (side to move's): themes 2 of 3 lines share, and where on the board the moves go. `idea` is the opponent's idea line, for prophylaxis. */
export function extractPlan(fen: string, lines: string[][], idea: string[] = [], avoid: string[] = [], better: string[] = []): Plan | null {
	if (lines.length < CONSENSUS) return null;
	const side = new Chess(fen).turn();
	const cut = lines.map((l) => play(fen, l.slice(0, PLAN_PLIES)));
	const per = cut.map((ms) => {
		const uci = ms.map((m) => m.lan);
		const stop = idea[0] ? prophylaxis(fen, uci, idea[0]) : null;
		return [...lineThemes(fen, uci, side), ...(stop ? [stop] : [])];
	});
	const count = new Map<string, number>();
	for (const themes of per) for (const key of new Set(themes.map((t) => t.key))) count.set(key, (count.get(key) ?? 0) + 1);
	const shared = (t: Theme) => count.get(t.key)! >= CONSENSUS;
	// a slow slide's plan never recommends a move the user played in the stretch (`avoid`: long moves like "Ne5-c6")
	const plain = (m: string) => m.replace(/[…+#]/g, '').replace('x', '-');
	const single = (t: Theme) => (t.kind === 'piece_route' ? t.squares.slice(1).map((sq, i) => `${t.moves.replace('…', '')[0]}${t.squares[i]}-${sq}`) : t.moves.split(' ').slice(0, 1)).map(plain);
	const used = new Set(avoid.map(plain));
	// nor follows a line that plays one: such a line is the target line only when every line does
	const replays = cut.map((ms) => ms.some((m) => m.color === side && used.has(plain(longMove(m)))));
	const score = per.map((themes, i) => new Set(themes.filter(shared).map((t) => t.key)).size - (replays[i] && !replays.every(Boolean) ? 100 : 0));
	const best = score.indexOf(Math.max(...score));
	const all: Theme[] = [];
	for (const t of [...per[best], ...per.flat()]) if (shared(t) && !all.some((x) => x.key === t.key)) all.push(t);
	// a key square adds nothing when a bigger theme (route, file, outpost …) already uses that square
	const covered = (t: Theme) => t.kind === 'piece_to' && all.some((x) => x.kind !== 'piece_to' && x.squares.includes(t.squares[1]));
	const kept = all.filter((t) => !covered(t));
	// the opponent's side of the same lines: their breaks, routes and files, not single moves or trades (ours already count those)
	const theirs = consensus(cut.map((ms) => lineThemes(fen, ms.map((m) => m.lan), other(side)).filter((t) => t.kind !== 'piece_to' && t.kind !== 'trade')))
		.sort(byPriority)
		.filter((t, i, all) => all.findIndex((x) => x.moves === t.moves) === i)
		.slice(0, MAX_THEIRS);
	const passed = ideaFen(fen);
	const ideaRoutes = passed ? lineThemes(passed, idea.slice(0, 10)).filter((t) => t.kind === 'piece_route') : [];
	const wants = [...theirs, ...ideaRoutes]
		.filter((t) => t.kind === 'piece_route' || t.kind === 'outpost_reached')
		.map((t) => ({ square: t.squares.at(-1)!, piece: t.kind === 'piece_route' ? t.key.split(':')[1] : new Chess(fen).get(t.squares[0] as Square)?.type ?? 'n' }))
		.filter((w, i, all) => all.findIndex((x) => x.square === w.square) === i);

	// one group per piece (its route, the trade it ends in, its squares) or per pawn move; the main one is what most lines share
	// scored with the key squares a bigger theme covers too (the bishop's f4 counts for its route), shown without them
	const byGroup = new Map<string, Theme[]>();
	for (const t of all) byGroup.set(t.piece ?? t.key, [...(byGroup.get(t.piece ?? t.key) ?? []), t]);
	// a piece that only steps to a square backing a pawn break (a rook to its file, a bishop hitting its pawn) is part of that break's plan
	for (const brk of all.filter((t) => t.kind === 'pawn_break' && byGroup.has(t.key))) {
		const target = keySquare(brk);
		for (const [k, g] of [...byGroup.entries()]) {
			if (k !== g[0].piece || !g.every((t) => t.kind === 'piece_to' || t.kind === 'rook_to_file')) continue;
			const rook = new Chess(fen).get(k as Square)?.type === 'r' && g.some((t) => t.squares.at(-1)![0] === brk.squares[0][0]);
			if (rook || g.some((t) => covers(fen, t, target))) {
				byGroup.set(brk.key, [...byGroup.get(brk.key)!, ...g]);
				byGroup.delete(k);
			}
		}
	}
	const strong = (g: Theme[]) => (g.some((t) => t.kind !== 'piece_to') ? 1 : 0);
	const top = (g: Theme[]) => Math.max(...g.map((t) => count.get(t.key)!));
	const sum = (g: Theme[]) => g.reduce((n, t) => n + count.get(t.key)!, 0);
	const rank = (g: Theme[]) => Math.min(...g.map((t) => PRIORITY.indexOf(t.kind)));
	const stops = (g: Theme[]) => (g.some((t) => t.kind !== 'trade' && wants.some((w) => covers(fen, t, w.square))) ? 1 : 0);
	const groups = [...byGroup.values()].sort((a, b) => top(b) - top(a) || strong(b) - strong(a) || sum(b) - sum(a) || rank(a) - rank(b));
	groups.splice(0, groups.length, ...groups.filter((g) => !g.some((t) => single(t).some((m) => used.has(m)))));
	const main = groups.shift();
	// the second group: the one that also stops what the opponent wants, if any
	groups.sort((a, b) => top(b) - top(a) || stops(b) - stops(a) || strong(b) - strong(a) || sum(b) - sum(a) || rank(a) - rank(b));
	const chosen = (main ? [main, ...groups.slice(0, MAX_GROUPS - 1)] : []).map((g) => g.filter((t) => kept.includes(t)).sort(byPriority)).filter((g) => g.length);
	const themes = chosen.flat().slice(0, MAX_THEMES);

	const moves: Record<BoardSide, number> = { queenside: 0, centre: 0, kingside: 0 };
	for (const ms of cut) for (const m of ms) if (m.color === side) moves[boardSide(m.to)]++;
	// the target setup shows the plan's own moves: every theme in that line, and each group with a move inside the setup; else none
	// it follows "Better": the engine line that starts with the better move (`better`, the main line, when no plan line does)
	const at = better[0] ? cut.findIndex((ms) => ms[0]?.lan === better[0]) : best;
	const target = at >= 0 ? cut[at] : play(fen, better.slice(0, PLAN_PLIES));
	const own = (at >= 0 ? per[at] : lineThemes(fen, target.map((m) => m.lan), side)).filter((t) => themes.some((x) => x.key === t.key));
	const cutAt = setupLine(target, own, wants, side);
	const setup = own.some((t) => t.ply < cutAt.length) ? cutAt : [];
	const threats = passed ? lineThemes(passed, idea.slice(0, 1)).filter((t) => t.kind === 'pawn_kick').map((t) => ({ square: t.squares[1], move: t.moves })) : [];
	return {
		themes,
		threats,
		groups: chosen.map((g) => g.filter((t) => themes.includes(t))),
		moves,
		side: main ? boardSide(keySquare(main[0])) : null,
		theirs,
		wants,
		pawnsPoint: pawnsPoint(fen, side),
		line: cut[best].map((m) => m.lan),
		setup: setup.map((m) => m.lan),
		target: setup.at(-1)?.after ?? fen,
	};
}

/** Whether the piece of a theme ends on a square that attacks `square` (or stands on it). */
export function covers(fen: string, t: Theme, square: string): boolean {
	const end = t.squares.at(-1)!;
	if (end === square) return true;
	const g = new Chess(fen);
	const piece = g.get((t.piece ?? t.squares[0]) as Square);
	if (!piece || t.kind === 'pawn_break' || t.kind === 'pawn_kick') return false;
	// the piece alone on its end square: does it attack `square`?
	const lone = new Chess();
	lone.clear();
	lone.put(piece, end as Square);
	for (const sq of g.board().flat()) if (sq && sq.square !== t.piece && sq.square !== end && sq.type !== 'k') lone.put({ type: sq.type, color: sq.color }, sq.square);
	return lone.attackers(square as Square, piece.color).includes(end as Square);
}

/**
 * The target setup: the line up to the last move of the plan's themes, stopped before the opponent gains something
 * (takes material that isn't a recapture, or reaches a square they want), and always ending on the side's own move.
 */
function setupLine(line: Move[], themes: Theme[], wants: { square: string }[], side: Color): Move[] {
	const last = Math.max(-1, ...themes.map((t) => t.ply + (t.kind === 'trade' ? 1 : 0)));
	const recapture = (i: number) => !!line[i].captured && !!line[i - 1]?.captured && line[i - 1].to === line[i].to;
	let end = Math.min(line.length - 1, last);
	for (let i = 0; i <= end; i++) {
		const m = line[i];
		if (m.color === side) continue;
		if ((m.captured && !recapture(i)) || wants.some((w) => w.square === m.to)) {
			end = i - 1;
			break;
		}
	}
	// it ends on the side's own move, or on the recapture that finishes one of its trades
	while (end >= 0 && line[end].color !== side && !recapture(end)) end--;
	return line.slice(0, end + 1);
}

/** Whether the plan uses an imbalance: it touches the imbalance's squares, or works on it (a rook to its file, a trade of the bad bishop …). */
export function planUses(i: Imbalance, plan: Plan): boolean {
	const squares = new Set(plan.themes.flatMap((t) => t.squares));
	if (i.squares.some((sq) => squares.has(sq))) return true;
	const has = (kind: ThemeKind) => plan.themes.some((t) => t.kind === kind);
	const file = /\b([a-h])-(?:file|pawn)/.exec(i.text)?.[1];
	switch (i.type) {
		case 'open_file':
			return plan.themes.some((t) => (t.kind === 'rook_to_file' || t.kind === 'pawn_break') && t.text.includes(`${file}-file`));
		case 'bad_bishop':
		case 'bishop_pair':
			return plan.themes.some((t) => t.kind === 'trade' && t.key.includes('b'));
		case 'material':
		case 'exchange':
			return has('trade');
		case 'space':
			return has('pawn_break') || has('pawn_kick');
		case 'passed_pawn':
			return has('king_activation');
		default:
			return false;
	}
}
