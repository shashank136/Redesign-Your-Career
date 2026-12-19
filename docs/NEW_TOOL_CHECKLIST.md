# Adding a free tool: checklist

Every tool in the Toolkit is set up the same way so it can be found in search. Do all of these before merging.

1. **Registry entry** in `src/data/tools.ts` (one object, added to `TOOLS` in folio order):
   `slug`, `href` (never change it once live), `name`, `page` (folio), `searchTitle`, `metaDescription`,
   `primaryKeyword`, `relatedKeywords`, `shortDescription`, `ogImage`, `category`, `image` + `alt` (the card),
   `whatItIs`, `howTo`, `example`, `faq`, `relatedTools`, `relatedArticles`.
   This alone puts the tool on `/tools/`, in the home Contents and "Also in the Toolkit", and marks Toolkit in the nav.
   - Title: `searchTitle` + " | The Mindtrail" is 60 characters or fewer, primary keyword first.
   - `metaDescription`: 155 characters or fewer, says "free" and "no sign-up".
   - `whatItIs`: 2-3 sentences; the first contains the primary keyword. Every related keyword appears somewhere in the guide.
2. **`<BaseLayout tool={X}>`** on the tool page: `ToolSEO` writes the title, description, canonical URL, Open Graph and
   Twitter tags, and the JSON-LD (WebApplication + FAQPage). Keep the tool's own `<h1>`.
3. **`<ToolGuide tool={X} />`** below the tool: what it is, how to use it, an example, the FAQ and related links.
   It is plain HTML; don't put any of it behind JavaScript.
4. **Share image**: 1200x630 PNG at the `ogImage` path under `public/images/og/`, in the site's style
   (kicker, primary keyword as the headline, one-line deck, "Free · no sign-up", the tool's picture).
5. **Example**: a real worked example (text + a screenshot in `src/assets/tools/`), not lorem ipsum.
6. **FAQ**: 4-6 questions people actually ask (is it free, is my data saved, can I print it / export it, how does it work).
   Answers must be true of the tool as built.
7. **Internal links**: link to the tool with keyword anchor text from related notes (`relatedArticles`), and add it to
   the other tools' `relatedTools`. Never "click here" or "open".
8. **Heavy scripts load lazily**: an engine, a model or a big library loads on first use, not on page load.
9. **Checks** (`npm run build && npm test` covers 1-4 and 7 in `src/lib/__tests__/tool-seo.test.ts`):
   - the page is in `dist/client/sitemap-0.xml` and has no `noindex`;
   - Lighthouse SEO is 100 on the preview (`npx lighthouse <url> --only-categories=seo`);
   - the JSON-LD passes Google's Rich Results Test (https://search.google.com/test/rich-results) on the preview URL;
   - the guide text reads fine with JavaScript turned off.
