import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { CATEGORY_KEYS } from './lib/categories';

const blog = defineCollection({
	// Load Markdown and MDX files in the `src/content/blog/` directory.
	loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx}' }),
	// Type-check frontmatter using a schema
	schema: ({ image }) =>
		z.object({
			title: z.string(),
			description: z.string(),
			// Transform string to Date object
			pubDate: z.coerce.date(),
			updatedDate: z.coerce.date().optional(),
			category: z.enum(CATEGORY_KEYS).optional(),
			// a word in the title shown in amber on the post page, like "trail" on the home page
			accent: z.string().optional(),
			heroImage: z.optional(image()),
			// magazine covers: 16:9 for the article, 4:3 for cards (falls back to cover), 1200x630 file under /public for sharing
			cover: image().optional(),
			coverCard: image().optional(),
			coverAlt: z.string().optional(),
			// optional caption under the article cover, and a short note shown in the right margin on wide screens
			coverCaption: z.string().optional(),
			marginNote: z.string().optional(),
			ogImage: z.string().optional(),
			// a short line from the note, shown as a pull quote on the home page
			pullQuote: z.string().optional(),
			// slug of a project in src/content/projects/ this note is part of
			project: z.string().optional(),
			// drafts are left out of every page, the feed and the sitemap
			draft: z.boolean().default(false),
		}),
});

// One file per project. Adding a file is all it takes to list a project (see docs/adding-a-project.md).
const projects = defineCollection({
	loader: glob({ base: './src/content/projects', pattern: '**/*.md' }),
	schema: ({ image }) =>
		z.object({
			title: z.string(),
			tagline: z.string(), // one line for cards and the page intro
			headline: z.string().optional(), // big title on the page, *word* is shown in amber; defaults to the title
			kind: z.string(), // "Flutter app", "Web tool", ...
			status: z.enum(['idea', 'building', 'live', 'paused']),
			statusNote: z.string().optional(), // "TestFlight", "Phase 1"
			started: z.coerce.date(),
			order: z.number().default(100), // lower = shown first
			cover: image().optional(),
			images: z.array(image()).default([]), // more pictures for the Workshop spread
			free: z.boolean().default(false), // shows a FREE sticker
			audience: z.enum(['use', 'follow']).optional(), // Workshop group; defaults from status (live = use)
			facts: z.array(z.string()).default([]), // short bullet list for the Workshop spread
			tryUrl: z.string().optional(), // e.g. /planner/
			tryLabel: z.string().default('Try it'),
			repoUrl: z.url().optional(),
			done: z.array(z.string()).default([]), // "Where it's at"
			inProgress: z.array(z.string()).default([]),
			next: z.array(z.string()).default([]),
			// true when the project has its own hand-built page; the file then only adds it to the lists
			customPage: z.boolean().default(false),
			draft: z.boolean().default(false),
		}),
});

export const collections = { blog, projects };
