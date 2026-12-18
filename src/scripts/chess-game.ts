// Steps through a <Game> board. Positions come precomputed in data-steps; this only redraws the pieces.
import { parseBoard, square } from '../lib/chess-board';

interface Step {
	fen: string;
	marks: string[];
	label: string;
	text: string;
}
const SVG = 'http://www.w3.org/2000/svg';
const S = 45;

function draw(svg: SVGSVGElement, step: Step) {
	const pieces = svg.querySelector('.pieces')!;
	const marks = svg.querySelector('.marks')!;
	pieces.replaceChildren(
		...parseBoard(step.fen).map((p) => {
			const use = document.createElementNS(SVG, 'use');
			use.setAttribute('href', `/chess/pieces.svg#${p.piece}`);
			use.setAttribute('x', String(p.file * S));
			use.setAttribute('y', String(p.row * S));
			use.setAttribute('width', String(S));
			use.setAttribute('height', String(S));
			use.dataset.square = square(p.file, p.row);
			return use;
		}),
	);
	marks.replaceChildren(
		...step.marks.map((sq) => {
			const r = document.createElementNS(SVG, 'rect');
			r.setAttribute('class', 'mark');
			r.setAttribute('x', String((sq.charCodeAt(0) - 97) * S));
			r.setAttribute('y', String((8 - Number(sq[1])) * S));
			r.setAttribute('width', String(S));
			r.setAttribute('height', String(S));
			return r;
		}),
	);
}

function setup(fig: HTMLElement) {
	const steps: Step[] = JSON.parse(fig.dataset.steps ?? '[]');
	if (!steps.length) return;
	const svg = fig.querySelector<SVGSVGElement>('.chess-board')!;
	const status = fig.querySelector<HTMLElement>('[data-role="status"]')!;
	const desc = fig.querySelector<HTMLElement>('[data-role="desc"]')!;
	const ui = fig.querySelector<HTMLElement>('.chess-ui')!;
	const buttons = [...fig.querySelectorAll<HTMLButtonElement>('[data-step]')];
	const nav = (name: string) => fig.querySelector<HTMLButtonElement>(`[data-go="${name}"]`)!;
	const last = steps.length - 1;
	let at = Number(fig.dataset.at ?? last);

	const go = (to: number) => {
		at = Math.max(0, Math.min(last, to));
		draw(svg, steps[at]);
		status.textContent = steps[at].label;
		desc.textContent = steps[at].text;
		buttons.forEach((b) => (Number(b.dataset.step) === at ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
		// aria-disabled, not disabled: a disabled button would drop keyboard focus at either end of the game
		for (const [name, off] of [['start', at === 0], ['back', at === 0], ['next', at === last], ['end', at === last]] as const) nav(name).setAttribute('aria-disabled', String(off));
	};

	fig.addEventListener('click', (e) => {
		const b = (e.target as Element).closest<HTMLButtonElement>('button');
		if (!b) return;
		if (b.dataset.step) go(Number(b.dataset.step));
		else if (b.dataset.go === 'start') go(0);
		else if (b.dataset.go === 'back') go(at - 1);
		else if (b.dataset.go === 'next') go(at + 1);
		else if (b.dataset.go === 'end') go(last);
	});
	ui.addEventListener('keydown', (e) => {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
		e.preventDefault();
		go(at + (e.key === 'ArrowRight' ? 1 : -1));
	});
	ui.hidden = false;
	go(at);
}

export function initGames() {
	document.querySelectorAll<HTMLElement>('.chess-game').forEach(setup);
}
