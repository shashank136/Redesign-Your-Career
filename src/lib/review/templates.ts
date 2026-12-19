// The rule-based review: Silman's four steps plus a rule, written from fixed templates filled with facts.
// It always renders; the AI only rewrites it. Every sentence comes from a fact, never free text.
import { Chess, type Square } from 'chess.js';
import type { PositionFacts } from './facts';
import type { Color } from './game';
import type { Imbalance, ImbalanceType, MoveEffect, Who } from './imbalances';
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

/** The 2-3 imbalances the review leads with (and shows as chips). */
export const keyImbalances = (f: PositionFacts) => f.imbalances.slice(0, 3);

/** The rule-based review of one turning point. `user` is the colour the reader played. */
export function ruleReview(f: PositionFacts, user: Color): Review {
	const them = NAME[other(user)];
	const move = `${f.movePrefix}${f.played}`;
	const effect = f.effects[0];
	const key = keyImbalances(f);
	const imbalances = key.length
		? key.map((i) => IMBALANCE_SENTENCE[i.type](i, words(i.owner, user), f.fen)).join(' ')
		: 'The position is balanced: no imbalance stands out.';
	const byPlan = [...f.imbalances].sort((a, b) => PLAN_ORDER.indexOf(a.type) - PLAN_ORDER.indexOf(b.type));
	const plan = byPlan.map((i) => planFor(i, user, f.fen)).find((p) => p) ?? 'Nothing clearly favours you yet: improve your worst-placed piece.';
	const cause = effect ? MISS[effect](move, them, f.played) : `${move} didn't make use of the imbalances.`;
	const miss = `${cause} The evaluation went from ${formatEval(f.evalBefore)} to ${formatEval(f.evalAfter)}.`;
	const line = f.line.length > 1 && f.line.length <= 3 ? ` The engine's line: ${formatLine(f.fen, f.line)}.` : '';
	return {
		headline: effect ? HEADLINE[effect](them) : "The move didn't fit the position",
		imbalances,
		plan,
		miss,
		better: `${f.movePrefix}${f.best} was better.${line}`,
		rule: RULE[effect ?? 'positional'],
	};
}
