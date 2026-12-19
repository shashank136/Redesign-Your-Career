// The header: one link per department, the current section marked (a tool's page marks Toolkit). Needs `npm run build`.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEPARTMENTS, TOOLS } from '../departments';

const nav = (page: string) => {
	const html = readFileSync(`dist/client${page}index.html`, 'utf8');
	const desktop = /<nav class="desktop"[^>]*>(.*?)<\/nav>/s.exec(html)![1];
	const links = (s: string) => [...s.matchAll(/<a href="([^"]+)"(?: class="hl")?(?: aria-current="(\w+)")?/g)].map(([, href, cur]) => (cur ? `${href} (${cur})` : href));
	const menu = /<dialog id="site-menu".*?<ol[^>]*>(.*?)<\/ol>/s.exec(html)![1];
	return { desktop: links(desktop), menu: links(menu) };
};
const five = (current: string, mark: string) => ['/tools/', '/blog/', '/projects/', '/expeditions/', '/about/'].map((h) => (h === current ? `${h} (${mark})` : h));

describe('departments', () => {
	it('five, the Toolkit at /tools/ with Planner, Defog and Chess Game Review', () => {
		expect(DEPARTMENTS.map((d) => d.href)).toEqual(['/tools/', '/blog/', '/projects/', '/expeditions/', '/about/']);
		expect(TOOLS.map((t) => `${t.page} ${t.name} ${t.href}`)).toEqual(['04 Planner /planner/', '05 Defog /defog/', '06 Chess Game Review /tools/chess-game-review/']);
	});
});

describe.skipIf(!existsSync('dist/client/tools/index.html'))('the header on the built site', () => {
	it.each([
		['/tools/', '/tools/', 'page'],
		['/planner/', '/tools/', 'true'],
		['/defog/', '/tools/', 'true'],
		['/tools/chess-game-review/', '/tools/', 'true'],
		['/blog/', '/blog/', 'page'],
		['/blog/the-amateurs-mind/', '/blog/', 'true'],
		['/projects/', '/projects/', 'page'],
		['/about/', '/about/', 'page'],
	])('%s marks %s', (page, current, mark) => {
		expect(nav(page)).toEqual({ desktop: five(current, mark), menu: five(current, mark) });
	});
	it('the /tools/ page has a card per tool', () => {
		const html = readFileSync('dist/client/tools/index.html', 'utf8');
		expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
		for (const t of TOOLS) expect(html).toContain(`<a href="${t.href}"`);
		expect(html.match(/Free &middot; no account|Free · no account/g)).toHaveLength(TOOLS.length);
	});
	it('the home page lists Chess Game Review in Contents and in "Also in the Toolkit", with a link to /tools/', () => {
		const html = readFileSync('dist/client/index.html', 'utf8');
		expect(html.match(/href="\/tools\/chess-game-review\/"/g)).toHaveLength(2);
		expect(html).toContain('A free chess game review: find the three moments your game turned.');
		expect(html).toMatch(/<a class="text-link all" href="\/tools\/"[^>]*>All free tools/);
	});
});
