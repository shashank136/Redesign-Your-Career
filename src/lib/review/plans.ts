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
	const routes = new Map<string, { piece: string; path: string[]; ply: number; color: Color }>();
	const done: { piece: string; path: string[]; ply: number; color: Color }[] = [];
	const endgame = isEndgame(fen);
	let king: { from: string; to: string; ply: number; color: Color } | null = null;
	let traded = -1; // the last ply of the last trade, so a recapture isn't counted as a second one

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
			const route = routes.get(m.from) ?? { piece: m.piece, path: [m.from], ply: i, color: m.color };
			routes.delete(m.from);
			route.path.push(m.to);
			routes.set(m.to, route);
			if (m.piece === 'r' && fileOf(m.from) !== fileOf(m.to) && pawnsOn(after, side, fileOf(m.to)) === 0) {
				const open = pawnsOn(after, other(side), fileOf(m.to)) === 0;
				out.push({ kind: 'rook_to_file', key: `rook_to_file:${fileOf(m.to)}`, moves: longMove(m), text: `a rook to the ${open ? 'open' : 'half-open'} ${fileOf(m.to)}-file`, ply: i, squares: [m.to] });
			}
			if ((m.piece === 'n' || m.piece === 'b') && outpostSquares(m.after, side).includes(m.to))
				out.push({ kind: 'outpost_reached', key: `outpost_reached:${m.to}`, moves: longMove(m), text: `a ${PIECE[m.piece]} on the ${m.to} outpost`, ply: i, squares: [m.to] });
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
			out.push({ kind: 'trade', key: `trade:${gave.piece}-${took.piece}`, moves: `${longMove(t.first)} ${longMove(t.back)}`, text, ply: t.ply, good, squares: [gave.square, took.square] });
		}
	});

	for (const r of [...done, ...routes.values()]) {
		if (r.color !== side || r.path.length < 3) continue; // at least two moves of the same piece
		const end = r.path.at(-1)!;
		const outpost = outpostSquares(moves.at(-1)?.after ?? fen, side).includes(end) && (r.piece === 'n' || r.piece === 'b');
		const moves_ = `${side === 'b' ? '…' : ''}${r.piece.toUpperCase()}${r.path.join('-')}`;
		out.push({ kind: 'piece_route', key: `piece_route:${r.piece}:${end}`, moves: moves_, text: `the ${PIECE[r.piece]} heading for ${outpost ? `the ${end} outpost` : end}`, ply: r.ply, squares: r.path });
	}
	// every square a piece goes to, one move is enough: lines that agree on it share a key square (lowest priority)
	for (const r of [...done, ...routes.values()])
		for (let j = 1; r.color === side && j < r.path.length; j++)
			out.push({ kind: 'piece_to', key: `piece_to:${r.piece}:${r.path[j]}`, moves: `${side === 'b' ? '…' : ''}${r.piece.toUpperCase()}${r.path[j - 1]}-${r.path[j]}`, text: `a ${PIECE[r.piece]} on ${r.path[j]}`, ply: r.ply, squares: [r.path[j - 1], r.path[j]] });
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
	return { kind: 'prophylaxis', key: `prophylaxis:${idea}`, moves: longMove(own), text: `stopping ${longMove(want)}`, ply: 0, squares: [own.from, own.to, want.to] };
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
	/** themes in at least CONSENSUS of the lines, in the order of `line`; empty when the lines agree on nothing */
	themes: Theme[];
	/** the side to move's moves in all the lines, by board side (a-c, d-e, f-h) */
	moves: Record<BoardSide, number>;
	/** where most of those moves go; null on a tie */
	side: BoardSide | null;
	/** the opponent's themes 2 of the 3 lines share (their plan inside the same lines), most important first */
	theirs: Theme[];
	/** where the side's locked pawn chain points; null without one */
	pawnsPoint: 'queenside' | 'kingside' | null;
	/** the line with the most shared themes (UCI, at most PLAN_PLIES) and the position at its end: the target position */
	line: string[];
	target: string;
}

/** The plan in MultiPV lines from `fen` (side to move's): themes 2 of 3 lines share, and where on the board the moves go. `idea` is the opponent's idea line, for prophylaxis. */
export function extractPlan(fen: string, lines: string[][], idea: string[] = []): Plan | null {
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
	const score = per.map((themes) => new Set(themes.filter(shared).map((t) => t.key)).size);
	const best = score.indexOf(Math.max(...score));
	const themes: Theme[] = [];
	for (const t of [...per[best], ...per.flat()]) if (shared(t) && !themes.some((x) => x.key === t.key)) themes.push(t);
	// a key square adds nothing when a bigger theme (route, file, outpost …) already uses that square
	const covered = (t: Theme) => t.kind === 'piece_to' && themes.some((x) => x.kind !== 'piece_to' && x.squares.includes(t.squares[1]));
	themes.splice(0, themes.length, ...themes.filter((t) => !covered(t)).sort(byPriority).slice(0, MAX_THEMES));
	// the opponent's side of the same lines: their breaks, routes and files, not single moves or trades (ours already count those)
	const theirs = consensus(cut.map((ms) => lineThemes(fen, ms.map((m) => m.lan), other(side)).filter((t) => t.kind !== 'piece_to' && t.kind !== 'trade')))
		.sort(byPriority)
		.filter((t, i, all) => all.findIndex((x) => x.moves === t.moves) === i)
		.slice(0, MAX_THEIRS);
	const moves: Record<BoardSide, number> = { queenside: 0, centre: 0, kingside: 0 };
	for (const ms of cut) for (const m of ms) if (m.color === side) moves[boardSide(m.to)]++;
	const top = Math.max(...Object.values(moves));
	const leaders = (Object.keys(moves) as BoardSide[]).filter((k) => moves[k] === top);
	return {
		themes,
		moves,
		side: leaders.length === 1 ? leaders[0] : null,
		theirs,
		pawnsPoint: pawnsPoint(fen, side),
		line: cut[best].map((m) => m.lan),
		target: cut[best].at(-1)?.after ?? fen,
	};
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
