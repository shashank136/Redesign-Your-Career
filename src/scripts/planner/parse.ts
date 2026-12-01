export const MAX_TEXT = 140;
const MAX_EST = 24 * 60;

// "~45", "~45m", "~45min", "~1h", "~1.5h" at the end of the input
const ESTIMATE = /~\s*(\d+(?:\.\d+)?)\s*(h|hr|hrs|m|min)?\s*$/i;

export interface ParsedTask {
	text: string;
	estMin: number;
}

/** "Write blog ~1h" -> { text: "Write blog", estMin: 60 }. Empty text -> null. */
export function parseTask(input: string): ParsedTask | null {
	const trimmed = input.trim();
	const match = ESTIMATE.exec(trimmed);
	let text = trimmed;
	let estMin = 0;
	if (match) {
		const n = parseFloat(match[1] ?? '0');
		const unit = (match[2] ?? 'm').toLowerCase();
		estMin = Math.min(MAX_EST, Math.round(unit.startsWith('h') ? n * 60 : n));
		text = trimmed.slice(0, match.index).trim();
	}
	if (!text) return null;
	return { text: text.slice(0, MAX_TEXT), estMin };
}
