// Every tool page is set up to be found in search: title, description, canonical, share image, JSON-LD, the guide text,
// the sitemap and the internal links (docs/NEW_TOOL_CHECKLIST.md). Checks the built site: run `npm run build` first.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TOOLS, toolBySlug, toolTitle } from '../../data/tools';

const SITE = 'https://themindtrail.com';
const html = (path: string) => readFileSync(`dist/client${path}index.html`, 'utf8');
const meta = (h: string, attr: string) => new RegExp(`<meta (?:name|property)="${attr}" content="([^"]*)"`).exec(h)?.[1];
const text = (h: string) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const pngSize = (file: string) => {
	const b = readFileSync(file);
	return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

describe('the registry', () => {
	it.each(TOOLS.map((t) => [t.name, t]))('%s: title, description and guide follow the rules', (_, t) => {
		// 60 was the rule; Chess Game Review's title (69) was chosen knowing Google may cut it after about 60
		expect(toolTitle(t).length).toBeLessThanOrEqual(70);
		expect(t.searchTitle.toLowerCase().startsWith(t.primaryKeyword.toLowerCase())).toBe(true);
		expect(t.metaDescription.length).toBeLessThanOrEqual(155);
		expect(t.metaDescription.toLowerCase()).toContain('free');
		expect(t.metaDescription.toLowerCase()).toContain('no sign-up');
		expect(t.shortDescription.toLowerCase()).toContain(t.primaryKeyword.toLowerCase());
		expect(t.whatItIs.length).toBeGreaterThanOrEqual(2);
		expect(t.whatItIs.length).toBeLessThanOrEqual(3);
		expect(t.whatItIs[0].toLowerCase()).toContain(t.primaryKeyword.toLowerCase());
		expect(t.faq.length).toBeGreaterThanOrEqual(4);
		expect(t.faq.length).toBeLessThanOrEqual(6);
		expect(t.relatedTools.sort()).toEqual(TOOLS.filter((o) => o !== t).map((o) => o.slug).sort()); // each tool links to every other
		expect(pngSize(`public${t.ogImage}`)).toEqual([1200, 630]);
	});
});

describe.skipIf(!existsSync('dist/client/tools/index.html'))('the built tool pages', () => {
	const sitemap = existsSync('dist/client/sitemap-0.xml') ? readFileSync('dist/client/sitemap-0.xml', 'utf8') : '';

	it.each(TOOLS.map((t) => [t.href, t]))('%s', (_, t) => {
		const h = html(t.href);
		const url = `${SITE}${t.href}`;
		// head
		expect(/<title>([^<]*)<\/title>/.exec(h)?.[1]).toBe(toolTitle(t));
		expect(meta(h, 'description')).toBe(t.metaDescription);
		expect(h).toContain(`<link rel="canonical" href="${url}">`);
		expect(meta(h, 'og:url')).toBe(url);
		expect(meta(h, 'og:image')).toBe(`${SITE}${t.ogImage}`);
		expect([meta(h, 'og:image:width'), meta(h, 'og:image:height')]).toEqual(['1200', '630']);
		expect([meta(h, 'twitter:card'), meta(h, 'twitter:image')]).toEqual(['summary_large_image', `${SITE}${t.ogImage}`]);
		expect(h).not.toMatch(/<meta name="robots" content="[^"]*noindex/);
		expect(sitemap).toContain(`<loc>${url}</loc>`);
		// JSON-LD
		const blocks = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
		expect(blocks).toHaveLength(1);
		const graph = JSON.parse(blocks[0][1])['@graph'];
		expect(graph[0]).toMatchObject({ '@type': 'WebApplication', name: t.name, url, description: t.metaDescription, applicationCategory: t.category, operatingSystem: 'Any (web browser)', offers: { '@type': 'Offer', price: '0' } });
		expect(graph[1]['@type']).toBe('FAQPage');
		expect(graph[1].mainEntity.map((q: { name: string; acceptedAnswer: { text: string } }) => [q.name, q.acceptedAnswer.text])).toEqual(t.faq.map((f) => [f.q, f.a]));
		// the page: its own h1, and the guide as static HTML (readable with JavaScript off)
		expect(h.match(/<h1[\s>]/g)).toHaveLength(1);
		const body = text(h);
		for (const heading of ['What it is', 'How to use it', 'Example', 'Questions', 'Related']) expect(h).toMatch(new RegExp(`<h2 id="${t.slug}-[a-z]+"[^>]*>${heading}</h2>`));
		for (const s of [...t.whatItIs, ...t.howTo, ...t.example.text, ...t.faq.flatMap((f) => [f.q, f.a])]) expect(body).toContain(s);
		for (const k of t.relatedKeywords) expect(body.toLowerCase()).toContain(k.toLowerCase());
		// links to the other tools with their keyword, and to related notes
		for (const o of t.relatedTools.map(toolBySlug)) expect(h).toMatch(new RegExp(`<a class="text-link" href="${o.href}"[^>]*>\\s*${o.primaryKeyword}\\s*</a>`, 'i'));
		for (const a of t.relatedArticles) expect(h).toContain(`href="${a.href}"`);
	});

	it('home and /tools/ link to every tool with its keyword in the link', () => {
		for (const page of ['/', '/tools/']) {
			const h = html(page);
			for (const t of TOOLS) {
				const link = new RegExp(`<a href="${t.href}"[^>]*>([\\s\\S]*?)</a>`).exec(h)?.[1] ?? '';
				expect(text(link).toLowerCase(), `${page} → ${t.href}`).toContain(t.primaryKeyword.toLowerCase());
			}
		}
	});

	it('related notes link to their tool with keyword anchor text', () => {
		expect(html('/blog/senior-before-the-title/')).toMatch(/<a href="\/planner\/">free Eisenhower matrix planner<\/a>/);
		expect(html('/blog/the-amateurs-mind/')).toMatch(/<a class="text-link" href="\/tools\/chess-game-review\/">Open the free Chess Game Review as a full page →<\/a>/);
	});

	it('the engine still loads only on Analyze: no Stockfish on page load', () => {
		const h = html('/tools/chess-game-review/');
		expect(h).not.toMatch(/<script[^>]+src="[^"]*stockfish/i);
		expect(h).not.toMatch(/<link[^>]+(?:modulepreload|preload)[^>]+stockfish/i);
	});
});
