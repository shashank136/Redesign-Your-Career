// The rule-based review: Silman's four steps plus a rule, written from fixed templates filled with facts.
// It always renders; the AI only rewrites it. Every sentence comes from a fact, never free text.
import { Chess, type Square } from 'chess.js';
import type { PositionFacts } from './facts';
import type { Color } from './game';
import type { Imbalance, ImbalanceType, MoveEffect, TacticEffect, Who } from './imbalances';
import { lineThemes, longMove, planUses, prophylaxis, type Plan, type Theme } from './plans';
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
	opened_file_for_opponent: (m, t) => `${m} opened a file for ${t}'s rook.`,
	ignored_development: (m) => `${m} spent a move while pieces were still undeveloped.`,
	allowed_fork: (m, t) => `${m} let ${t} fork two of your pieces.`,
	ignored_threat: (m) => `${m} left a threatened piece where it was.`,
	removed_defender: (m) => `${m} took a defender away from one of your pieces.`,
	left_piece_undefended: (m) => `${m} left one of your pieces undefended.`,
	missed_tactic: (m) => `${m} missed a tactic.`,
};

const HEADLINE: Record<MoveEffect, (them: string) => string> = {
	traded_good_piece_for_bad_bishop: (t) => `You traded off ${t}'s bad bishop`,
	gave_up_outpost: () => 'You gave up your outpost',
	created_hole: () => 'A pawn move left a hole',
	weakened_king_shield: () => "You loosened your king's pawn cover",
	opened_file_for_opponent: (t) => `You opened a file for ${t}`,
	ignored_development: () => 'You fell behind in development',
	allowed_fork: (t) => `You allowed ${t} a fork`,
	ignored_threat: () => 'You ignored a threat',
	removed_defender: () => 'You took away a defender',
	left_piece_undefended: () => 'You left a piece undefended',
	missed_tactic: () => 'A tactic slipped past you',
};

export const RULE: Record<MoveEffect | 'positional', string> = {
	traded_good_piece_for_bad_bishop: "Never trade off your opponent's bad bishop. Let them keep it.",
	gave_up_outpost: 'A square no pawn can attack is worth keeping. Don\'t give it away for nothing.',
	created_hole: 'Every pawn move leaves squares behind. Check which ones before you push.',
	weakened_king_shield: "Leave the pawns in front of your king alone unless you're attacking.",
	opened_file_for_opponent: 'Before a pawn capture, look at which file it opens and whose rook gets it.',
	ignored_development: 'In the opening, develop and castle before you go hunting.',
	allowed_fork: 'Before you move, check every square where one enemy piece could hit two of yours.',
	ignored_threat: 'When a piece is attacked, deal with it first: move it, defend it or trade it.',
	removed_defender: 'Before you move a piece, check what it was guarding.',
	left_piece_undefended: 'Loose pieces drop off. Count attackers and defenders before you move.',
	missed_tactic: 'When there are checks and captures on the board, look at them first.',
	positional: "Every move should fit the imbalances. If it doesn't use one, look again.",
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

const TACTIC_ORDER: TacticEffect[] = ['allowed_fork', 'ignored_threat', 'removed_defender', 'left_piece_undefended'];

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

/**
 * Where to play and what the engine's lines agree on: "Where to play: the queenside (6 of your 9 moves in the engine's
 * lines; your pawns point there too). The lines agree on c4-c5 (opening the c-file)." With no shared theme, thinking step 5.
 */
export function planText(plan: Plan): string {
	if (!plan.themes.length) return 'No single plan: improve your worst piece.';
	const total = plan.moves.queenside + plan.moves.centre + plan.moves.kingside;
	const where = plan.side ? `${SIDE_WORDS[plan.side]} (${plan.moves[plan.side]} of your ${total} moves in the engine's lines` : `all over the board (your moves in the engine's lines are spread out`;
	const pawns = plan.pawnsPoint ? (plan.pawnsPoint === plan.side ? '; your pawns point there too' : `; your pawns point to ${SIDE_WORDS[plan.pawnsPoint]}`) : '';
	return `Where to play: ${where}${pawns}). Ideal setup: ${listed(plan.themes.map(setup))}.`;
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

/**
 * Why the engine's move is better, read from the position before and after it: "removes the only piece attacking d5",
 * "stops White's idea, f2-f4", "starts the break, opening the c-file", "defends your loose bishop on b4". Null when no rule fits.
 */
export function bestReason(f: PositionFacts, user: Color): string | null {
	const before = new Chess(f.fen);
	const best = new Chess(f.fen).move(f.best);
	const after = new Chess(best.after);
	const them = other(user);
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
			const only = after.attackers(t.square, them).length === 0;
			return `removes ${only ? 'the only piece' : 'a piece'} attacking ${t.type === 'p' ? t.square : `your ${PIECE[t.type]} on ${t.square}`}`;
		}
	}
	// thinking step 1: it stops the opponent's idea
	if (f.ideaUci && prophylaxis(f.fen, [best.lan], f.ideaUci)) return `stops ${NAME[them]}'s idea, ${f.ideaText?.split(',')[0]}`;
	// it starts the plan the engine's lines share
	const plan = f.plan?.themes.find((t) => t.squares.includes(best.from) && t.squares.includes(best.to)) ?? f.plan?.themes.find((t) => t.squares.includes(best.to));
	if (plan && f.plan!.line[0] === best.lan) return themeReason(plan);
	// it saves a piece that was hanging
	const saved = before
		.board()
		.flat()
		.filter((s) => s && s.color === user && s.type !== 'p' && s.type !== 'k' && isLoose(before, s.square))
		.map((s) => s!)
		.find((s) => (s.square === best.from ? !isLoose(after, best.to) : !isLoose(after, s.square)));
	if (saved) return saved.square === best.from ? `moves your loose ${PIECE[saved.type]} to safety` : `defends your loose ${PIECE[saved.type]} on ${saved.square}`;
	const own = lineThemes(f.fen, [best.lan], user)[0];
	return own ? themeReason(own) : null;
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
	const line = f.line.length > 1 && f.line.length <= 3 ? ` The engine's line: ${formatLine(f.fen, f.line)}.` : '';
	const reason = bestReason(f, user);
	const better = `${f.movePrefix}${f.best} was better${reason ? `: it ${reason}` : ''}.${line}`;
	const refuted = f.tag === 'tactical' ? refutation(f, user) : null;
	if (refuted) {
		// a tactical swing: lead with the opponent's refutation, not with an imbalance plan
		const tactic = TACTIC_ORDER.map((e) => f.tactics.find((t) => t.effect === e)).find((t) => t);
		const effect: MoveEffect = tactic?.effect ?? 'missed_tactic';
		const loose = [...new Set(f.tactics.flatMap((t) => t.squares))];
		return {
			headline: HEADLINE[effect](them),
			imbalances,
			plan: loose.length
				? `Before any plan, check what ${them} can hit after your move: ${listed(loose)}.`
				: `Before any plan, look at every check and capture ${them} has.`,
			miss: `${refuted} ${evals}`,
			better,
			rule: RULE[effect],
		};
	}
	const effect = f.effects[0];
	const byPlan = [...f.imbalances].sort((a, b) => PLAN_ORDER.indexOf(a.type) - PLAN_ORDER.indexOf(b.type));
	const planned = plan ? planText(plan) : (byPlan.map((i) => planFor(i, user, f.fen)).find((p) => p) ?? 'Nothing clearly favours you yet: improve your worst-placed piece.');
	const cause = whyWorse(f, user) ?? (effect ? MISS[effect](move, them, f.played) : `${move} didn't make use of the imbalances.`);
	return {
		headline: effect ? HEADLINE[effect](them) : "The move didn't fit the position",
		imbalances,
		plan: planned,
		miss: `${cause} ${evals}`,
		better,
		rule: RULE[effect ?? 'positional'],
	};
}
