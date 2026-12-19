// The standalone Chess Game Review page and its links, checked on the built site (run `npm run build` first).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { departmentFor, DEPARTMENTS, GAME_REVIEW } from '../../../lib/departments';

const page = 'dist/client/tools/chess-game-review/index.html';
const article = 'dist/client/blog/the-amateurs-mind/index.html';
const read = (f: string) => readFileSync(f, 'utf8');
const csp = (html: string) => /<meta http-equiv="content-security-policy" content="([^"]*)"/.exec(html)?.[1] ?? '';

describe('Chess Game Review in the Toolkit', () => {
	it('is a Toolkit page, folio 06, after Defog', () => {
		expect(GAME_REVIEW).toMatchObject({ name: 'Chess Game Review', href: '/tools/chess-game-review/', page: '06' });
		expect(DEPARTMENTS[0].more?.map((m) => m.name)).toEqual(['Planner', 'Defog', 'Chess Game Review']);
		expect(departmentFor('/tools/chess-game-review/')).toBe('toolkit');
	});
});

describe.skipIf(!existsSync(page))('the built page', () => {
	it('has the tool, one h1 (the tool title), its folio and the credits', () => {
		const html = read(page);
		expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
		expect(html).toMatch(/<h1 id="ir-title"[^>]*>Find the three moments your game turned\.<\/h1>/);
		expect(html).toContain('P. 06');
		expect(html).toContain('href="/engine/COPYING.txt"');
		expect(html).not.toContain('as a full page');
		expect(html).toMatch(/<p class="folio"[^>]*><span[^>]*>Toolkit · Chess Game Review<\/span>/); // the folio doesn't repeat the badge's "runs in your browser"
		expect(html).not.toContain('Try it on your own game');
	});
	it('allows Turnstile on this page (and the article) only', () => {
		for (const f of [page, article]) {
			expect(csp(read(f))).toContain('script-src');
			expect(csp(read(f))).toMatch(/script-src[^;]*https:\/\/challenges\.cloudflare\.com/);
			expect(csp(read(f))).toContain('frame-src https://challenges.cloudflare.com');
		}
		for (const f of ['dist/client/index.html', 'dist/client/planner/index.html', 'dist/client/defog/index.html']) expect(csp(read(f))).not.toContain('challenges.cloudflare.com');
	});
	it('is on the /tools/ page and highlights Toolkit in the nav; the article links to it', () => {
		expect(read('dist/client/tools/index.html')).toContain('href="/tools/chess-game-review/"');
		expect(read(page)).toMatch(/<a href="\/tools\/" aria-current="true"[^>]*>Toolkit /);
		expect(read(article)).toMatch(/<a class="text-link" href="\/tools\/chess-game-review\/">Open the free Chess Game Review as a full page →<\/a>/);
	});
});
