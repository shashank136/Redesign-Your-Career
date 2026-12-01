// @ts-check

import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { defineConfig, fontProviders } from 'astro/config';

// https://astro.build/config
export default defineConfig({
	site: 'https://themindtrail.com',
	integrations: [mdx(), sitemap({ filter: (page) => !page.endsWith('/now/') })],
	fonts: [
		{
			provider: fontProviders.google(),
			name: 'Anton',
			cssVariable: '--f-anton',
			weights: ['400'],
			fallbacks: ['Impact', 'sans-serif'],
		},
		{
			provider: fontProviders.google(),
			name: 'Inter',
			cssVariable: '--f-inter',
			weights: ['400', '500', '600'],
			fallbacks: ['system-ui', 'sans-serif'],
		},
		{
			provider: fontProviders.google(),
			name: 'Caveat',
			cssVariable: '--f-caveat',
			weights: ['600'],
			fallbacks: ['cursive'],
		},
	],
});
