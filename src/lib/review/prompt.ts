// The facts-only prompt. /api/review sends it to the AI; "Copy prompt for your own AI" copies the same text.
import type { GameFacts } from './facts';

export const SYSTEM_PROMPT = [
	"You are a chess coach who explains positions using Jeremy Silman's imbalance method.",
	'Use ONLY the facts provided. Do not invent moves, pieces, squares or evaluations.',
	'Only mention moves that appear in "played", "best" or "line" for that position.',
	'Write for a club player: short, concrete sentences.',
	'Return JSON only, matching the schema.',
].join('\n');

const SCHEMA = `For each position, fill:
{ "positions": [ {
  "id": <same id>,
  "headline": "<= 8 words",
  "imbalances": "1-2 sentences",
  "plan": "1 sentence: where to play and the ideal setup",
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
		positions: facts.positions.map((p) => ({
			id: p.id,
			move_number: p.moveNumber,
			played: p.played,
			best: p.best,
			line: p.line,
			eval_before_for_you_pawns: pawns(p.evalBefore),
			eval_after_for_you_pawns: pawns(p.evalAfter),
			kind: p.tag,
			imbalances: p.imbalances.map((i) => ({ type: i.type, owner: i.owner === 'user' ? 'you' : 'opponent', favours: i.favours === 'user' ? 'you' : i.favours, squares: i.squares })),
			move_effects: p.effects,
		})),
	};
}

export function buildPrompt(facts: GameFacts): { system: string; user: string } {
	return { system: SYSTEM_PROMPT, user: `${JSON.stringify(promptFacts(facts), null, 2)}\n\n${SCHEMA}` };
}

/** One block of text for pasting into any chat AI. */
export function copyPromptText(facts: GameFacts): string {
	const { system, user } = buildPrompt(facts);
	return `${system}\n\n${user}`;
}
