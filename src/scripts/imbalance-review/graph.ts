// The evaluation graph above the cards: hand-drawn SVG, no library. Two stacked SVGs share one viewBox: the plot
// (role="img", one summary label) and on top the numbered circles (real buttons, which an image would hide).
import { GRAPH_CLAMP } from '../../lib/review/graph';

export interface GraphMark {
	/** positions the red stretch runs between (before the first move, after the last), and the one the circle sits on */
	from: number;
	to: number;
	at: number;
	/** "16…Qf6" */
	move: string;
}

const NS = 'http://www.w3.org/2000/svg';
const VIEW_H = 190;
const MIN_PX = 140;
/** one per page: a new review redraws into the same SVGs */
let observer: ResizeObserver | null = null;

/** "+0.3", "−5.1" */
export const pawns = (v: number) => (v > 0 ? `+${v.toFixed(1)}` : v < 0 ? `−${Math.abs(v).toFixed(1)}` : '0.0');

function el<K extends keyof SVGElementTagNameMap>(parent: Element, tag: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
	const node = document.createElementNS(NS, tag);
	for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
	if (text !== undefined) node.textContent = text;
	parent.append(node);
	return node;
}

export function drawGraph(wrap: HTMLElement, initial: (number | null)[], ticks: { n: number; at: number }[], marks: GraphMark[], userName: string, pick: (i: number) => void) {
	let scores = initial;
	const plot = wrap.querySelector<SVGSVGElement>('[data-role="plot"]')!;
	const dots = wrap.querySelector<SVGSVGElement>('[data-role="dots"]')!;
	wrap.querySelector('[data-role="graph-you"]')!.textContent = `Your score as ${userName} (pawns)`;
	const at = (i: number) => scores[i] ?? 0;
	const drops = marks.map((m, i) => `${m.move} (${pawns(at(m.at))})`);
	plot.setAttribute('aria-label', `Engine score for you as ${userName}.${drops.length ? ` Drops at ${drops.join(', ')}.` : ' No turning points.'}`);
	let selected: number | null = null;

	/** the open card's circle is yellow */
	const select = (i: number | null) => {
		selected = i;
		dots.querySelectorAll('.ir-graph__dot').forEach((g, j) => g.setAttribute('aria-pressed', String(i === j)));
	};

	const draw = () => {
		const cw = plot.parentElement!.clientWidth || 784;
		const scale = Math.max(MIN_PX, (cw * VIEW_H) / 784) / VIEW_H; // px per unit
		const W = cw / scale;
		const u = 1 / Math.min(scale, 1); // text never under 11px on a narrow screen
		const font = 11 * u;
		const L = font * 3.4, R = 14, T = 16, B = VIEW_H - 40;
		const N = Math.max(1, scores.length - 1);
		const x = (i: number) => L + (i * (W - L - R)) / N;
		const y = (v: number) => T + ((GRAPH_CLAMP - Math.max(-GRAPH_CLAMP, Math.min(GRAPH_CLAMP, v))) / (2 * GRAPH_CLAMP)) * (B - T);
		for (const svg of [plot, dots]) {
			svg.setAttribute('viewBox', `0 0 ${W} ${VIEW_H}`);
			svg.style.height = `${VIEW_H * scale}px`;
			svg.replaceChildren();
		}
		el(plot, 'rect', { class: 'ir-graph__below', x: L, y: y(0), width: W - L - R, height: B - y(0) });
		for (const v of [5, 2.5, 0, -2.5, -5]) {
			el(plot, 'line', { class: v === 0 ? 'ir-graph__zero' : 'ir-graph__grid', x1: L, x2: W - R, y1: y(v), y2: y(v) });
			el(plot, 'text', { class: 'ir-graph__label', x: L - 6, y: y(v), 'font-size': font, 'text-anchor': 'end', 'dominant-baseline': 'middle' }, v === 0 ? '0' : pawns(v).replace('.0', ''));
		}
		// one point per position; the opening has no score, so the line starts where the engine started
		const path = (from: number, to: number) => {
			let d = '';
			let pen = false;
			for (let i = from; i <= to; i++) {
				const v = scores[i];
				if (v === null) { pen = false; continue; }
				d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
				pen = true;
			}
			return d;
		};
		el(plot, 'path', { class: 'ir-graph__line', d: path(0, N) });
		for (const m of marks) el(plot, 'path', { class: 'ir-graph__drop', d: path(m.from, m.to) });
		el(plot, 'rect', { class: 'ir-graph__frame', x: L, y: T, width: W - L - R, height: B - T });
		for (const t of ticks) el(plot, 'text', { class: 'ir-graph__label', x: x(t.at), y: B + font + 4, 'font-size': font, 'text-anchor': 'middle' }, String(t.n));
		el(plot, 'text', { class: 'ir-graph__note', x: W - R, y: VIEW_H - 4, 'font-size': (scale < 1 ? 11 : 10) * u, 'text-anchor': 'end' }, 'scores past ±5 drawn at the edge');

		marks.forEach((m, i) => {
			const g = el(dots, 'g', { class: 'ir-graph__dot', role: 'button', tabindex: 0, 'aria-label': `Turning point ${i + 1}: ${m.move}, score ${pawns(at(m.at))}`, 'aria-pressed': String(selected === i) });
			const cx = x(m.at), cy = y(at(m.at));
			el(g, 'circle', { class: 'ir-graph__hit', cx, cy, r: 22 / scale }); // a 44px tap target
			el(g, 'circle', { class: 'ir-graph__ring', cx, cy, r: 12 });
			el(g, 'text', { class: 'ir-graph__num', x: cx, y: cy, 'font-size': font, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, String(i + 1).padStart(2, '0'));
			g.addEventListener('click', () => pick(i));
			g.addEventListener('keydown', (e) => {
				if (e.key !== 'Enter' && e.key !== ' ') return;
				e.preventDefault();
				pick(i);
			});
		});
	};
	draw();
	let width = plot.parentElement!.clientWidth;
	observer?.disconnect();
	/** the opening's scores, filled in once their own quick search is done */
	const setScores = (next: (number | null)[]) => {
		scores = next;
		draw();
	};
	if (typeof ResizeObserver === 'undefined') return { select, setScores };
	observer = new ResizeObserver(() => {
		if (plot.parentElement!.clientWidth === width) return;
		width = plot.parentElement!.clientWidth;
		draw();
	});
	observer.observe(plot.parentElement!);

	return { select, setScores };
}
