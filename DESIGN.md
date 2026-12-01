# Design principles — The Mindtrail

The look is "Swiss editorial": a hairline grid, giant condensed uppercase type, one amber accent, black-and-white imagery. Follow this when adding or changing any page. The tokens live in `src/styles/global.css`; reuse them, never hard-code colours or sizes that already exist there.

## Core rules
1. **One accent colour only: amber.** Everything else is ink on paper. Use `--accent` (#F59E0B) for fills and large shapes, and `--accent-ink` (#B45309) for amber *text* (it passes contrast on paper).
2. **Hairline grid.** Pages sit in the centred `.frame` (max 1240px) from `BaseLayout.astro`, with 1px `--rule` borders on the sides. Every section is separated by a 1px `--rule` border-bottom (use the `.section` class); side panels split with 1px vertical rules.
3. **Square and flat.** No rounded cards, no drop shadows, no gradients, no emoji. The only rounded things are the logo tile and the 30px circular arrow buttons on note cards.
4. **Photos are black and white.** Images arrive already graded; do not add CSS filters to them. (Post `heroImage` files are the exception: they are rendered grayscale by `NoteCard`/`BlogPost`.)

## Project pages (the exception)
A project page under `src/pages/projects/` may use its **own bright palette, rounded cards and playful imagery** so it reflects the product (see `projects/focus-worldbuilder.astro`, which takes its colours from the app's art). Keep the shared shell (`BaseLayout`: header, footer, frame), Anton headings, Inter body text, the 720px breakpoint, the accessibility rules and the no-invented-content rule. Scope the page's colours in its own `<style>` block; don't change the global tokens.

## Type
- **Display:** Anton, uppercase, very tight (`line-height` 0.88-0.92), sized with `clamp()`. Used for h1-h4 (set globally). Page h1 on inner pages: `clamp(56px, 8vw, 110px)`, `line-height: 0.9`.
- **Body:** Inter, 16px / 1.6, colour `--ink-2`. Long-form text uses `.prose` (18px / 1.7, max-width 68ch).
- **Labels:** tiny (10-11px) uppercase Inter, letter-spacing 0.14em; use the `.label` class. Section numbers (`01 / 04`, `02`, `03`) go through `SectionLabel.astro`.
- **Hand font (Caveat):** one handwritten flourish in the hero only. Do not use it elsewhere.
- Emphasised word in a headline: wrap in a span coloured `--accent-ink` (see the hero's "trail").

## Colour tokens (`:root`)
`--paper #E9E6E0` page · `--paper-2 #DEDAD2` panels · `--paper-3 #D6D2CA` placeholder tiles · `--ink #111827` text/lines/dark blocks · `--ink-2 #3A3A3A` body · `--ink-3 #5A5A5A` muted labels · `--rule #C8C3B9` hairlines · `--accent #F59E0B` · `--accent-2 #FCD34D` (logo dot only) · `--accent-ink #B45309`.

## Layout and spacing
- Horizontal padding is always `var(--pad)` (32px, 24px under 720px).
- Page-header block on inner pages: `padding: 40px var(--pad) 48px`, a `SectionLabel`, then the Anton `h1`.
- Grids of notes: `repeat(auto-fill, minmax(260px, 1fr))`, gap 16px, using `NoteCard.astro`.
- Breakpoint: **720px**. Under it, panels stack, nav wraps, decor is hidden. Everything must work from 360px to 1920px with no horizontal scroll.

## Components to reuse (don't rebuild them)
`BaseLayout` (page shell, takes `title`, `description`, optional `type`, `publishedTime`, `noindex`) · `Header` / `Footer` · `SectionLabel` · `NoteCard` · `Logo` · `Contours` (topographic decor) · home sections in `src/components/home/`. Buttons are the `.btn` (amber) and `.btn.btn--ink` (ink) classes: square, 11px uppercase, min 44px tall.

## Images
- Use `astro:assets` `<Image>` with explicit `width`/`height`; `loading="lazy"` unless above the fold.
- Every meaningful image has real alt text; purely decorative SVG/handwriting is `aria-hidden="true"`.
- Site-chrome images live in `src/assets/` (optimised at build). Images referenced from post bodies live in `public/images/` and are written `![alt](/images/name.png)`. Never use Obsidian `![[...]]` embeds; they render as literal text.
- Do not replace the existing hero astronaut, share card (`src/assets/share-card.png`, 1200x630), favicons or the logo tile.
- No third-party artwork. Create original images or use ones you own.

## Accessibility
Real `<a>`/`<button>` elements, touch targets at least 44px, visible focus ring (2px `--accent`, 2px offset, global), body text at least 16px on mobile, contrast 4.5:1 for text, exactly one `<h1>` per page, `prefers-reduced-motion` respected (global).

## Content rules
- Don't invent content: no fake posts, stats or testimonials. Where copy or links are missing, leave a visible `[BRACKETED]` placeholder or omit the element; never ship a link to a placeholder URL.
- New posts: Markdown in `src/content/blog/`, frontmatter `title`, `description` (end with a full stop), `pubDate`, optional `category` (`career|systems|craft|building|mind`, see `src/lib/categories.ts`), optional `heroImage`.
- Unfinished pages stay out of the nav and sitemap and carry `noindex` (see `now.astro`).
- Keep zero client-side JS unless a feature truly needs it (the only script is the post table-of-contents opener).

## Adding a new page — checklist
1. Wrap in `BaseLayout`; one `h1`; build the header block as described above.
2. Use tokens and the existing components; add page-specific CSS in the page's own `<style>` block.
3. Check at 390px and 1440px; confirm no horizontal scroll.
4. Add it to the nav only when it has real content.
5. Run `npm run build`.
