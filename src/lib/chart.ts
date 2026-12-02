// The measure chart for an expedition (rating, minutes, weight...): one dot per logged week, with the start value and
// the target as reference lines. Inline SVG, no library. Returns '' when there is nothing to draw.
export interface ChartInput {
	name: string;
	unit: string;
	start: number | null;
	target: number | null;
	/** week number -> value logged that week */
	points: Array<{ week: number; value: number }>;
	weeks: number;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function metricSvg(c: ChartInput): string {
	if (!c.points.length) return '';
	const W = 640, H = 200, L = 48, R = 24, T = 16, B = 28;
	const values = [...c.points.map((p) => p.value), ...(c.start !== null ? [c.start] : []), ...(c.target !== null ? [c.target] : [])];
	const lo = Math.min(...values), hi = Math.max(...values);
	const pad = (hi - lo || 1) * 0.12;
	const y = (v: number) => T + (H - T - B) * (1 - (v - (lo - pad)) / (hi - lo + 2 * pad));
	const x = (w: number) => L + (W - L - R) * (c.weeks <= 1 ? 0.5 : (w - 1) / (c.weeks - 1));
	const line = (v: number, label: string, dash: string) =>
		`<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#121212" stroke-width="1" stroke-dasharray="${dash}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#555555">${esc(label)}</text>`;
	const pts = c.points.map((p) => `${x(p.week).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
	const summary = `${c.name}${c.unit ? ` (${c.unit})` : ''}: ${c.points.map((p) => `week ${p.week} ${fmt(p.value)}`).join(', ')}${c.target !== null ? `; target ${fmt(c.target)}` : ''}`;
	return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(summary)}" class="metric">
${c.start !== null ? line(c.start, fmt(c.start), '2 4') : ''}${c.target !== null ? line(c.target, fmt(c.target), '6 4') : ''}
<polyline points="${pts}" fill="none" stroke="#2D3DFF" stroke-width="2"/>
${c.points.map((p) => `<circle cx="${x(p.week).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="4" fill="#2D3DFF"/><text x="${x(p.week).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#555555">${p.week}</text>`).join('')}
</svg>`;
}
