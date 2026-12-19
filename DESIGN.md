# Design principles — The Mindtrail

The look is a bold pop magazine ("9b"): a masthead, an issue line, cover lines, a contents page, departments with folios, headlines with italic decks, drop caps, pull quotes and a back cover. The tokens live in `src/styles/global.css`; reuse them, never hard-code colours or sizes that already exist there. The build spec this came from is `docs/redesign-9b/SPEC.md`, and `docs/redesign-9b/reference/` holds the mock-ups.

Two rules decide every call:
1. **A first-time visitor knows in seconds what they get**, and the free planner is always the first thing offered.
2. **It looks like a magazine.**

The site is called **"The Mindtrail"**, always with "The".

## Colour tokens (`:root`)
`--ink #121212` text, rules, dark sections · `--paper #FFFFFF` page · `--cobalt #2D3DFF` cover, links, folio numbers, primary buttons, focus ring · `--sun #FFD43B` Free tags, highlighted contents row, stickers, back cover · `--pink #FFB8D2` · `--mint #D4F5E2` · `--grey #555` captions and meta (`--grey-soon #6B6B6B` for "soon" chips) · `--line #EDEDED` empty habit squares and ruled lines.

Checked pairings (all AA): white on cobalt 6.5, sun on cobalt 4.6, ink on sun 13.1, ink on pink 11.6, ink on mint 16, #555 on white 7.5. Don't add a new pairing without checking it.

Habit-grid scale: 0 `#EDEDED`, 1 `#B9C0FF`, 2 `#6E7BFF`, 3 `#2D3DFF`; future days are outline only.

## Type
Fonts are self-hosted through Astro's `fonts` config (downloaded at build time, so the CSP allows only `'self'`).
- **Bricolage Grotesque** 400/600/800 for display and UI. Headlines are 800 with tight tracking (−2px to −6px on large sizes).
- **Instrument Serif** (regular and italic) for decks, intros and quote-like captions: use `.deck`.
- **Caveat** 700 for the editor's signature only. The planner keeps its own handwriting fonts.
- Scale (desktop → phone): cover masthead 236→76px · page title 120–150→56–64px · section headline 76–88→40–44px · deck 26–30→20–22px · body 18–20→17px · kicker or folio 13–14px, uppercase, letter-spacing 2px, weight 600 (`.kicker`, `.label`).

## Shapes
Square corners everywhere. Rules are `3px solid var(--ink)` between sections and `1px` inside lists. Stickers (`.sticker`) are slightly rotated (−8° to 10°) with a 3px ink border, or circles on the cover. The only shadow is the hard offset `--hard` (`10px 10px 0 var(--ink)`), used on the planner's guide card.

## Layout
- Content sits in `.wrap` (max 1440px, `padding-inline: var(--pad)`, 32px, 16px under 720px). Full-width blocks (cover, promise bar, back cover) sit outside it.
- A page spread: `.spread` (padding and a 3px rule below), a `Folio`, then `.cols` (two columns that stack on a phone).
- Header: interior pages show the logo, the five departments and the issue line; the home page shows only a thin issue strip. From 768 to 999px the nav sits on its own row under the logo; below 768px a "Contents" button opens a full-screen contents overlay.
- Departments, and their fixed decorative page numbers: Toolkit · Planner 04, Features · Notes 10, Workshop · Projects 22, Field log · Expeditions 30, Editor · About 36 (`src/lib/departments.ts`).
- Every page ends with the sun `BackCover` ("Get the next issue, free."), except `/me/*` and the 404.

## Components to reuse
`BaseLayout` · `Header` / `Footer` / `BackCover` · `Folio` · `ContentsList` · `NoteCard` / `NotesIndex` · `ProjectSpread` · `Logo` · home sections in `src/components/home/`. Global classes: `.btn` (cobalt) and `.btn--ink`, `.tag` (sun "Free"), `.tile` with `--sun|--pink|--mint|--cobalt|--ink`, `.sticker`, `.dropcap`, `.pullquote`, `.deck`, `.kicker`, `.display`, `.text-link`.

## Images
- Use `astro:assets` `<Image>` with explicit `width`/`height`; `loading="lazy"` except the home cover astronaut and article covers.
- Every meaningful image has real alt text; decorative shapes are `aria-hidden="true"`.
- Site images live in `src/assets/` (optimised at build). Images referenced from note bodies live in `public/images/`. Never use Obsidian `![[...]]` embeds.
- The planner screenshot (`src/assets/projects/planner.png`) must be retaken after any visible planner change. The share card (`src/assets/share-card.png`, 1200x630) and favicons follow the logo.
- No third-party artwork.

## Project pages (the exception)
`src/pages/projects/focus-worldbuilder.astro` has its own palette, rounded cards and imagery so it reflects the app. It gets the shared header and footer only; don't restyle its body without asking the owner.

## Accessibility
Real `<a>`/`<button>` elements, touch targets at least 44px, visible focus ring (3px `--cobalt`, 2px offset, global; white on cobalt blocks), contrast 4.5:1 for text, exactly one `<h1>` per page, alt text on all images, `prefers-reduced-motion` respected (global).

## Content rules
- Don't show what isn't there. Empty trails, unpublished expeditions and drafts never appear as content: use "soon" chips or an honest empty state.
- Don't invent content: no fake posts, stats or testimonials.
- New notes: Markdown in `src/content/blog/`; frontmatter in `src/content.config.ts` (`cover`, `coverCard`, `coverAlt`, `coverCaption`, `marginNote`, `pullQuote`, `ogImage`, `accent`). New projects: see `docs/adding-a-project.md`.
- Unfinished pages stay out of the nav and sitemap and carry `noindex` (see `now.astro`).

## Adding a new page — checklist
1. Wrap in `BaseLayout`; one `h1`; start with a `Folio` for its department.
2. Use the tokens and components above; page-specific CSS goes in the page's own `<style>` block.
3. Check at 390 and 1440px; confirm no horizontal scroll and no overlapping text.
4. Add it to the nav only when it has real content.
5. Run `npm run build` and `npm test`.
6. A new free tool also follows `docs/NEW_TOOL_CHECKLIST.md` (registry entry, `ToolSEO`, `ToolGuide`, share image, FAQ, internal links, sitemap and Rich Results checks).
