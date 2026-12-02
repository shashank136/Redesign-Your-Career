# Adding a project

A project is one file. The /projects/ index, the home page strip and the project page all read from
`src/content/projects/`, so nothing else needs editing.

1. Copy `src/content/projects/_template.md` to `src/content/projects/<slug>.md`. The file name is the URL:
   `/projects/<slug>/`.
2. Fill in the front matter (every field is explained in the template) and write the page in the body. Put the
   cover image in `src/assets/projects/` and point `cover` at it.
   On /projects/ (the Workshop) a project is grouped under "Use it today" when its status is `live`, otherwise under
   "Follow the build"; set `audience: use|follow` to override. `free: true` adds the FREE sticker, `facts` is the short
   bullet list, and `images` holds extra pictures for the "follow the build" spread.
3. Leave `draft: true` until it is ready.
4. Set `draft: false`, commit and push. It appears on /projects/ and at `/projects/<slug>/`. The home page's Workshop spread shows the first project
   that isn't the planner.
5. To write about it, add `project: <slug>` to a note's front matter. The note then shows "Part of: <title>" and the
   project page lists it under "Notes on this project".

Order: lower `order` shows first; projects with the same `order` are sorted by `started`, newest first.

A project that needs a hand-built page (like Focus Worldbuilder) keeps its own file in `src/pages/projects/` and adds a
front-matter-only listing file here with `customPage: true`.
