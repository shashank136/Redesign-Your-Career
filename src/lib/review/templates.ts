// The rule-based review: Silman's four steps plus a rule, written from fixed templates filled with facts.
// It always renders; the AI only rewrites it. Every sentence comes from a fact, never free text.
import { Chess, type Square } from 'chess.js';
import { playLine, type PositionFacts } from './facts';
import type { Color } from './game';
import { badBishopSquares, openedFile, type Imbalance, type ImbalanceType, type MoveEffect, type TacticEffect, type Who } from './imbalances';
import { covers, ideaFen, keySquare, lineThemes, longMove, planUses, prophylaxis, type Plan, type Theme } from './plans';
import { step } from './steps';
import { MATE_CP } from './swings';

/** The review of one turning point. The AI's JSON uses the same keys. */
export interface Review {
	headline: string;
	imbalances: string;
	plan: string;
	miss: string;
	better: string;
	rule: string;
}
export const REVIEW_KEYS = ['headline', 'imbalances', 'plan', 'miss', 'better', 'rule'] as const;

const NAME = { w: 'White', b: 'Black' } as const;
const PIECE: Record<string, string> = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', k: 'king', p: 'pawn' };
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

/** "+1.9", "−0.4", "0.0", or a mate. Centipawns from the user's point of view. */
export function formatEval(cp: number): string {
	if (cp >= MATE_CP) return 'a forced mate for you';
	if (cp <= -MATE_CP) return 'a forced mate against you';
	const pawns = (Math.sign(cp) * Math.round(Math.abs(cp) / 10)) / 10;
	return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns < 0 ? `−${Math.abs(pawns).toFixed(1)}` : '0.0';
}

/** "for you: +0.1 → −4.7": the evaluation before and after the move, always from the reader's side. */
export const evalChange = (f: { evalBefore: number; evalAfter: number }) => `for you: ${formatEval(f.evalBefore)} → ${formatEval(f.evalAfter)}`;

/** Numbers a SAN line played from `fen`: "18.Bd3 a6 19.Rc2", or "18...Nd7 19.Rc2". */
export function formatLine(fen: string, line: string[]): string {
	const game = new Chess(fen);
	let n = game.moveNumber();
	let white = game.turn() === 'w';
	return line
		.map((san, i) => {
			const text = white ? `${n}.${san}` : i === 0 ? `${n}...${san}` : san;
			if (!white) n++;
			white = !white;
			return text;
		})
		.join(' ');
}

/** Who a fact is about, in the words the review uses. */
function words(owner: Who, user: Color) {
	const you = owner === 'user';
	const them = NAME[other(user)];
	return { Subj: you ? 'You' : them, Poss: you ? 'Your' : `${them}'s`, have: you ? 'have' : 'has', are: you ? 'are' : 'is', enemy: you ? them : NAME[user] };
}

/** "You · e5 outpost", "Black · bad light bishop" */
export const chipLabel = (i: Imbalance, user: Color) => `${i.owner === 'user' ? 'You' : NAME[other(user)]} · ${i.text}`;

const fileOf = (text: string) => /\b([a-h])-(?:pawn|file)/.exec(text)?.[1] ?? '';

/** One sentence per imbalance type. */
const IMBALANCE_SENTENCE: Record<ImbalanceType, (i: Imbalance, w: ReturnType<typeof words>, fen: string) => string> = {
	material: (i, w) => `${w.Subj} ${w.are} ${i.text}.`,
	exchange: (_, w) => `${w.Subj} ${w.are} up the exchange: a rook against a minor piece.`,
	bad_bishop: (i, w) => {
		const colour = i.text.includes('light') ? 'light' : 'dark';
		return `${w.Poss} ${colour}-squared bishop is bad: its own pawns on ${i.squares.slice(1, 5).join(', ')} hem it in.`;
	},
	outpost: (i, w) => `${w.Subj} ${w.have} an outpost on ${i.squares[0]}: no ${w.enemy} pawn can ever drive a piece away from it.`,
	bishop_pair: (_, w) => `${w.Subj} ${w.have} the bishop pair.`,
	king_safety: (_, w) => `${w.Poss} king is short of pawn cover.`,
	passed_pawn: (i, w) => `${w.Subj} ${w.have} a passed ${fileOf(i.text)}-pawn on ${i.squares[0]}.`,
	development: (i, w) => `${w.Subj} still ${w.have} ${i.text.replace(' undeveloped', '')} on the back rank.`,
	uncastled_king: (_, w) => `${w.Poss} king hasn't castled yet.`,
	open_file: (i, w, fen) => {
		const piece = PIECE[new Chess(fen).get(i.squares[0] as Square)?.type ?? 'r'];
		return `${w.Poss} ${piece} stands on the ${i.text}.`;
	},
	space: (i, w) => `${w.Subj} ${w.have} ${i.text.replace(/\((\d+) squares to (\d+)\)/, '($1 squares in the enemy half against $2)')}.`,
	isolated_pawn: (i, w) => `${w.Poss} ${fileOf(i.text)}-pawn on ${i.squares[0]} is isolated.`,
	backward_pawn: (i, w) => `${w.Poss} ${fileOf(i.text)}-pawn on ${i.squares[0]} is backward.`,
	doubled_pawn: (i, w) => `${w.Subj} ${w.have} doubled ${fileOf(i.text)}-pawns.`,
	pawn_islands: (i, w) => `${w.Subj} ${w.have} ${i.text.replace('against', 'to')}.`,
};

/** Which imbalance a plan is built on first. */
const PLAN_ORDER: ImbalanceType[] = ['outpost', 'bad_bishop', 'passed_pawn', 'open_file', 'bishop_pair', 'king_safety', 'isolated_pawn', 'backward_pawn', 'doubled_pawn', 'space', 'development', 'uncastled_king', 'exchange', 'material'];

/** A plan from an imbalance that helps the user; null for one that doesn't. */
function planFor(i: Imbalance, user: Color, fen: string): string | null {
	const them = NAME[other(user)];
	const mine = i.owner === 'user';
	switch (i.type) {
		case 'outpost': {
			if (!mine) return null;
			const hasKnight = new Chess(fen).board().some((r) => r.some((s) => s?.type === 'n' && s.color === user));
			return hasKnight ? `Plant a knight on ${i.squares[0]}.` : `Put a piece on ${i.squares[0]}, where no pawn can chase it.`;
		}
		case 'bad_bishop':
			return mine ? null : `Keep ${them}'s bad bishop on the board: trade other pieces, never that one.`;
		case 'bishop_pair':
			return mine ? 'Open lines for your two bishops.' : null;
		case 'passed_pawn':
			return mine ? `Push the passed ${fileOf(i.text)}-pawn with your pieces behind it.` : null;
		case 'open_file':
			return mine ? `Double your rooks on the ${fileOf(i.text)}-file.` : null;
		case 'space':
			return mine ? `Use your extra space: keep your pieces active and avoid trades that free ${them}.` : null;
		case 'king_safety':
			return mine ? null : `Bring pieces over to ${them}'s king.`;
		case 'development':
		case 'uncastled_king':
			return mine ? null : `Open the centre before ${them} finishes developing.`;
		case 'isolated_pawn':
		case 'backward_pawn':
		case 'doubled_pawn':
			return mine ? null : `Pile up on the weak pawn${i.squares.length > 1 ? 's' : ''} on ${i.squares.join(' and ')}.`;
		case 'material':
		case 'exchange':
			return mine ? 'Trade pieces and head for an ending where the extra material counts.' : null;
		default:
			return null;
	}
}

const pieceName = (san: string) => PIECE[(/^[QRBNK]/.exec(san)?.[0] ?? 'P').toLowerCase()];

const MISS: Record<MoveEffect, (move: string, them: string, played: string) => string> = {
	traded_good_piece_for_bad_bishop: (m, t, p) => `${m} traded your good ${pieceName(p)} for ${t}'s bad bishop.`,
	gave_up_outpost: (m) => `${m} gave up your outpost.`,
	created_hole: (m) => `${m} left a hole in your camp that no pawn can guard.`,
	weakened_king_shield: (m) => `${m} pushed a pawn away from your king.`,
	opened_file_toward_king: (m, t) => `${m} opened a file toward your king for ${t}'s rook.`,
	opened_file_for_opponent: (m, t) => `${m} opened a file for ${t}'s rook.`,
	ignored_development: (m) => `${m} spent a move while pieces were still undeveloped.`,
	allowed_fork: (m, t) => `${m} let ${t} fork two of your pieces.`,
	allowed_discovered: (m, t) => `${m} let ${t} uncover an attack on one of your pieces.`,
	ignored_threat: (m) => `${m} left a threatened piece where it was.`,
	removed_defender: (m) => `${m} took a defender away from one of your pieces.`,
	left_piece_undefended: (m) => `${m} left one of your pieces undefended.`,
	missed_tactic: (m) => `${m} missed a tactic.`,
};

const HEADLINE: Record<MoveEffect, (them: string, square?: string) => string> = {
	traded_good_piece_for_bad_bishop: (t) => `You traded off ${t}'s bad bishop`,
	gave_up_outpost: () => 'You gave up your outpost',
	created_hole: () => 'A pawn move left a hole',
	weakened_king_shield: () => "You loosened your king's pawn cover",
	opened_file_toward_king: (t) => `You opened a file toward your king for ${t}`,
	opened_file_for_opponent: (t) => `You opened a file for ${t}`,
	ignored_development: () => 'You fell behind in development',
	allowed_fork: (t) => `You allowed ${t} a fork`,
	allowed_discovered: (_, sq) => (sq ? `You allowed a discovered attack on ${sq}` : 'You allowed a discovered check'),
	ignored_threat: () => 'You ignored a threat',
	removed_defender: () => 'You took away a defender',
	left_piece_undefended: () => 'You left a piece undefended',
	missed_tactic: () => 'A tactic slipped past you',
};

const listed = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/**
 * The opponent's refutation in words, from the engine's reply line: "After 16...Qf6, White can play 17.Nxd5,
 * taking your d5 pawn and hitting your queen and your bishop." Null when there is no reply line.
 */
export function refutation(f: PositionFacts, user: Color): string | null {
	if (!f.reply.length) return null;
	const game = new Chess(f.fen);
	game.move(f.played);
	const reply = game.move(f.reply[0]);
	const parts: string[] = [];
	if (reply.captured) parts.push(`taking your ${reply.captured === 'p' ? `${reply.to} pawn` : PIECE[reply.captured]}`);
	const value: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
	const hit = game
		.board()
		.flat()
		.filter((s) => s && s.color === user && s.type !== 'p' && s.type !== 'k' && game.attackers(s.square, other(user)).includes(reply.to))
		.filter((s) => value[s!.type] > value[reply.piece] || game.attackers(s!.square, user).length === 0)
		.map((s) => s!);
	const names = hit.map((s) => `your ${PIECE[s.type]}${hit.filter((t) => t.type === s.type).length > 1 ? ` on ${s.square}` : ''}`);
	if (names.length) parts.push(`hitting ${listed(names)}`);
	if (game.isCheckmate()) parts.push('with mate');
	else if (game.isCheck()) parts.push('with check');
	const what = parts.length ? `, ${parts.join(' and ').replace(' and with', ' with')}` : '';
	return `After ${f.movePrefix}${f.played}, ${NAME[other(user)]} can play ${replyNumber(f)}${reply.san}${what}.`;
}

/** "17." or "17..." before the opponent's reply. */
const replyNumber = (f: PositionFacts) => (f.movePrefix.endsWith('...') ? `${f.moveNumber + 1}.` : `${f.moveNumber}...`);

/** The piece a discovered attack opens onto, or undefined when it is the king (a discovered check). */
const discoveredOn = (f: PositionFacts) => {
	const sq = f.tactics.find((t) => t.effect === 'allowed_discovered')?.squares[0];
	if (!sq) return undefined;
	const g = new Chess(f.fen);
	g.move(f.played); // the user's move may have been the king's
	return g.get(sq as Square)?.type !== 'k' ? sq : undefined;
};

const TACTIC_ORDER: TacticEffect[] = ['allowed_fork', 'allowed_discovered', 'ignored_threat', 'removed_defender', 'left_piece_undefended'];

/**
 * How the game ended, only from the PGN's own headers and only for a user who lost while 2 pawns or more up at the end:
 * "You were winning (+5.9 at the end) and lost on time." Null without Result and Termination, or for any other ending.
 */
export function endingLine(headers: Record<string, string>, user: Color, finalCp: number | null): string | null {
	const term = headers.Termination ?? '';
	const lost = headers.Result === (user === 'w' ? '0-1' : '1-0');
	const won = headers.Result === (user === 'w' ? '1-0' : '0-1');
	if ((!lost && !won) || !term || finalCp === null || (lost ? finalCp < 200 : finalCp > -200)) return null;
	const time = /on time|time forfeit/i.test(term);
	if (won) {
		// the other direction: the opponent was winning when their clock ran out, or they resigned or left
		const how = time ? 'won on time' : /resign/i.test(term) ? 'your opponent resigned' : /abandon/i.test(term) ? 'won by abandonment' : null;
		return how ? `You were losing (${formatEval(finalCp)} at the end) and ${how}.` : null;
	}
	const how = time ? 'lost on time' : /resign/i.test(term) ? 'resigned' : /abandon/i.test(term) ? 'lost by abandonment' : null;
	return how ? `You were winning (${finalCp >= MATE_CP ? 'a forced mate' : formatEval(finalCp)} at the end) and ${how}.` : null;
}

const TIMES = ['', 'Once', 'Twice', 'Three times', 'Four times', 'Five times'];

/**
 * One line when the engine's best move is the same move (same from- and to-squares) at 2 or more of the user's
 * turning-point moves (slide steps too), or hits the same enemy piece: "Twice the engine wanted g4, kicking the h5 bishop."
 */
export function repeatedIdea(spots: { fen: string; best: string }[]): string | null {
	const read = spots.flatMap((s) => {
		const game = new Chess(s.fen);
		const me = game.turn();
		let m;
		try {
			m = game.move({ from: s.best.slice(0, 2), to: s.best.slice(2, 4), promotion: s.best[4] });
		} catch {
			return [];
		}
		// enemy pieces (not pawns or the king) the moved piece attacks once it lands, most valuable first
		const hits = game
			.board()
			.flat()
			.filter((p) => p && p.color !== me && p.type !== 'p' && p.type !== 'k' && game.attackers(p.square, me).includes(m.to))
			.sort((a, b) => 'nbrq'.indexOf(b!.type) - 'nbrq'.indexOf(a!.type))
			.map((p) => `${p!.square} ${PIECE[p!.type]}`);
		return [{ n: game.moveNumber() - (me === 'b' ? 1 : 0), key: m.from + m.to, san: m.san.replace(/[+#]/, ''), number: `${game.moveNumber() - (me === 'b' ? 1 : 0)}${me === 'w' ? '.' : '...'}${m.san}`, pawn: m.piece === 'p', took: m.captured ? `${m.to} ${PIECE[m.captured]}` : null, hits }];
	});
	const same = read.map((r) => read.filter((x) => x.key === r.key)).find((g) => g.length >= 2);
	if (same) {
		const r = same[0];
		// with nothing to name, the moves where it came up: "(moves 16 and 17)"
		const why = r.took ? `, taking the ${r.took}` : r.hits[0] ? `, ${r.pawn ? 'kicking' : 'hitting'} the ${r.hits[0]}` : ` (moves ${listed(same.map((x) => String(x.n)))})`;
		return `${TIMES[Math.min(same.length, 5)]} the engine wanted ${r.san}${why}.`;
	}
	const target = [...new Set(read.flatMap((r) => r.hits))].find((h) => read.filter((r) => r.hits.includes(h)).length >= 2);
	if (!target) return null;
	const by = read.filter((r) => r.hits.includes(target));
	return `${TIMES[Math.min(by.length, 5)]} the engine wanted to hit the ${target} (${listed(by.map((r) => r.number))}).`;
}

/**
 * One summary line when the same piece (same square and kind, after the user's move) is loose or forked in 2 or more
 * turning points: "Pattern: your d5 pawn and b4 bishop were left loose in 3 of 3 turning points." Null otherwise.
 */
export function patternLine(positions: PositionFacts[]): string | null {
	const value: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
	const seen = new Map<string, { label: string; value: number; ids: Set<number> }>();
	for (const f of positions) {
		const game = new Chess(f.fen);
		game.move(f.played);
		for (const square of new Set(f.tactics.flatMap((t) => t.squares))) {
			const piece = game.get(square as Square);
			if (!piece || piece.type === 'k') continue;
			const key = `${square}${piece.type}`;
			const item = seen.get(key) ?? { label: `${square} ${PIECE[piece.type]}`, value: value[piece.type], ids: new Set<number>() };
			item.ids.add(f.id);
			seen.set(key, item);
		}
	}
	const repeated = [...seen.values()].filter((i) => i.ids.size >= 2).sort((a, b) => b.ids.size - a.ids.size || a.value - b.value);
	if (!repeated.length) return null;
	const touched = positions.filter((f) => repeated.some((i) => i.ids.has(f.id))).length;
	return `Pattern: your ${listed(repeated.map((i) => i.label))} ${repeated.length > 1 ? 'were' : 'was'} left loose in ${touched} of ${positions.length} turning points.`;
}

/** The 2-3 imbalances the review leads with (and shows as chips): with a plan from the engine's lines, only those it uses. */
export const keyImbalances = (f: PositionFacts, plan?: Plan | null) => (plan?.themes.length ? f.imbalances.filter((i) => planUses(i, plan)) : f.imbalances).slice(0, 3);

const SIDE_WORDS = { queenside: 'the queenside', centre: 'the centre', kingside: 'the kingside' } as const;
const boardSide = (square: string) => ('abc'.includes(square[0]) ? 'queenside' : 'de'.includes(square[0]) ? 'centre' : 'kingside');
const isLightSquare = (square: string) => (square.charCodeAt(0) - 97 + Number(square[1])) % 2 === 0;

/** "your bad dark bishop", "your knight", "your queen": the piece on `square` of `fen`, named so it can't be mixed up. */
export function pieceWords(fen: string, square: string, bad = false): string {
	const p = new Chess(fen).get(square as Square);
	if (!p) return 'your piece';
	if (p.type !== 'b') return `your ${PIECE[p.type]}`;
	const colour = isLightSquare(square) ? 'light' : 'dark';
	return `your ${bad && badBishopSquares(fen, p.color).includes(square) ? 'bad ' : ''}${colour} bishop`;
}

/** The moves of a UCI line from `fen`, with SAN; stops at the first illegal one. */
function movesOf(fen: string, uci: string[]) {
	const game = new Chess(fen);
	const out: ReturnType<Chess['move']>[] = [];
	for (const u of uci) {
		try {
			out.push(game.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }));
		} catch {
			break;
		}
	}
	return out;
}

/** One group of the plan as a clause, and the square it aims at: "trade off your bad dark bishop with Bf4" (d6). */
function groupClause(g: Theme[], plan: Plan, fen: string, user: Color): { text: string; aim: string } {
	const them = NAME[other(user)];
	const line = movesOf(fen, plan.line);
	// the theme's own move in the consensus line, or its long form when it comes from another line
	const san = (t: Theme, to = t.squares.at(-1), piece?: string) => line.find((m, i) => m.color === user && m.to === to && (!piece || m.piece === piece) && (i >= t.ply || t.kind !== 'pawn_break'))?.san ?? bare(t.moves.split(' ')[0]);
	const trade = g.find((t) => t.kind === 'trade');
	const piece = g[0].piece;
	if (trade && piece) {
		const [gave, took] = trade.squares;
		// the key holds both pieces: "trade:b-b" is your bishop for theirs
		const [mineType, theirType] = trade.key.split(':')[1].split('-');
		// that piece's own move to where it trades, or the capture itself
		const offer = gave !== piece ? san(trade, gave, mineType) : (line[trade.ply]?.san ?? bare(trade.moves.split(' ')[0]));
		const bad = badBishopSquares(fen, user).includes(piece);
		if (bad) return { text: `trade off ${pieceWords(fen, piece, true)} with ${offer}`, aim: took };
		// named from the exchange's own moves: who takes what on which square, and who takes back
		// "trade rooks on f1 (…Rf8xf1+ takes your f1 rook, Rc1xf1 takes back)"; a quiet move that offers it comes first
		const [take, back] = trade.moves.split(' ');
		const on = /x([a-h][1-8])/.exec(take)![1];
		const theirsFirst = take.startsWith('…');
		const lost = theirsFirst ? `your ${on} ${PIECE[mineType]}` : `${them}'s ${on} ${PIECE[theirType]}`;
		const what = mineType === theirType ? `${PIECE[mineType]}s on ${on}` : `your ${PIECE[mineType]} for ${them}'s ${PIECE[theirType]} on ${on}`;
		const offered = /x/.test(offer) || offer === bare(take) ? '' : `${offer}, then `;
		return { text: `trade ${what} (${offered}${take} takes ${lost}, ${back} takes back)`, aim: on };
	}
	const t = g[0];
	const end = t.squares.at(-1)!;
	if (piece) {
		const want = plan.wants.find((w) => g.some((x) => covers(fen, x, w.square)));
		if (want) return { text: `cover ${want.square} with ${san(t)} before ${them}'s ${PIECE[want.piece]} gets there`, aim: want.square };
		const who = pieceWords(fen, piece);
		const path = t.kind === 'piece_route' ? t.squares : [piece, end];
		// the piece's whole trip in the group, to the last square it reaches: "via b1 to d2"
		const trip = [piece, ...new Set([...g].sort((a, b) => a.ply - b.ply).flatMap((x) => (x.kind === 'piece_route' ? x.squares.slice(1) : [x.squares.at(-1)!])))].filter((sq, i, all) => i === 0 || sq !== all[i - 1]);
		const threat = plan.threats.find((x) => x.square === piece);
		const before = threat ? ` before ${threat.move} hits it` : '';
		if ((t.kind === 'piece_route' || t.kind === 'piece_to') && trip.length >= 3) return { text: `reroute ${who} via ${listed(trip.slice(1, -1))} to ${trip.at(-1)}${before}`, aim: trip.at(-1)! };
		switch (t.kind) {
			case 'outpost_reached':
				return { text: `put ${who} on the ${end} outpost (${path.join('→')})`, aim: end };
			case 'rook_to_file':
				return { text: `put ${who} on the ${t.text.replace(/^a rook to the /, '')} (${path.join('→')})`, aim: end };
			case 'prophylaxis':
				return { text: `${t.text.replace('stopping', 'stop')} first with ${san(t, t.squares[1])}`, aim: keySquare(t) };
			default:
				return { text: `bring ${who} to ${end} (${path.join('→')})${before}`, aim: end };
		}
	}
	switch (t.kind) {
		case 'pawn_break': {
			// pieces that back the break: "open the b-file with bxc5, backed by Be3 and Rb1"
			const backers = [...new Set(g.filter((x) => x.piece).map((x) => san(x)))];
			return { text: `${t.text.replace(/^opening/, 'open').replace(/^hitting/, 'hit')} with ${san(t, t.squares[1])}${backers.length ? `, backed by ${listed(backers)}` : ''}`, aim: keySquare(t) };
		}
		case 'pawn_kick':
			return { text: `${t.text.replace(/^kicking/, 'kick')} with ${san(t, t.squares[0])}`, aim: keySquare(t) };
		case 'king_activation':
			return { text: `walk your king to ${end}`, aim: end };
		case 'prophylaxis':
			return { text: `${t.text.replace('stopping', 'stop')} first with ${san(t, t.squares[1])}`, aim: keySquare(t) };
		default:
			return { text: setup(t), aim: end };
	}
}

/**
 * The plan as one sentence, main idea first, and where to play to match: "Plan: trade off your bad dark bishop with Bf4,
 * and cover e4 with Bf3 before Black's knight gets there. Where to play: the centre (d6 and e4)." With no shared theme, thinking step 5.
 */
export function planText(plan: Plan, fen: string, user: Color): string {
	if (!plan.groups.length) return 'No single plan: improve your worst piece.';
	const parts = plan.groups.map((g) => groupClause(g, plan, fen, user));
	const sides = [...new Set(parts.map((p) => boardSide(p.aim)))];
	const pawns = plan.pawnsPoint && sides.length === 1 ? (plan.pawnsPoint === sides[0] ? '; your pawns point there too' : '') : '';
	return `Plan: ${parts.map((p) => p.text).join(', and ')}. Where to play: ${listed(sides.map((x) => SIDE_WORDS[x]))} (${listed(parts.map((p) => p.aim))}${pawns}).`;
}

const bare = (moves: string) => moves.replace(/…/g, '');

/** One theme as part of the ideal setup: "a knight on c5", "the c4-c5 break", "first stop …f7-f5". */
function setup(t: Theme): string {
	const end = t.squares.at(-1)!;
	switch (t.kind) {
		case 'piece_route':
			return `a ${PIECE[t.key.split(':')[1]]} on ${end}`;
		case 'outpost_reached':
			return t.text;
		case 'rook_to_file':
			return t.text.replace(' to the ', ' on the ');
		case 'pawn_break':
			return `the ${bare(t.moves)} break, ${t.text}`;
		case 'pawn_kick':
			return `${bare(t.moves)}, ${t.text}`;
		case 'trade':
			return t.text;
		case 'king_activation':
			return `the king on ${end}`;
		case 'prophylaxis':
			return `first ${t.text.replace('stopping', 'stop')}`;
		case 'piece_to':
			return t.text;
	}
}

/** What the engine's move does, as "it …": the theme it starts. */
function themeReason(t: Theme): string {
	switch (t.kind) {
		case 'piece_route':
			return `starts the ${PIECE[t.key.split(':')[1]]}'s trip to ${t.squares.at(-1)}`;
		case 'outpost_reached':
			return `puts ${t.text}`;
		case 'rook_to_file':
			return `puts ${t.text.replace(' to the ', ' on the ')}`;
		case 'pawn_break':
			return `starts the break, ${t.text}`;
		case 'pawn_kick':
			return t.text.replace('kicking', 'kicks');
		case 'trade':
			return `begins ${t.text}`;
		case 'king_activation':
			return 'brings the king up the board';
		case 'prophylaxis':
			return t.text.replace('stopping', 'stops');
		case 'piece_to':
			return `puts ${t.text}`;
	}
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const uciOf = (fen: string, san: string) => {
	const m = new Chess(fen).move(san);
	return m.lan;
};

/** Is the piece on `square` loose for its owner: attacked, and undefended or attacked by something cheaper? */
function isLoose(game: Chess, square: string): boolean {
	const p = game.get(square as Square);
	if (!p) return false;
	const att = game.attackers(square as Square, other(p.color));
	return att.length > 0 && (game.attackers(square as Square, p.color).length === 0 || Math.min(...att.map((a) => VALUE[game.get(a)!.type])) < VALUE[p.type]);
}

/**
 * The "Their idea" row: the opponent's free move, then what they play for in the engine's lines when it adds something:
 * "…O-O. In the engine's lines they play for …b6-b5, hitting the c4 pawn."
 */
export function ideaLine(f: PositionFacts): string | null {
	const theirs = (f.plan?.theirs ?? []).filter((t) => !f.ideaText?.startsWith(t.moves));
	const plan = theirs.length ? `In the engine's lines they play for ${listed(theirs.map((t) => `${t.moves}, ${t.text}`))}.` : '';
	if (!f.ideaText) return plan || null;
	return plan ? `${f.ideaText}. ${plan}` : f.ideaText;
}

/** The material `side` wins along a SAN line from `fen`, in pawns. */
function materialGain(fen: string, line: string[], side: Color): number {
	const count = (g: Chess) => g.board().flat().reduce((n, s) => n + (s ? (s.color === side ? 1 : -1) * VALUE[s.type] : 0), 0);
	const game = new Chess(fen);
	const start = count(game);
	for (const san of line) {
		try {
			game.move(san);
		} catch {
			break;
		}
	}
	return count(game) - start;
}

/** "21...Rxf2" or "…Rxf2": move `i` of a SAN line from `fen`, numbered when White plays it. */
function numbered(fen: string, line: string[], i: number): string {
	const game = new Chess(fen);
	const n = game.moveNumber() + Math.floor((i + (game.turn() === 'b' ? 1 : 0)) / 2);
	const white = (i % 2 === 0) === (game.turn() === 'w');
	return white ? `${n}.${line[i]}` : i === 0 ? `${n}...${line[i]}` : `…${line[i]}`;
}

/**
 * The file the move opened, named with what it points at and the moves that open and use it:
 * "20.e4 opened the f-file toward your f2 pawn (20...fxe4 and …Rxf2)." Null when it opened none.
 */
export function openedLine(f: PositionFacts, user: Color): string | null {
	const played = playLine(f.fen, [f.played]);
	const after = new Chess(f.fen);
	after.move(f.played);
	const reply = playLine(after.fen(), f.reply);
	const o = played && openedFile(f.fen, played.uci[0], reply?.uci[0]);
	if (!o) return null;
	const game = new Chess(after.fen());
	const steps = f.reply.map((san) => game.move(san));
	const uses = o.target ? steps.findIndex((m, i) => i % 2 === 0 && m.to === o.target && m.captured && 'rq'.includes(m.piece)) : -1;
	const moves = [o.by ? numbered(after.fen(), f.reply, 0) : null, uses > 0 ? numbered(after.fen(), f.reply, uses) : null].filter(Boolean);
	const p = o.target ? new Chess(o.by ? steps[0].after : after.fen()).get(o.target as Square) : null;
	const toward = o.king ? 'toward your king' : p ? `toward your ${o.target} ${PIECE[p.type]}` : `for ${NAME[other(user)]}'s rook`;
	return `${f.movePrefix}${f.played} opened the ${o.file}-file ${toward}${moves.length ? ` (${moves.join(' and ')})` : ''}.`;
}

/**
 * Why the engine's move is better, from what it does on the board, at most two reasons: it removes an attacker, saves a loose
 * piece, hits a piece, covers a square the opponent wants, trades off a bad bishop, defends a weak pawn, stops the opponent's idea,
 * or (comparing the engine's lines after both moves) stops what the opponent gets after the move played. Null when no rule fits.
 */
export function bestReason(f: PositionFacts, user: Color): string | null {
	const reasons = bestReasons(f, user);
	return reasons.length ? listed(reasons.slice(0, 2)) : null;
}

/** Every reason the better move has, in order (bestReason keeps the first two). */
function bestReasons(f: PositionFacts, user: Color): string[] {
	const before = new Chess(f.fen);
	const best = new Chess(f.fen).move(f.best);
	const after = new Chess(best.after);
	const them = other(user);
	const reasons: string[] = [];
	let freed: string | null = null; // the piece the capture frees, so it isn't "saved" a second time
	// a capture that takes away an attacker of one of your pieces or pawns
	if (best.captured) {
		const targets = before
			.board()
			.flat()
			.filter((s) => s && s.color === user && s.square !== best.from && before.attackers(s.square, them).includes(best.to as Square))
			.map((s) => s!)
			.sort((a, b) => VALUE[b.type] - VALUE[a.type] || (b.type === 'p' ? 0 : 1));
		const t = targets.find((s) => s.type !== 'k') ?? null;
		if (t) {
			freed = t.square;
			const only = after.attackers(t.square, them).length === 0;
			reasons.push(`removes ${only ? 'the only piece' : 'a piece'} attacking ${t.type === 'p' ? t.square : `your ${PIECE[t.type]} on ${t.square}`}`);
		}
	}
	// a quiet move whose engine line wins material within 4 plies (ending on your move, so a half-done exchange doesn't count;
	// a capture explains itself, and may only be taking back)
	const won = best.captured ? 0 : materialGain(f.fen, f.line.slice(0, 4), user);
	if (won >= 1) reasons.push(won === 1 ? 'wins a pawn' : 'wins material');
	// it saves a piece that was hanging
	const saved = before
		.board()
		.flat()
		.filter((s) => s && s.color === user && s.type !== 'p' && s.type !== 'k' && isLoose(before, s.square))
		.map((s) => s!)
		.find((s) => s.square !== freed && (s.square === best.from ? !isLoose(after, best.to) : !isLoose(after, s.square)));
	if (saved) reasons.push(saved.square === best.from ? `moves your loose ${PIECE[saved.type]} to safety` : `defends your loose ${PIECE[saved.type]} on ${saved.square}`);
	// it hits a piece: one the moved piece now attacks that is loose or worth more
	const hit = after
		.board()
		.flat()
		.find((s) => s && s.color === them && s.type !== 'p' && s.type !== 'k' && after.attackers(s.square, user).includes(best.to as Square) && !before.attackers(s.square, user).includes(best.from as Square) && (isLoose(after, s.square) || VALUE[s.type] > VALUE[best.piece]));
	if (hit) reasons.push(`hits the ${hit.square} ${PIECE[hit.type]}`);
	// it covers a square the opponent's pieces are heading for (their idea, their plan in the engine's lines)
	const want = (f.plan?.wants ?? []).find((w) => after.attackers(w.square as Square, user).includes(best.to as Square) && after.attackers(w.square as Square, user).length >= before.attackers(w.square as Square, user).length);
	if (want) reasons.push(`covers ${want.square} before ${NAME[them]}'s ${PIECE[want.piece]} gets there`);
	// it trades off, or offers to trade, your bad bishop
	const bad = badBishopSquares(f.fen, user).includes(best.from);
	if (bad && best.captured && 'nb'.includes(best.captured)) reasons.push(`trades off ${pieceWords(f.fen, best.from, true)}`);
	else if (bad) {
		const swap = after
			.board()
			.flat()
			.find((s) => s && s.color === them && 'nb'.includes(s.type) && after.attackers(s.square, user).includes(best.to as Square) && after.attackers(best.to as Square, them).includes(s.square));
		if (swap) reasons.push(`offers to trade ${pieceWords(f.fen, best.from, true)} for the ${swap.square} ${PIECE[swap.type]}`);
	}
	// it defends a pawn that was attacked more often than defended
	const short = (g: Chess, sq: string) => g.attackers(sq as Square, them).length > g.attackers(sq as Square, user).length;
	const pawn = before
		.board()
		.flat()
		.find((s) => s && s.color === user && s.type === 'p' && s.square !== best.from && short(before, s.square) && !short(after, s.square));
	if (pawn) reasons.push(`defends your ${pawn.square} pawn`);
	// thinking step 1: it stops the opponent's idea
	if (f.ideaUci && prophylaxis(f.fen, [best.lan], f.ideaUci)) reasons.push(`stops ${NAME[them]}'s idea, ${f.ideaText?.split(',')[0]}`);
	// what the opponent plays for after your move but no longer after the engine's (their themes in both engine lines)
	if (!reasons.length && f.reply.length && f.line.length > 1) {
		const played = new Chess(f.fen).move(f.played);
		const mine = playLine(played.after, f.reply);
		const theirs = playLine(best.after, f.line.slice(1));
		// plans only: a pawn capture that takes a piece is a recapture, not a plan
		const kinds = new Set(['piece_route', 'pawn_break', 'outpost_reached', 'rook_to_file', 'pawn_kick']);
		const plan = (t: Theme, fen: string, uci: string[]) => kinds.has(t.kind) && !(t.kind === 'pawn_break' && /x/.test(t.moves) && 'nbrq'.includes(movesOf(fen, uci)[t.ply]?.captured ?? 'p'));
		// and only an idea they already had before your move: its first move legal then, a kick or break hitting the same thing
		const passed = ideaFen(f.fen);
		const real = (t: Theme, uci: string[]) => {
			const first = uci[t.ply];
			if (!passed || !first || !movesOf(passed, [first]).length) return false;
			if (t.kind !== 'pawn_kick' && t.kind !== 'pawn_break') return true;
			return lineThemes(passed, [first], them).some((x) => x.key === t.key);
		};
		// and it must really stop: after the engine's move the idea is illegal, takes less or loses the piece, or its target stepped away
		const stopped = (t: Theme, uci: string[]) => (t.kind === 'pawn_kick' && t.squares[1] === best.from) || !!prophylaxis(f.fen, [best.lan], uci[t.ply]);
		const gone = mine && theirs && lineThemes(played.after, mine.uci, them).find((t) => plan(t, played.after, mine.uci) && real(t, mine.uci) && stopped(t, mine.uci) && !lineThemes(best.after, theirs.uci, them).some((x) => x.key === t.key));
		// the engine's move takes the kicked piece away beforehand: it steps away, the kick isn't stopped
		if (gone && gone.kind === 'pawn_kick' && gone.squares[1] === best.from) reasons.push(`steps away before ${gone.moves} can kick it`);
		else if (gone) reasons.push(`stops ${gone.moves}${gone.kind === 'piece_route' ? '' : ` (${gone.text})`}`);
	}
	// it starts the plan the engine's lines share, or a theme of its own (a real step: an outpost, a file, a break, not just a square)
	if (!reasons.length) {
		const plan = f.plan?.line[0] === best.lan ? f.plan.themes.find((t) => t.kind !== 'piece_to' && t.squares.includes(best.from) && t.squares.includes(best.to)) : undefined;
		const own = plan ?? lineThemes(f.fen, [best.lan], user).find((t) => t.kind !== 'piece_to');
		if (own) reasons.push(themeReason(own));
	}
	return reasons;
}

/**
 * Why the move played was worse than the plan, first match: it ignored the opponent's idea (the best move or the plan stops it,
 * the move played doesn't), blocked one of the plan's pawn breaks, traded off a piece the plan uses, or left a hole. Null otherwise.
 */
export function whyWorse(f: PositionFacts, user: Color): string | null {
	const plan = f.plan;
	if (!plan) return null;
	const move = `${f.movePrefix}${f.played}`;
	const them = NAME[other(user)];
	const played = new Chess(f.fen).move(f.played);
	const opened = openedLine(f, user);
	if (opened) return opened;
	if (f.ideaUci && f.ideaText && !prophylaxis(f.fen, [played.lan], f.ideaUci) && (plan.themes.some((t) => t.kind === 'prophylaxis') || prophylaxis(f.fen, [uciOf(f.fen, f.best)], f.ideaUci)))
		return `${move} ignored ${them}'s idea, ${f.ideaText.split(',')[0]}.`;
	const dir = user === 'w' ? 1 : -1;
	const blocked = plan.themes.find((t) => {
		if (t.kind !== 'pawn_break' && t.kind !== 'pawn_kick') return false;
		const [from, to] = t.squares;
		const path: string[] = [];
		for (let r = Number(from[1]) + dir; r !== Number(to[1]) + dir; r += dir) path.push(`${to[0]}${r}`);
		return from[0] !== to[0] ? played.to === to : path.includes(played.to);
	});
	if (blocked) return `${move} blocked your own ${bare(blocked.moves)} break.`;
	if (played.captured && f.reply.length) {
		const back = new Chess(played.after).move(f.reply[0]);
		const used = plan.themes.find((t) => t.squares[0] === played.from);
		if (back.to === played.to && used) return `${move} traded off your ${PIECE[played.piece]}, the piece the plan needs for ${setup(used)}.`;
	}
	if (f.effects.includes('traded_good_piece_for_bad_bishop')) return MISS.traded_good_piece_for_bad_bishop(move, them, f.played);
	if (f.effects.includes('created_hole')) return MISS.created_hole(move, them, f.played);
	if (plan.themes.length && !f.planLines?.some((l) => l[0] === f.played)) return `${move} isn't part of the plan: none of the engine's three lines starts with it.`;
	return null;
}

/** "18.Ne5 was better: it …", never just a move: without a reason it says the edge is small. */
function betterText(f: PositionFacts, user: Color, planned: boolean): string {
	if (f.recapture) {
		// same capture, other piece: say which piece, and what the played one allowed (the engine's line after it)
		const from = new Chess(f.fen).move(f.best);
		// the played line is a reason only when the opponent takes something or checks in it
		const after = new Chess(f.fen).move(f.played).after;
		const sharp = playLine(after, f.reply.slice(0, 3))?.san.some((m, i) => i % 2 === 0 && /[x+#]/.test(m));
		const why = sharp ? ` ${f.movePrefix}${f.played} allowed ${formatLine(after, f.reply.slice(0, 3))}.` : '';
		// only what the played recapture didn't also do: both knights on e5 hit d7, so that is no reason
		const also = new Set(bestReasons({ ...f, best: f.played, line: [f.played, ...f.reply] }, user));
		const own = bestReasons(f, user).filter((r) => !also.has(r));
		const reason = why || (own.length ? ` It ${listed(own.slice(0, 2))}.` : '');
		return reason ? `${f.movePrefix}${f.best} was the right recapture: take with the ${from.from} ${PIECE[from.piece]}.${reason}` : `${f.movePrefix}${f.best} was better.`;
	}
	const line = f.line.length > 1 && f.line.length <= 3 ? ` The engine's line: ${formatLine(f.fen, f.line)}.` : '';
	const reason = bestReason(f, user);
	if (reason) return `${f.movePrefix}${f.best} was better: it ${reason}.${line}`;
	return `${f.movePrefix}${f.best} was better. Small edge only: the engine prefers it, but there's no single reason.${planned ? ' Follow the plan above.' : ''}${line}`;
}

/** The rule-based review of one turning point. `user` is the colour the reader played. */
export function ruleReview(f: PositionFacts, user: Color): Review {
	const plan = f.plan;
	const them = NAME[other(user)];
	const move = `${f.movePrefix}${f.played}`;
	const key = keyImbalances(f, plan);
	const imbalances = key.length
		? key.map((i) => IMBALANCE_SENTENCE[i.type](i, words(i.owner, user), f.fen)).join(' ')
		: plan?.themes.length
			? "The engine's plan doesn't rest on one imbalance."
			: 'The position is balanced: no imbalance stands out.';
	const evals = `Your evaluation went from ${formatEval(f.evalBefore)} to ${formatEval(f.evalAfter)}.`;
	const better = betterText(f, user, !!plan?.groups.length);
	const refuted = f.tag === 'tactical' && !f.missed ? refutation(f, user) : null;
	if (refuted) {
		// a tactical swing: lead with the opponent's refutation, not with an imbalance plan
		const tactic = TACTIC_ORDER.map((e) => f.tactics.find((t) => t.effect === e)).find((t) => t);
		const effect: MoveEffect = tactic?.effect ?? 'missed_tactic';
		const loose = [...new Set(f.tactics.flatMap((t) => t.squares))];
		return {
			headline: HEADLINE[effect](them, discoveredOn(f)),
			imbalances,
			plan: loose.length
				? `Before any plan, check what ${them} can hit after your move: ${listed(loose)}.`
				: `Before any plan, look at every check and capture ${them} has.`,
			miss: `${refuted} ${evals}`,
			better,
			rule: step(f.step).rule,
		};
	}
	const effect = f.effects[0];
	const byPlan = [...f.imbalances].sort((a, b) => PLAN_ORDER.indexOf(a.type) - PLAN_ORDER.indexOf(b.type));
	const planned = plan ? planText(plan, f.fen, user) : (byPlan.map((i) => planFor(i, user, f.fen)).find((p) => p) ?? 'Nothing clearly favours you yet: improve your worst-placed piece.');
	if (f.slide) {
		// a slow slide: several small losses in a row; the card (board, idea, plan, better) is about its costliest move
		const first = new Chess(f.slide.from).moveNumber();
		const numbers = f.slide.moves.filter((_, i) => i % 2 === 0).map((san, i) => `${first + i}${user === 'w' ? '.' : '...'}${san}`);
		const last = first + Math.floor((f.slide.moves.length - 1) / 2);
		return {
			headline: `Moves ${first}–${last}: a slow slide`,
			imbalances,
			plan: planned,
			miss: `No single move was a big mistake, but ${listed(numbers)} together took your evaluation from ${formatEval(f.slide.evalStart)} to ${formatEval(f.slide.evalEnd)}. Costliest step: ${move} (${formatEval(f.evalAfter - f.evalBefore)}).`,
			better,
			rule: step(f.step).rule,
		};
	}
	const cause = whyWorse(f, user) ?? (effect ? MISS[effect](move, them, f.played) : `${move} didn't make use of the imbalances.`);
	const file = effect?.startsWith('opened_file') ? openedFile(f.fen, new Chess(f.fen).move(f.played).lan, f.reply[0] ? new Chess(new Chess(f.fen).move(f.played).after).move(f.reply[0]).lan : undefined)?.file : null;
	return {
		headline: file ? `You opened the ${file}-file for ${them}` : f.recapture ? `You took back with the wrong ${PIECE[new Chess(f.fen).move(f.played).piece]}` : f.missed ? `You missed ${f.movePrefix}${f.best}, ${f.missed}` : effect ? HEADLINE[effect](them, discoveredOn(f)) : "The move didn't fit the position",
		imbalances,
		plan: planned,
		miss: `${cause} ${evals}`,
		better,
		rule: step(f.step).rule,
	};
}
