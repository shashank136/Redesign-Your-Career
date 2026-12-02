# The Mindtrail — "9b" magazine redesign: build spec

Repo: `shashank136/Redesign-Your-Career` (Astro on Cloudflare Workers). Live: https://themindtrail.com
Branch: `redesign-9b`. Work in the phases below, commit after each phase, stop before merging and show screenshots.

## 0. What and why

Restyle the **whole site** as a bold pop magazine ("9b"). Content and features stay exactly as they are; only the look, page structure and some labels change. Two rules decide every call:

1. **A first-time visitor knows in seconds what they get**, and learns anything in under a minute. The free planner is always the first thing offered.
2. **It looks like a magazine**: masthead, issue line, cover lines, contents page, departments, page numbers ("folios"), headlines with italic decks, drop caps, pull quotes, captions, a back cover.

The site is called **"The Mindtrail"**, always with "The". Never "Mindtrail" or "mind trail" alone.

## 1. References in this folder

- `reference/*.html`: static mock-ups of every page; open them in a browser. **Visual reference only**: inline styles, made-up `href="#"`, no logic. Rebuild them as Astro components with real data and CSS; don't paste the markup.
  - `home.html`, `home-phone.html` (390px), `notes.html`, `article.html`, `projects.html`, `planner.html` (with the first-visit guide open), `expeditions.html`, `about.html`
- `screenshots/*.png`: the same pages rendered (desktop 1440px, phone 390px).
- `reference/img/`: the images used. All of them already exist in the repo (see §6); use the repo copies.
- Live design canvas (owner's account): https://claude.ai/artifact/G6BXxr2K3PdMczStWQNrPv, page "9b · Full site".

Where a reference shows sample tasks or placeholder figures (planner tasks, Focus Worldbuilder status), use the real data from the repo instead.

## 2. Hard rules

- **Keep every feature working**:
  - the planner, visitor and `/me`: matrix, time-block, print, export/import, tab sync, sync for the owner
  - Expeditions and the weekly log
  - the `/me` private area and sign-in
  - RSS, sitemap, redirects, CSP headers
- **All existing tests must still pass**; add tests for new behaviour.
- **Don't change note or project text.** Copy changes are limited to the labels listed in this spec.
- **Focus Worldbuilder project page** (`src/pages/projects/focus-worldbuilder.astro`): it gets the new shared header and footer only. Don't restyle its body without asking the owner.
- **Remove the old look everywhere**: paper #E9E6E0, the amber accent, Anton/Inter, the decorative line-and-dot, the old "01 / 04" labels. Nothing from the Swiss Editorial theme should remain, except the planner's handwriting fonts (Caveat, Kalam, etc.), which stay.
- **Reuse, don't duplicate.** Keep the existing logo mark shape (recoloured), images, content collections, `lib/*` data helpers and planner scripts. Restyle `src/styles/*.css` and the components; don't fork logic.
- **Don't show what isn't there.** Empty trails (Systems, Craft, Building in public, What's on my mind), unpublished expeditions and the draft note must not appear as if they were content. Show "soon" or honest empty states instead (see the references).
- Accessibility: real links and buttons, visible focus rings (3px #2D3DFF outline, 2px offset), `prefers-reduced-motion` respected, 44px minimum touch targets, alt text on all images.

## 3. Design tokens

Put these in `src/styles/global.css` as CSS custom properties and use them everywhere.

| Token | Value | Use |
|---|---|---|
| `--ink` | `#121212` | text, rules, dark sections |
| `--paper` | `#FFFFFF` | page background |
| `--cobalt` | `#2D3DFF` | cover, links, folio numbers, primary buttons, focus ring |
| `--sun` | `#FFD43B` | "Free" tags, highlighted contents row, stickers, back cover |
| `--pink` | `#FFB8D2` | cover circle, secondary tiles |
| `--mint` | `#D4F5E2` | tertiary tiles |
| `--grey` | `#555555` | captions, meta (6B6B6B for "soon" chips) |
| `--line` | `#EDEDED` | empty habit squares, ruled lines |

Contrast was checked; every pairing used passes WCAG AA:

| Pairing | Ratio |
|---|---|
| white on cobalt | 6.5 |
| sun on cobalt | 4.6 |
| ink on sun | 13.1 |
| ink on pink | 11.6 |
| ink on mint | 16.0 |
| #555 on white | 7.5 |

Don't introduce new pairings without checking.

**Type:**

| Role | Font | Notes |
|---|---|---|
| Display and UI | **Bricolage Grotesque** 400/600/800 | headlines 800 with tight tracking (−2px to −6px on large sizes) |
| Decks, intros, captions-as-quotes | **Instrument Serif** 400 regular and italic | |
| Signature | **Caveat** 700 | editor's letter only; the planner keeps its own handwriting fonts |

- Self-host the fonts (e.g. `@fontsource/*` or Astro's font API, as the planner already does). Don't load Google Fonts at runtime; the CSP and privacy are simpler that way.
- Type scale (desktop → phone): cover masthead 236→76px · page title 120–150→56–64px · section headline 76–88→40–44px · deck 26–30→20–22px · body 18–20→17px · kicker/folio 13–14px, uppercase, letter-spacing 2px, weight 600.

**Shapes:** square corners everywhere (no rounded cards). Rules are `3px solid var(--ink)` between sections and `1px` inside lists. Stickers are slightly rotated (−8° to 10°) with a 3px ink border, or circles on the cover. Shadows only as a hard offset (`10px 10px 0 var(--ink)`) on the guide card.

## 4. Shared components (create or replace)

| Component | What it is |
|---|---|
| `Header.astro` | **Interior pages:** logo mark plus "The Mindtrail", then departments, then the issue line "No. 04 · Dec 2026 · Free". **Home:** only the thin issue strip with departments; the cover masthead is the brand. **Below 768px:** logo plus a **"Contents" button** that opens a full-screen contents overlay (reuse the existing MENU dialog behaviour: focus trap, Esc, scroll lock). |
| Departments (nav) | `Toolkit · Planner` → /planner/ · `Features · Notes` → /blog/ · `Workshop · Projects` → /projects/ · `Field log · Expeditions` → /expeditions/ · `Editor · About` → /about. Always show the plain name next to the department name. Active item gets a 3px cobalt underline. Inside `/me`, keep the existing owner nav, restyled. |
| `Folio.astro` | The line at the top of each section: department label on the left, page number on the right ("TOOLKIT … P. 04"). Fixed numbers per department: **Toolkit 04 · Features 10 · Workshop 22 · Field log 30 · Editor 36**. They're decoration and identical on every page. |
| `Kicker`, `Deck` | Small uppercase label; italic serif intro line under headlines. |
| `DropCap` | First letter of the first paragraph: Bricolage 800, cobalt, about 3 lines tall. Used on articles and the editor's letter. |
| `PullQuote` | 3px rules above and below, Bricolage 800 at about 34–40px. In articles, blockquotes under 30 words become pull quotes; longer ones stay normal quotes. |
| `Sticker` | "FREE" stamps and the cover's "Free inside: The Planner" circle. |
| `ContentsList` | The numbered list on home (and the phone menu). Built from real data (§5.1). The Toolkit/Planner row is first and highlighted in sun. |
| `Tile` | Coloured block link (sun / pink / mint / cobalt / ink variants). |
| `BackCover` | Sun block "Get the next issue, free." with a "Follow via RSS →" button, on every page above the footer. |
| `Footer.astro` | Logo plus "The Mindtrail · © 2026", then RSS · GitHub · LinkedIn. Move "Sign in" out of the visitor footer: keep `/me/` reachable but unlabelled for visitors (e.g. a small "Owner" link at the very end, or rely on going to /me/ directly; owner's choice, default "Owner"). |
| `YearGrid` | The habit grid (Expeditions and the home Field log). Colour scale **0 #EDEDED · 1 #B9C0FF · 2 #6E7BFF · 3 #2D3DFF**, future days outline only. Reuse the existing `ExpGrid`/`Legend` logic; only change colours. |

## 5. Pages

Map each reference to the existing file. Keep data loading as it is now.

### 5.1 Home — `src/pages/index.astro` + `components/home/*` → `reference/home.html`

1. **Cover** (cobalt, full width, about 900px tall on desktop):
   - "THE" over a giant "MINDTRAIL" masthead.
   - The astronaut cut-out (`src/assets/astronaut-trail.webp`) stands in front of the masthead and a pink circle.
   - Cover lines, all real links:
     - **cover story**: the latest note, with its title in sun and its description as the deck
     - **Workshop**: the first non-planner project
     - **Field log**: Expeditions, linking to /expeditions/
   - The circular sun sticker **"Free inside · The Planner · Plan your day in 3 taps. No sign-up →"** links to /planner/.
2. **Promise bar** (ink): **"Free tools and honest notes to help software engineers grow."**
3. **Contents**: big "Contents" title, a deck, the cover image with a caption, and the numbered `ContentsList`:
   - 04 Toolkit · The Planner (free; highlighted)
   - 10 Feature · the latest note
   - 22 Workshop · the project
   - 30 Field log · Expeditions
   - 36 Editor's letter
   - Hide a row if its target doesn't exist.
4. **Toolkit spread**: "Plan your day in three taps", 3 numbered steps, an "Open the free planner →" button, "No account. Saved on this device.", the planner screenshot (`src/assets/projects/planner.png`) with a "Fig. 1" caption and a FREE sticker.
5. **Feature spread**: the latest note with its cover, title, description, byline and reading time (reuse the existing reading-time helper), a drop-cap opening (its first paragraph), one pull quote and "Continue reading →".
   - The pull quote in the reference ("Ten years can be one year, repeated ten times.") is a shortened line from the note. Add an optional `pullQuote` frontmatter field and use it; if it's missing, skip the pull quote.
6. **Workshop spread**: Focus Worldbuilder with the town images and the real status, plus a mint tile "How I built the free Planner →".
7. **Field log spread**: what Expeditions are, the `YearGrid` with real public activity, and an empty-state line when nothing is published.
8. **Editor's letter**: the office astronaut photo, a short version of the About text, the Caveat signature "Shashank", and "More about me →".
9. **Back cover** and footer.

Phone (`reference/home-phone.html`):
- The cover is cropped to about 640px, with the masthead, cover story, FREE sticker and astronaut.
- Then the promise bar, then Contents (planner first), then the Toolkit spread.
- Nothing on the phone cover may overlap the cover-story text.

### 5.2 Notes — `src/pages/blog/index.astro` → `reference/notes.html`
- Folio "Features"; title "Features"; deck.
- **Trail chips** with counts. Empty trails are dashed "soon" chips that don't link. Chips with notes link to `/blog/category/<key>/`.
- The latest note as a large feature card, then the other notes as a list (same card component, smaller).
- A "Coming next on the trails" row for empty trails, plus a sun "Try the planner" tile.

### 5.3 Category pages — `src/pages/blog/category/[category].astro`
Same layout as Notes, filtered. An empty category shows the trail name, one sentence ("First note coming soon") and links back to Features and to the planner. **Remove Systems and Craft from the main nav** (they now live as chips on Features).

### 5.4 Article — `src/layouts/BlogPost.astro` → `reference/article.html`
- Folio "Feature · <category>"; a centred headline (Bricolage 800), with an optional word highlighted in cobalt via an optional `highlight` frontmatter field; the italic deck (the description); the byline "By Shashank · date · N min read".
- Full-width cover with a caption (optional `coverCaption` field).
- **Three-column body on desktop** (≥1200px):
  - left: sticky "In this feature" contents (h2s only, active section in cobalt)
  - centre: text about 68ch, 20px
  - right: margin notes; an optional `marginNote` field, otherwise empty
- Below 1200px it collapses to one column, with the contents list as a collapsed `<details>`.
- Drop cap on the first paragraph; h2s get a 3px rule above; short blockquotes become pull quotes; the end mark ■.
- **Toolkit callout:** a sun box with the matrix image and "Do this in the free planner →".
  - It appears where the note links to `/planner/`, or after the section whose heading contains "Prioritiz".
  - Implement it as a remark/rehype plugin or a component placed after the first link to /planner/. It must not change the note's markdown.
- End: a "From the editor" box and "Next in this issue" (the next published note, or else the Workshop page).
- Keep the reading-progress bar (now cobalt).

### 5.5 Projects — `src/pages/projects/index.astro` → `reference/projects.html`
- Folio "Workshop"; title; deck.
- Group projects into **"01 · Use it today"** (status live, with a FREE sticker on free tools) and **"02 · Follow the build"** (building or testing), driven by project frontmatter. If needed, add an optional `free: boolean` field and an `audience: 'use' | 'follow'` field (default from status).
- Each project spread: image(s), title, deck (tagline), facts list, primary button ("Open the planner →" / "Follow the build →") and a secondary link.
- End with a dashed "Next project goes on this bench when it starts." box.

### 5.6 Project detail — `src/pages/projects/[slug].astro` (planner project page)
Use the same spread pattern. The Focus Worldbuilder page keeps its own body (§2).

### 5.7 Planner — `src/pages/planner.astro`, `components/PlannerApp.astro`, `styles/planner.css` → `reference/planner.html`
Restyle the chrome only; the logic in `src/scripts/planner/*` stays.

- Header row:
  - Folio "Toolkit · P. 04" plus the sun tag **"Free · no account · saved on this device"** (visitor mode; in `/me` show the existing sync status instead).
  - Title "The Planner", with the date in italic serif.
  - Tabs renamed **"1 · Prioritize"** and **"2 · Block the day"**.
  - Handwriting select, Print, and a sun **"?"** button.
- Top-three strip in sun blocks; the empty slot is dashed ("Star a task to add it here").
- The matrix gets 3px ink borders and square corners. Tasks stay in the chosen handwriting font.
- The time-block view gets the same restyle (cobalt "now" line, sun blocks for done-able tasks, ink text). Keep all existing behaviour (drag, keyboard, buffer, live time line, done ✓).
- Print styles: check they still print cleanly (black on white; no cobalt fills).

**New: first-visit guide** (visitor planner only):
- Three steps, shown automatically the first time; afterwards only via the "?" button.
  1. **Write a task**: anchored to the "Do now" input. "Type into the box it belongs in and press Enter. Add ~45m for how long it takes."
  2. **Pick three**: anchored to the first task's ☆. "Star the three that matter today. They appear at the top."
  3. **Block the day**: anchored to the "2 · Block the day" tab. "Switch here and drag your starred tasks onto the timeline."
- The card is cobalt with white text, a sun "Next →" button, "Skip", step dots and an arrow pointing at the anchor.
- The page behind is dimmed, and the anchored element is lifted above the dim with a cobalt ring.
- Behaviour:
  - Store `mindtrail.planner.guide.v1 = "done"` in localStorage on finish or skip.
  - Use a `role="dialog"` with a label "Quick guide, step N of 3"; move focus to it; Esc = Skip; keep keyboard focus inside; return focus to the "?" button afterwards.
  - Reposition on resize. On phones the card docks to the bottom of the screen.
  - Don't show it in print, and don't show it in `/me`.
- Test it: the first visit shows it; Skip, Next and Esc work; it doesn't reappear after reload; "?" replays it.

### 5.8 Expeditions — `src/pages/expeditions/index.astro` (+ `[slug].astro`) → `reference/expeditions.html`
- Folio "Field log · Expeditions"; title "Field log"; deck.
- **How it works**: Body / Brain / Build tiles (mint / pink / sun), then a 3-step row (Pick · Practise · Log weekly).
- "Every day I showed up · <year>": the `YearGrid` with real public data, season labels and a numeric legend.
- "In progress" (the count only, never names) and "Finished and shared" (published cards, or the dashed empty state with an RSS link).
- The published expedition page `[slug]` uses the article pattern: folio, headline, deck, grid, weekly logs as dated entries, and the review as an editor's note.

### 5.9 About — `src/pages/about.astro` → `reference/about.html`
- "Editor's letter · P. 36"; headline "Notes, not lectures"; the existing About text, unchanged apart from the drop cap; the Caveat signature; the office photo with caption.
- Then "What you'll find here": **Use** (Planner, free) · **Read** (Features) · **Follow** (Workshop & Field log) tiles, and links to GitHub, LinkedIn and RSS.

### 5.10 Other pages
- **404** ("Off the trail"): ink page, a big "404", the existing image in a sticker frame, and links to Contents and the planner.
- **`/now`:** stays unlinked and noindex; restyle with the tokens only.
- **`/me/*`** (owner): apply the tokens, fonts and square shapes. Keep the layouts and functionality.

## 6. Assets: reuse from the repo

| Reference image | Repo file |
|---|---|
| `glacier.jpg` | `src/assets/covers/senior-before-the-title-card.webp` (and `-cover.webp`) |
| `astronaut.webp` | `src/assets/astronaut-trail.webp` |
| `office.jpg` | `src/assets/about-astronaut-office.jpg` |
| `planner.png` | `src/assets/projects/planner.png`. **Retake it** after the planner restyle so the screenshot matches the new look. |
| `town.png`, `town-closeup.png` | `src/assets/focus/town-overview.png`, `town-closeup.png` |
| `priority-matrix.png` | `public/images/priority-matrix.png` |

- **Logo mark**: keep the shape from `components/Logo.astro` / `public/favicon.svg`. Recolour it to a cobalt rounded square, a sun trail and a pink dot. Update the favicon, apple-touch-icon and social share card to match.
- Use `astro:assets` `<Image>`/`<Picture>` with width and height, lazy-loading everything except the home cover astronaut and article covers.

## 7. Phases

1. **Foundation**: tokens, self-hosted fonts, `Header` (desktop and phone "Contents" overlay), `Footer`, `BackCover`, `Folio`, base typography; remove old theme variables. Nav changes (§4, §5.3).
2. **Home**, desktop and phone.
3. **Features**: Notes, category pages, article layout (including the Toolkit callout plugin).
4. **Workshop**: Projects index and the planner project page.
5. **Toolkit**: planner chrome restyle and the first-visit guide.
6. **Field log, Editor and the rest**: Expeditions (index and slug), About, 404, `/now`, `/me` restyle, favicon and share card.
7. **QA** (see below).

## 8. Acceptance checks

- [ ] Playwright screenshots of every public page at **390, 430, 768, 1024 and 1440px**, compared side by side with `screenshots/`. List any intentional differences.
- [ ] Home at 1440 and 390: within the first screen a visitor sees the masthead, the cover story and the **Free planner** sticker. The promise bar and Contents follow immediately.
- [ ] No horizontal scrolling at 390px. No overlapping text on the phone cover.
- [ ] Every link in Contents, cover lines and tiles goes to a real page. No empty trail is linked as if it had content.
- [ ] No "Mindtrail" without "The" anywhere in the UI, titles, meta tags or RSS.
- [ ] No leftover old-theme colours or fonts (`grep` for `#E9E6E0`, `#F59E0B`, `#B45309`, `Anton`).
- [ ] Planner: every existing test passes, the guide tests pass, and print preview works for "My plan" and "Blank sheets".
- [ ] Expeditions and `/me` still work end to end (existing tests pass).
- [ ] Lighthouse on Home and the Article: Accessibility ≥ 95, CLS < 0.05.
- [ ] `npm run build` passes, the link check over `dist/` passes, and the CSP still allows only self-hosted fonts.
- [ ] `git diff --stat main`: the Focus Worldbuilder page body is unchanged apart from header and footer.
- [ ] Stop before merging. Show the owner the screenshots and the diff summary.
