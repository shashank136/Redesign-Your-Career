// Turns an analysis into the turning-point cards: card 01 open, the rest collapsed rows. Text only via textContent.
import type { AnalyzeResult } from '../../lib/review/analyze';
import { buildFacts, playLine, swingInput, type GameFacts, type PositionFacts } from '../../lib/review/facts';
import type { Color } from '../../lib/review/game';
import { chipLabel, formatEval, keyImbalances, patternLine, REVIEW_KEYS, ruleReview, type Review } from '../../lib/review/templates';

export interface BoardView {
	fen: string;
	played: string[];
	best: string[];
	label: string;
	/** Black at the bottom, for a reader who played Black */
	flip: boolean;
}

const squares = (uci?: string) => (uci ? [uci.slice(0, 2), uci.slice(2, 4)] : []);

/** Writes a review's six texts into a card (the rule-based one, or the AI's after it passed the checks). */
export function fillReview(card: HTMLElement, review: Review) {
	for (const key of REVIEW_KEYS) card.querySelector(`[data-role="${key}"]`)!.textContent = review[key];
}

export function renderResults(root: HTMLElement, list: HTMLElement, result: Extract<AnalyzeResult, { kind: 'done' }>, user: Color, open: (card: HTMLElement, view: BoardView) => void): GameFacts {
	const tpl = root.querySelector<HTMLTemplateElement>('#ir-card')!;
	const positions: PositionFacts[] = [];
	const cards: HTMLElement[] = [];
	const views: BoardView[] = [];
	list.replaceChildren();

	for (const swing of result.swings) {
		const input = swingInput(swing, positions.length + 1);
		if (!input) continue;
		const f = buildFacts(input);
		positions.push(f);
		const card = (tpl.content.cloneNode(true) as DocumentFragment).firstElementChild as HTMLElement;
		const n = String(f.id).padStart(2, '0');
		const panel = card.querySelector<HTMLElement>('.ir-panel')!;
		const row = card.querySelector<HTMLButtonElement>('.ir-row')!;
		card.dataset.id = String(f.id);
		panel.id = `ir-panel-${f.id}`;
		row.setAttribute('aria-controls', panel.id);
		card.querySelector('[data-role="num"]')!.textContent = n;
		card.querySelector('[data-role="line"]')!.textContent = `${f.movePrefix}${f.played} · ${formatEval(f.evalBefore)} → ${formatEval(f.evalAfter)} · ${f.tag}`;
		card.querySelector('[data-role="chips"]')!.replaceChildren(
			...keyImbalances(f).map((i) => {
				const li = document.createElement('li');
				li.className = 'ir-chip';
				li.dataset.favours = i.favours;
				li.textContent = chipLabel(i, user);
				return li;
			}),
		);
		fillReview(card, ruleReview(f, user));
		views.push({ fen: f.fen, played: squares(playLine(f.fen, [f.played])?.uci[0]), best: squares(playLine(f.fen, [f.best])?.uci[0]), label: `Position before ${f.movePrefix}${f.played}${user === 'b' ? ', Black at the bottom' : ''}`, flip: user === 'b' });
		cards.push(card);
		list.append(card);
	}

	const show = (i: number) =>
		cards.forEach((c, j) => {
			c.querySelector('.ir-row')!.setAttribute('aria-expanded', String(i === j));
			c.querySelector<HTMLElement>('.ir-panel')!.hidden = i !== j;
			c.classList.toggle('is-open', i === j);
			if (i === j) open(c, views[j]);
		});
	const pattern = root.querySelector<HTMLElement>('[data-role="pattern"]')!;
	const text = patternLine(positions);
	pattern.textContent = text ?? '';
	pattern.hidden = !text;
	cards.forEach((c, i) => c.querySelector('.ir-row')!.addEventListener('click', () => show(i)));
	if (cards.length) show(0);
	return { side: user, positions };
}
