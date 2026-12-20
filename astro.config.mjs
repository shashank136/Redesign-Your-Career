// @ts-check

import cloudflare from '@astrojs/cloudflare';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { defineConfig, fontProviders } from 'astro/config';

// https://astro.build/config
export default defineConfig({
	site: 'https://themindtrail.com',
	// Pages stay prerendered; only src/pages/api/* runs on the Worker (prerender = false).
	adapter: cloudflare(),
	session: false, // no sessions: keeps the adapter from adding a KV binding
	security: {
		// Astro hashes its own inline scripts and styles into a <meta> policy on every page; these directives lock down the rest.
		// Fonts are downloaded at build time and served from this site, so nothing third-party is allowed.
		csp: {
			directives: [
				"default-src 'self'",
				"img-src 'self' data:",
				"font-src 'self'",
				// the Web Analytics beacon (script host below) reports page views to cloudflareinsights.com
				"connect-src 'self' https://cloudflareinsights.com",
				"object-src 'none'",
				"base-uri 'self'",
				"form-action 'self'",
			],
			// style="..." attributes (object-position on cards, planner block positions) can't run script; 'self' keeps the rest of style-src tight.
			// Cloudflare injects its Web Analytics beacon at the edge; allow only that one script host.
			scriptDirective: { resources: ["'self'", 'https://static.cloudflareinsights.com'] },
			styleDirective: { resources: ["'self'", { resource: "'unsafe-inline'", kind: 'attribute' }] },
		},
	},
	integrations: [mdx(), sitemap({ filter: (page) => !page.endsWith('/now/') && !new URL(page).pathname.startsWith('/me/'), customPages: ['https://themindtrail.com/expeditions/'] })],
	fonts: [
		{
			provider: fontProviders.google(),
			name: 'Bricolage Grotesque',
			cssVariable: '--f-bricolage',
			weights: ['400', '600', '800'],
			fallbacks: ['system-ui', 'sans-serif'],
		},
		{
			provider: fontProviders.google(),
			name: 'Instrument Serif',
			cssVariable: '--f-serif',
			weights: ['400'],
			styles: ['normal', 'italic'],
			fallbacks: ['Georgia', 'serif'],
		},
		// Signature on the editor's letter.
		{
			provider: fontProviders.google(),
			name: 'Caveat',
			cssVariable: '--f-caveat',
			weights: ['700'],
			fallbacks: ['cursive'],
		},
		// Planner handwriting fonts; cssVar names must match HAND_FONTS in src/scripts/planner/types.ts.
		{
			provider: fontProviders.google(),
			name: 'Caveat',
			cssVariable: '--f-hand-caveat',
			weights: ['500', '700'],
			fallbacks: ['cursive'],
		},
		{
			provider: fontProviders.google(),
			name: 'Kalam',
			cssVariable: '--f-hand-kalam',
			weights: ['400'],
			fallbacks: ['cursive'],
		},
		{
			provider: fontProviders.google(),
			name: 'Patrick Hand',
			cssVariable: '--f-hand-patrick',
			weights: ['400'],
			fallbacks: ['cursive'],
		},
		{
			provider: fontProviders.google(),
			name: 'Gochi Hand',
			cssVariable: '--f-hand-gochi',
			weights: ['400'],
			fallbacks: ['cursive'],
		},
		{
			provider: fontProviders.google(),
			name: 'Shadows Into Light Two',
			cssVariable: '--f-hand-shadows',
			weights: ['400'],
			fallbacks: ['cursive'],
		},
		{
			provider: fontProviders.google(),
			name: 'Homemade Apple',
			cssVariable: '--f-hand-apple',
			weights: ['400'],
			fallbacks: ['cursive'],
		},
	],
});
