import { describe, expect, it } from 'vitest';
import { decorateArticle, insertToolkitCallout, markDropCap, markQuotes } from '../article';

const C = '<aside>CALLOUT</aside>';

describe('markQuotes', () => {
	it('makes the opening short quote the lead and later short quotes pull quotes', () => {
		const html = '<blockquote>\n<p>Goal: be senior.</p>\n</blockquote>\n<p>x</p><blockquote><p>Short one.</p></blockquote>';
		const out = markQuotes(html);
		expect(out).toContain('<blockquote class="lead">');
		expect(out).toContain('<blockquote class="pullquote">');
	});
	it('leaves quotes of 30 words or more alone', () => {
		const long = `<blockquote><p>${'word '.repeat(30)}</p></blockquote>`;
		expect(markQuotes(`<p>a</p>${long}`)).toBe(`<p>a</p>${long}`);
	});
});

describe('markDropCap', () => {
	it('skips a quote at the top and marks the first real paragraph', () => {
		const out = markDropCap('<blockquote><p>Goal</p></blockquote><h2>H</h2><p>First.</p><p>Second.</p>');
		expect(out).toContain('<p class="dropcap">First.</p><p>Second.</p>');
		expect(out).toContain('<blockquote><p>Goal</p>');
	});
});

describe('insertToolkitCallout', () => {
	it('goes after the paragraph that links to the planner', () => {
		const out = insertToolkitCallout('<p>a <a href="/planner/">planner</a> b</p><p>after</p>', C);
		expect(out).toBe(`<p>a <a href="/planner/">planner</a> b</p>${C}<p>after</p>`);
	});
	it('goes after the whole list when the link is inside a list item', () => {
		const out = insertToolkitCallout('<ul><li>x <a href="/planner/">p</a></li><li>y</li></ul><p>z</p>', C);
		expect(out).toBe(`<ul><li>x <a href="/planner/">p</a></li><li>y</li></ul>${C}<p>z</p>`);
	});
	it('falls back to the end of the Prioritiz section', () => {
		const out = insertToolkitCallout('<h3 id="p">2.2 Prioritizing</h3><p>text</p><h3>Next</h3><p>n</p>', C);
		expect(out).toBe(`<h3 id="p">2.2 Prioritizing</h3><p>text</p>${C}<h3>Next</h3><p>n</p>`);
	});
	it('does nothing when the note has neither', () => {
		expect(insertToolkitCallout('<p>plain</p>', C)).toBe('<p>plain</p>');
	});
});

describe('callout without its own picture', () => {
	const make = (follows: boolean) => (follows ? '<aside>TEXT</aside>' : '<aside>IMG TEXT</aside>');
	it('drops the picture when the note shows the matrix right after the paragraph that links to the planner', () => {
		const html = '<p>a <a href="/planner/">p</a></p>\n<p><img src="/images/priority-matrix.png" alt="m"></p><h3>Next</h3>';
		expect(insertToolkitCallout(html, make)).toContain('<aside>TEXT</aside>');
	});
	it('keeps the picture when something else follows, or the matrix is elsewhere', () => {
		expect(insertToolkitCallout('<p><a href="/planner/">p</a></p><p>text</p>', make)).toContain('IMG TEXT');
		expect(insertToolkitCallout('<p><a href="/planner/">p</a></p><p><img src="/images/other.png"></p>', make)).toContain('IMG TEXT');
	});
	it('works the same for the "Prioritiz" fallback, where the picture comes before it', () => {
		const html = '<h3>2.2 Prioritizing</h3><p>text</p><p><img src="/images/priority-matrix.png"></p><h3>Next</h3>';
		// the callout lands at the end of the section, right after the note's own picture
		expect(insertToolkitCallout(html, make)).toContain('</p><aside>TEXT</aside><h3>Next</h3>');
	});
});

describe('decorateArticle', () => {
	it('inserts the callout once', () => {
		const out = decorateArticle('<p>a <a href="/planner/">x</a></p><p>b <a href="/planner/">y</a></p>', C);
		expect(out.split('CALLOUT').length).toBe(2);
	});
});
