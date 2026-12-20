// The facts-only prompt. /api/review sends it to the AI; "Copy prompt for your own AI" copies the same text.
import type { GameFacts } from './facts';
import { step } from './steps';
import { planText } from './templates';

export const SYSTEM_PROMPT = [
	"You are a chess coach who explains positions using Jeremy Silman's imbalance method.",
	'Use ONLY the facts provided. Do not invent moves, pieces, squares or evaluations.',
	'Only mention moves that appear in "played", "best", "line", "opponent_reply", "opponent_idea" or "plan.lines" for that position, written exactly as given there.',
	'"opponent_idea" is what the opponent would play if it were their move. "plan" (positional positions only) is what the engine\'s three best lines share; "in_words" is that plan as one sentence, main idea first. Keep the same plan, and base "plan", "miss" and "better" on it.',
	'"opponent_reply" is the opponent\'s best answer to the move played. For a "tactical" position, explain what it wins.',
	'"skipped_step" is the step of the player\'s thinking order that this move skipped. Make the "rule" about that step.',
	'Write every move with its move number, as in 17.Nfxe5 for White or 17...Qe6 for Black. Never write a move without its number.',
	'Write for a club player: short, concrete sentences.',
	'Return JSON only, matching the schema.',
].join('\n');

const SCHEMA = `For each position, fill:
{ "positions": [ {
  "id": <same id>,
  "headline": "<= 8 words",
  "imbalances": "1-2 sentences",
  "plan": "1 sentence: the plan, main idea first, and where to play",
  "miss": "1-2 sentences: why the played move didn't fit the plan",
  "better": "1 sentence naming the best move",
  "rule": "1 sentence takeaway"
} ] }`;

const NAME = { w: 'White', b: 'Black' } as const;
const pawns = (cp: number) => Math.max(-100, Math.min(100, Math.round(cp / 10) / 10));

/** The facts as the AI sees them: no FEN-derived prose, only values computed by code. */
export function promptFacts(facts: GameFacts) {
	return {
		you_play: NAME[facts.side],
		// slow slides are reviewed by the rules only (see ai.ts)
		positions: facts.positions.filter((p) => !p.slide).map((p) => ({
			id: p.id,
			move_number: p.moveNumber,
			played: p.played,
			best: p.best,
			line: p.line,
			opponent_reply: p.reply,
			eval_before_for_you_pawns: pawns(p.evalBefore),
			eval_after_for_you_pawns: pawns(p.evalAfter),
			kind: p.tag,
			imbalances: p.imbalances.map((i) => ({ type: i.type, owner: i.owner === 'user' ? 'you' : 'opponent', favours: i.favours === 'user' ? 'you' : i.favours, squares: i.squares })),
			move_effects: p.effects,
			loose_pieces: p.tactics.map((t) => ({ effect: t.effect, squares: t.squares })),
			skipped_step: { number: p.step, name: step(p.step).name },
			opponent_idea: p.idea?.length ? { line: p.idea, about: p.ideaText } : null,
			plan: p.plan
				? {
						lines: p.planLines,
						in_words: planText(p.plan, p.fen, facts.side),
						where_to_play: p.plan.side,
					}
				: null,
		})),
	};
}

/** `compact`: no indentation, for the API (fewer tokens to read); the copied prompt stays readable. */
export function buildPrompt(facts: GameFacts, compact = false): { system: string; user: string } {
	return { system: SYSTEM_PROMPT, user: `${JSON.stringify(promptFacts(facts), null, compact ? 0 : 2)}\n\n${SCHEMA}` };
}

/** One block of text for pasting into any chat AI. */
export function copyPromptText(facts: GameFacts): string {
	const { system, user } = buildPrompt(facts);
	return `${system}\n\n${user}`;
}
