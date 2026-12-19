// Steps through a board: the <Game> viewer (positions precomputed in data-steps) and the Imbalance Review's
// cards (positions built in the browser). This only redraws the pieces.
import { describeBoard, parseBoard, square } from '../lib/chess-board';

/** An arrow on the board: the reader's move, the engine's best move, or the opponent's refutation. */
export interface Arrow {
	from: string;
	to: string;
	kind: 'played' | 'best' | 'refute';
}

export interface Step {
	fen: string;
	/** squares in sun (the last move, or the engine's move) */
	marks: string[];
	/** class for `marks` instead of "mark" (the review shows the last move as "mark mark--last") */
	markClass?: string;
	arrows?: Arrow[];
	/** announced in the aria-live status, e.g. "After 16...Qf6" */
	label: string;
	/** the board read out for screen readers; worked out from the FEN when missing */
	text?: string;
}
const SVG = 'http://www.w3.org/2000/svg';
const S = 45;

/**
 * Redraws a board made by BoardSvg.astro: pieces from the FEN, `marks` in sun (or `extra.markClass`), and `extra.arrows`.
 * `flip` turns the board so Black is at the bottom; square colours stay right because a 180° turn keeps them.
 */
export function drawBoard(svg: SVGSVGElement, fen: string, marks: string[], flip = false, extra: { markClass?: string; arrows?: Arrow[] } = {}) {
	const at = (n: number) => (flip ? 7 - n : n) * S;
	const pieces = svg.querySelector('.pieces')!;
	const layer = svg.querySelector('.marks')!;
	pieces.replaceChildren(
		...parseBoard(fen).map((p) => {
			const use = document.createElementNS(SVG, 'use');
			use.setAttribute('href', `/chess/pieces.svg#${p.piece}`);
			use.setAttribute('x', String(at(p.file)));
			use.setAttribute('y', String(at(p.row)));
			use.setAttribute('width', String(S));
			use.setAttribute('height', String(S));
			use.dataset.square = square(p.file, p.row);
			return use;
		}),
	);
	const rect = (sq: string, cls: string) => {
		const r = document.createElementNS(SVG, 'rect');
		r.setAttribute('class', cls);
		r.setAttribute('x', String(at(sq.charCodeAt(0) - 97)));
		r.setAttribute('y', String(at(8 - Number(sq[1]))));
		r.setAttribute('width', String(S));
		r.setAttribute('height', String(S));
		return r;
	};
	layer.replaceChildren(...marks.map((sq) => rect(sq, extra.markClass ?? 'mark')));
	drawArrows(svg, extra.arrows ?? [], at);
	// The labels sit in fixed places: files along the bottom, ranks down the left.
	const labels = [...(flip ? 'hgfedcba12345678' : 'abcdefgh87654321')];
	svg.querySelectorAll('.coords text').forEach((t, i) => (t.textContent = labels[i]));
}

/**
 * Wires a figure's ⏮ ◀ ▶ ⏭ buttons ([data-go]), move list buttons ([data-step]) and ←/→ keys to `steps`, starting
 * at `start`. Keys work anywhere inside `keys` (the controls, or the whole figure when the board can take focus).
 * Listeners end when `signal` aborts, so a figure can be wired again for another game.
 */
export function stepper(fig: HTMLElement, steps: Step[], start: number, opts: { flip?: boolean; keys?: HTMLElement; signal?: AbortSignal; name?: boolean } = {}) {
	const svg = fig.querySelector<SVGSVGElement>('.chess-board')!;
	const status = fig.querySelector<HTMLElement>('[data-role="status"]')!;
	const desc = fig.querySelector<HTMLElement>('[data-role="desc"]')!;
	const buttons = [...fig.querySelectorAll<HTMLButtonElement>('[data-step]')];
	const list = fig.querySelector<HTMLElement>('.chess-moves');
	/** Scrolls a move list that has a max height (the review's) so the current move shows; the page itself never scrolls. */
	const keepInView = (b?: HTMLElement) => {
		if (!list || list.scrollHeight <= list.clientHeight) return;
		if (!b) return void (list.scrollTop = 0); // the start position has no move button
		const top = b.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
		if (top < list.scrollTop) list.scrollTop = top;
		else if (top + b.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + b.offsetHeight - list.clientHeight;
	};
	const nav = (name: string) => fig.querySelector<HTMLButtonElement>(`[data-go="${name}"]`)!;
	const last = steps.length - 1;
	const listen = { signal: opts.signal };
	let at = start;

	const go = (to: number) => {
		at = Math.max(0, Math.min(last, to));
		const step = steps[at];
		drawBoard(svg, step.fen, step.marks, opts.flip, { markClass: step.markClass, arrows: step.arrows });
		status.textContent = step.label;
		// name: the board's accessible name follows the position (the review's one board), not a fixed caption
		if (opts.name) svg.setAttribute('aria-label', `${step.label.replaceAll(' · ', ', ')}${opts.flip ? ', Black at the bottom' : ''}`);
		desc.textContent = step.text ?? describeBoard(step.fen);
		buttons.forEach((b) => (Number(b.dataset.step) === at ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
		keepInView(buttons.find((b) => Number(b.dataset.step) === at));
		// aria-disabled, not disabled: a disabled button would drop keyboard focus at either end of the game
		for (const [name, off] of [['start', at === 0], ['back', at === 0], ['next', at === last], ['end', at === last]] as const) nav(name).setAttribute('aria-disabled', String(off));
	};

	fig.addEventListener(
		'click',
		(e) => {
			const b = (e.target as Element).closest<HTMLButtonElement>('button');
			if (!b) return;
			if (b.dataset.step) go(Number(b.dataset.step));
			else if (b.dataset.go === 'start') go(0);
			else if (b.dataset.go === 'back') go(at - 1);
			else if (b.dataset.go === 'next') go(at + 1);
			else if (b.dataset.go === 'end') go(last);
		},
		listen,
	);
	(opts.keys ?? fig.querySelector<HTMLElement>('.chess-ui')!).addEventListener(
		'keydown',
		(e) => {
			if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
			e.preventDefault();
			go(at + (e.key === 'ArrowRight' ? 1 : -1));
		},
		listen,
	);
	go(at);
	return go;
}

/** Arrows above the pieces, made on first use so boards without arrows stay as BoardSvg drew them. */
function drawArrows(svg: SVGSVGElement, arrows: Arrow[], at: (n: number) => number) {
	let layer = svg.querySelector('.arrows');
	if (!arrows.length) return void layer?.replaceChildren();
	if (!layer) {
		layer = document.createElementNS(SVG, 'g');
		layer.setAttribute('class', 'arrows');
		layer.setAttribute('aria-hidden', 'true');
		svg.append(layer);
	}
	const centre = (sq: string) => [at(sq.charCodeAt(0) - 97) + S / 2, at(8 - Number(sq[1])) + S / 2];
	const order = { played: 0, refute: 1, best: 2 }; // the engine's best on top
	layer.replaceChildren(
		...[...arrows].sort((a, b) => order[a.kind] - order[b.kind]).map((a, _, all) => {
			const [cx1, cy1] = centre(a.from);
			const [cx2, cy2] = centre(a.to);
			const len = Math.hypot(cx2 - cx1, cy2 - cy1);
			const [ux, uy] = [(cx2 - cx1) / len, (cy2 - cy1) / len];
			// arrows from one square (18...c5 and 18...c6 from c7) would cover each other: move them apart sideways
			const twins = all.filter((o) => o.from === a.from);
			const off = twins.length > 1 ? (twins.indexOf(a) - (twins.length - 1) / 2) * 9 : 0;
			const [x1, y1, x2, y2] = [cx1 - uy * off, cy1 + ux * off, cx2 - uy * off, cy2 + ux * off];
			const head = 14;
			const [bx, by] = [x2 - ux * head, y2 - uy * head]; // where the head starts
			const g = document.createElementNS(SVG, 'g');
			g.setAttribute('class', `arrow arrow--${a.kind}`);
			g.setAttribute('data-move', a.from + a.to);
			const line = (cls: string) => {
				const l = document.createElementNS(SVG, 'line');
				l.setAttribute('class', cls);
				for (const [k, v] of [['x1', x1], ['y1', y1], ['x2', bx], ['y2', by]] as const) l.setAttribute(k, v.toFixed(1));
				return l;
			};
			const tip = document.createElementNS(SVG, 'polygon');
			const w = 9;
			tip.setAttribute('points', [[x2, y2], [bx - uy * w, by + ux * w], [bx + uy * w, by - ux * w]].map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' '));
			g.append(line('edge'), line('shaft'), tip);
			return g;
		}),
	);
}

/** One button in a move list. */
export interface MoveItem {
	/** "16." or "16..." before the move, when it starts a numbered pair */
	num?: string;
	san: string;
	label: string;
}

/** The move list under the board, in the Game viewer's markup: one button per move, numbered on White's moves. */
export function fillMoveList(ol: HTMLElement, items: MoveItem[]) {
	ol.replaceChildren(
		...items.map((m, i) => {
			const li = document.createElement('li');
			if (m.num) {
				const num = document.createElement('span');
				num.className = 'num';
				num.setAttribute('aria-hidden', 'true');
				num.textContent = m.num;
				li.append(num);
			}
			const b = document.createElement('button');
			b.type = 'button';
			b.dataset.step = String(i + 1);
			b.setAttribute('aria-label', m.label);
			b.textContent = m.san;
			li.append(b);
			return li;
		}),
	);
}

function setup(fig: HTMLElement) {
	const steps: Step[] = JSON.parse(fig.dataset.steps ?? '[]');
	if (!steps.length) return;
	fig.querySelector<HTMLElement>('.chess-ui')!.hidden = false;
	stepper(fig, steps, Number(fig.dataset.at ?? steps.length - 1));
}

export function initGames() {
	document.querySelectorAll<HTMLElement>('.chess-game').forEach(setup);
}
