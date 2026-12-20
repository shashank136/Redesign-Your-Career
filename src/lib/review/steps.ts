// The thinking step a turning point skipped, from the six-step order in "The Amateur's Mind" (section "How I look for
// candidate moves"). The step names must match the article's bold names word for word (a test checks).
import { Chess, type Square } from 'chess.js';
import { playLine, type PositionFacts } from './facts';
import { passTurn } from './imbalances';
import { tagSwing } from './swings';

export type StepNumber = 1 | 2 | 3 | 4 | 5 | 6;

export interface ThinkingStep {
	n: StepNumber;
	name: string;
	/** the checklist line after the name */
	ask: string;
	/** the takeaway when this step was skipped */
	rule: string;
}

export const STEPS: ThinkingStep[] = [
	{ n: 1, name: "My opponent's move", ask: 'What did they just play, and what is their idea?', rule: "Before your own plans, ask what your opponent's last move wants." },
	{ n: 2, name: 'Their checks, captures and threats', ask: 'Answer these first.', rule: 'When one of your pieces is attacked, deal with it first: move it, defend it or trade it.' },
	{ n: 3, name: 'My checks, captures and threats', ask: 'Look for my own forcing moves.', rule: 'Before a quiet move, look at every check, capture and threat you have.' },
	{ n: 4, name: 'The imbalances', ask: 'Make a plan around them.', rule: "If nothing is forcing, find what's different between the two sides and play a move that uses it." },
	{ n: 5, name: 'My worst piece', ask: 'Improve it.', rule: 'When no plan stands out, find the piece doing the least and give it a better square.' },
	{
		n: 6,
		name: 'The blunder check',
		ask: 'After my move, what are their checks, captures and threats, and what did my move stop defending?',
		rule: 'Before you play it, imagine the move is made and look at their checks, captures and threats.',
	},
];

export const step = (n: StepNumber) => STEPS[n - 1];

/** A worst-piece move must give that piece at least this many more squares than the move played did. */
const MIN_GAIN = 2;
const VALUE: Record<string, number> = { n: 3, b: 3, r: 5, q: 9 };

/** Legal moves of the piece on `square` with its own side to move (from `fen`, the side to move is passed if needed). */
function mobility(fen: string, square: string): number {
	const color = new Chess(fen).get(square as Square)?.color;
	if (!color) return 0;
	const mine = fen.split(' ')[1] === color ? fen : passTurn(fen);
	return mine ? new Chess(mine).moves({ square: square as Square }).length : 0;
}

/** The user's least mobile piece (not a pawn or the king; the cheaper one on a tie), or null without one. */
function worstPiece(fen: string): string | null {
	const game = new Chess(fen);
	const pieces = game.board().flat().filter((s) => s && s.color === game.turn() && s.type in VALUE);
	const ranked = pieces.map((s) => ({ square: s!.square as string, moves: mobility(fen, s!.square), value: VALUE[s!.type] })).sort((a, b) => a.moves - b.moves || a.value - b.value);
	return ranked[0]?.square ?? null;
}

/** How many squares a move adds to the piece on `square` (following it if the move is that piece's own). */
function gain(fen: string, square: string, san: string): number {
	const m = new Chess(fen).move(san);
	return mobility(m.after, m.from === square ? m.to : square) - mobility(fen, square);
}

const BLUNDER_CHECK = new Set(['allowed_fork', 'removed_defender', 'left_piece_undefended']);

const WORTH: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
/** Plies of the better move's line replayed to see what it wins. */
export const TACTIC_PLIES = 6;

/**
 * What the engine's better move does tactically, replayed with chess.js: "winning the e5 pawn" (net material within
 * TACTIC_PLIES, counted after the opponent's replies), "taking the loose e5 pawn", "hitting the loose b4 bishop"
 * (with "a check that" in front for a check); null for a quiet move that does none of these.
 */
export function missedTactic(fen: string, line: string[]): string | null {
	const game = new Chess(fen);
	const me = game.turn();
	const taken: { mine: boolean; type: string; square: string }[] = [];
	let net = 0;
	let settled = 0;
	for (const [i, san] of line.slice(0, TACTIC_PLIES).entries()) {
		let m;
		try {
			m = game.move(san);
		} catch {
			break;
		}
		if (m.captured) {
			taken.push({ mine: m.color === me, type: m.captured, square: m.to });
			net += (m.color === me ? 1 : -1) * WORTH[m.captured];
		}
		if (i % 2 === 1) settled = net; // after the opponent's reply: no hanging recapture left out
	}
	if (settled >= 1) {
		// name the piece when exactly one capture of ours is left once equal trades cancel out
		const mine = taken.filter((t) => t.mine);
		const theirs = taken.filter((t) => !t.mine).map((t) => WORTH[t.type]);
		const left = mine.filter((t) => {
			const j = theirs.indexOf(WORTH[t.type]);
			if (j < 0) return true;
			theirs.splice(j, 1);
			return false;
		});
		return left.length === 1 && !theirs.length && left[0].type !== 'k' ? `winning the ${left[0].square} ${NAMES[left[0].type]}` : 'winning material';
	}
	const first = new Chess(fen);
	let m;
	try {
		m = first.move(line[0]);
	} catch {
		return null;
	}
	const loose = (square: string) => !first.attackers(square as Square, first.get(square as Square)!.color).length;
	if (m.captured && m.captured !== 'k') {
		const back = new Chess(fen);
		if (!back.attackers(m.to as Square, back.turn() === 'w' ? 'b' : 'w').length) return `taking the loose ${m.to} ${NAMES[m.captured]}`;
	}
	// a new attack by the moved piece on an undefended enemy piece (not a pawn, not the king)
	const hit = first
		.board()
		.flat()
		.find((s) => s && s.color !== me && s.type !== 'p' && s.type !== 'k' && first.attackers(s.square, me).includes(m.to) && loose(s.square));
	if (hit) return `${m.san.includes('+') ? 'a check that hits' : 'hitting'} the loose ${hit.square} ${NAMES[hit.type]}`;
	return null;
}

/**
 * One step per turning point, first match: 2 a threatened piece was left loose; 6 the move created a loose piece or a
 * fork, or let the opponent win material some other way; 3 the engine's best was a check or capture that wins material
 * within 4 plies; 5 the engine's best gave the user's least mobile piece the most new squares; 4 anything else.
 * Steps 2 and 6 need a tactical swing (the opponent's reply wins material): a loose piece nobody can take isn't one.
 */
export function skippedStep(f: Omit<PositionFacts, 'step'>): StepNumber {
	const tactical = f.tag === 'tactical';
	if (tactical && f.tactics.some((t) => t.effect === 'ignored_threat')) return 2;
	if (tactical && f.tactics.some((t) => BLUNDER_CHECK.has(t.effect))) return 6;
	const line = playLine(f.fen, f.line);
	if (/[x+#]/.test(f.best) && line && tagSwing(f.fen, line.uci) === 'tactical') return 3;
	if (tactical) return 6;
	const worst = worstPiece(f.fen);
	if (worst && gain(f.fen, worst, f.best) >= MIN_GAIN + Math.max(0, gain(f.fen, worst, f.played))) return 5;
	return 4;
}

/** "blunder check", "their checks, captures and threats": a step's name inside a sentence. */
const inSentence = (n: StepNumber) => step(n).name.replace(/^The /, '').replace(/^./, (c) => c.toLowerCase());

/** "This game: blunder check skipped 2×, their checks, captures and threats skipped 1×", most skipped first (then by step); null for no turning points. */
export function stepSummary(steps: StepNumber[]): string | null {
	if (!steps.length) return null;
	const count = new Map<StepNumber, number>();
	for (const n of steps) count.set(n, (count.get(n) ?? 0) + 1);
	const parts = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([n, c]) => `${inSentence(n)} skipped ${c}×`);
	return `This game: ${parts.join(', ')}`;
}
