// What an engine line is trying to do, read from its moves by fixed rules: piece routes, pawn breaks, rooks to files,
// outposts, trades and king walks. Used for the opponent's idea (thinking step 1) and, across MultiPV lines, the plan.
import { Chess, type Move, type Square } from 'chess.js';
import type { Color } from './game';
import { badBishopSquares, outpostSquares, passTurn } from './imbalances';
import { MATE_CP, type Eval } from './swings';

export type ThemeKind = 'piece_route' | 'pawn_break' | 'pawn_kick' | 'rook_to_file' | 'outpost_reached' | 'trade' | 'king_activation';

export interface Theme {
	kind: ThemeKind;
	/** the same idea in two lines has the same key, e.g. "pawn_break:f5", "piece_route:n:c5" */
	key: string;
	/** the moves, Silman style: "f7-f5", "Nf6-d7-c5" (Black's prefixed with "…") */
	moves: string;
	/** what it does: "opening the f-file", "heading for the c5 outpost" */
	text: string;
	/** index in the line of its first move */
	ply: number;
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
				out.push({ kind: 'pawn_break', key: `pawn_break:${m.to}`, moves: longMove(m), text, ply: i });
			}
			if (kicked) out.push({ kind: 'pawn_kick', key: `pawn_kick:${kicked.square}`, moves: longMove(m), text: `kicking the ${kicked.square} ${PIECE[kicked.piece!.type]}`, ply: i });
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
				out.push({ kind: 'rook_to_file', key: `rook_to_file:${fileOf(m.to)}`, moves: longMove(m), text: `a rook to the ${open ? 'open' : 'half-open'} ${fileOf(m.to)}-file`, ply: i });
			}
			if ((m.piece === 'n' || m.piece === 'b') && outpostSquares(m.after, side).includes(m.to))
				out.push({ kind: 'outpost_reached', key: `outpost_reached:${m.to}`, moves: longMove(m), text: `a ${PIECE[m.piece]} on the ${m.to} outpost`, ply: i });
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
			out.push({ kind: 'trade', key: `trade:${gave.piece}-${took.piece}`, moves: `${longMove(t.first)} ${longMove(t.back)}`, text, ply: t.ply, good });
		}
	});

	for (const r of [...done, ...routes.values()]) {
		if (r.color !== side || r.path.length < 3) continue; // at least two moves of the same piece
		const end = r.path.at(-1)!;
		const outpost = outpostSquares(moves.at(-1)?.after ?? fen, side).includes(end) && (r.piece === 'n' || r.piece === 'b');
		const moves_ = `${side === 'b' ? '…' : ''}${r.piece.toUpperCase()}${r.path.join('-')}`;
		out.push({ kind: 'piece_route', key: `piece_route:${r.piece}:${end}`, moves: moves_, text: `the ${PIECE[r.piece]} heading for ${outpost ? `the ${end} outpost` : end}`, ply: r.ply });
	}
	const k = king as { from: string; to: string; ply: number } | null;
	if (k && k.to !== k.from) out.push({ kind: 'king_activation', key: 'king_activation', moves: `${side === 'b' ? '…' : ''}K${k.from}-${k.to}`, text: `the king walking up to ${k.to}`, ply: k.ply });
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
export function describeIdea(fen: string, threat: Eval): string | null {
	const [first] = play(fen, threat.pv.slice(0, 1));
	if (!first) return null;
	const mate = threat.cp >= MATE_CP ? ', and it leads to mate' : '';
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
	if (forcing.length) return `${longMove(first)}, ${forcing.join(', ')}${mate}`;
	const themes = lineThemes(fen, threat.pv.slice(0, 10)).filter((t) => t.ply === 0);
	const theme = IDEA_ORDER.map((k) => themes.find((t) => t.kind === k)).find((t) => t);
	if (theme) return `${theme.kind === 'piece_route' ? theme.moves : longMove(first)}, ${theme.text}${mate}`;
	return `${longMove(first)}${mate}`;
}
