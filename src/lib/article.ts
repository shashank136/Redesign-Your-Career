// Turns a rendered note (HTML) into the magazine article: lead quote, pull quotes, drop cap and the Toolkit callout.
// The note's Markdown is never touched; everything here works on the rendered HTML.

const words = (html: string) => html.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;

/** Blockquotes under 30 words become pull quotes; one that opens the note becomes the serif lead. Longer ones stay as they are. */
export function markQuotes(html: string): string {
	let first = true;
	return html.replace(/<blockquote>([\s\S]*?)<\/blockquote>/g, (whole, inner: string, offset: number) => {
		const opens = first && html.slice(0, offset).trim() === '';
		first = false;
		if (words(inner) >= 30) return whole;
		return `<blockquote class="${opens ? 'lead' : 'pullquote'}">${inner}</blockquote>`;
	});
}

/** Adds class "dropcap" to the first paragraph that is not inside a blockquote. */
export function markDropCap(html: string): string {
	const re = /<blockquote[\s\S]*?<\/blockquote>|<p>/g;
	for (let m = re.exec(html); m; m = re.exec(html)) {
		if (m[0] === '<p>') return `${html.slice(0, m.index)}<p class="dropcap">${html.slice(m.index + 3)}`;
	}
	return html;
}

/** Index just after the top-level block (paragraph, or the whole list) that holds `at`. */
function blockEnd(html: string, at: number): number {
	const before = html.slice(0, at);
	const inList = (before.match(/<li[\s>]/g)?.length ?? 0) > (before.match(/<\/li>/g)?.length ?? 0);
	const close = inList ? /<\/(ul|ol)>/ : /<\/p>/;
	const m = close.exec(html.slice(at));
	return m ? at + m.index + m[0].length : html.length;
}

/** True when the note's own picture of the priority matrix sits right before or right after the spot `at`. */
const matrixNextTo = (html: string, at: number): boolean =>
	/^\s*(<p>\s*)?<img[^>]*priority-matrix/i.test(html.slice(at)) || /<img[^>]*priority-matrix[^>]*>\s*(<\/p>)?\s*$/i.test(html.slice(0, at));

/**
 * Puts the callout where the note links to /planner/ (after that paragraph or list), or else after the section whose
 * heading contains "Prioritiz". Does nothing when neither is there. A function lets the callout leave out its own
 * matrix picture when the note's picture of it sits right next to it.
 */
export function insertToolkitCallout(html: string, callout: string | ((matrixNextTo: boolean) => string)): string {
	const put = (end: number) => {
		const box = typeof callout === 'string' ? callout : callout(matrixNextTo(html, end));
		return html.slice(0, end) + box + html.slice(end);
	};
	const link = html.search(/href="\/planner\/?"/);
	if (link >= 0) return put(blockEnd(html, link));
	const h = /<h([23])[^>]*>[^<]*Prioritiz[\s\S]*?<\/h\1>/i.exec(html);
	if (!h) return html;
	const depth = Number(h[1]);
	const from = h.index + h[0].length;
	const next = new RegExp(`<h[2-${depth}][\\s>]`).exec(html.slice(from));
	return put(next ? from + next.index : html.length);
}

export const decorateArticle = (html: string, callout: string | ((matrixNextTo: boolean) => string)): string => insertToolkitCallout(markDropCap(markQuotes(html)), callout);
