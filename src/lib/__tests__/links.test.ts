// Every internal link and asset on the built site points at a file that exists (run `npm run build` first).
// Pages rendered on request (/api, /me, /expeditions, /rss.xml) aren't files, so they are listed and skipped here.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = 'dist/client';
const onRequest = /^\/(api|me|expeditions|cdn-cgi)(\/|$)|^\/rss\.xml$/;
const pages = (dir: string): string[] =>
	readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? pages(join(dir, e.name)) : e.name.endsWith('.html') ? [join(dir, e.name)] : []));
const exists = (url: string) => {
	const p = decodeURIComponent(url.split(/[?#]/)[0]);
	return existsSync(join(root, p)) && (!p.endsWith('/') || existsSync(join(root, p, 'index.html')));
};

describe.skipIf(!existsSync(root))('internal links on the built site', () => {
	it('all resolve', () => {
		const broken: string[] = [];
		for (const file of pages(root))
			for (const [, url] of readFileSync(file, 'utf8').matchAll(/(?:href|src)="(\/(?!\/)[^"]*)"/g))
				if (!onRequest.test(url) && !exists(url)) broken.push(`${file.slice(root.length)} → ${url}`);
		expect(broken).toEqual([]);
	});
});
