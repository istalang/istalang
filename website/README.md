---
description: how istalang.com is built and how to write a page of its docs (front-matter, checked examples, setups, quoted programs) — read before adding or editing a docs page, a landing section or a program the site shows
owner: tech-lead
status: active
applies_to: website
last_verified: 2026-12-22
last_updated: 2026-12-22
tags: [website, docs, authoring]
---

# istalang.com

The landing page and the docs, built with Astro and Starlight to static files in `dist/`.

- `npm run build` at the root first: the site loads the toolchain as the `ista` package, from its build.
- `npm run dev --workspace website` serves it while you write. A changed page, setup or program reloads.
- `npm run site` at the root builds it with every check: the programs, the templates, each page's examples, each link and anchor within the site. Links to other sites aren't opened: a build mustn't fail with somebody else's server.
- `wrangler deploy` in this folder puts `dist/` on Cloudflare. It isn't deployed before the package is on npm.

## Write a page

A page is a Markdown file in `src/content/docs/<section>/`. A new one also goes into `src/docs/page-list.ts`, which holds the order the docs teach in: put it where a reader of the pages before it is ready for it.

```md
---
title: Set a deadline
description: How a workflow stops waiting after a fixed time, with a timer beside what it waits for.
references:
  - docs/spec/15-concurrency/04-select.md
next:
  - how-to/reminders
---
```

- **How to write it** is in `WRITING.md`: what a page answers, its length, its prose, and how to name the language.
- **`references`** are the files the page is written from, for whoever rewrites it. The site ends a page with where to go next, by title and description, so the text never lists that. In the sections read in order it starts with the page after this one; **`next`** are the slugs of up to three others, none of an earlier page.
- **`description` is the page's answer.** It stands under the title, in search and in `llms.txt`, so the text doesn't repeat it.
- **Remove `stub: true`** when you write a page. It keeps a page out of `llms.txt` and says so on it.
- **Plain Markdown only,** no MDX: each page is also served as Markdown, and a component would be missing there.
- **Headings start at `##`.** In a tutorial each `##` is a numbered step.
- **Link by path,** `/how-to/reminders/`, with the last slash.
- **A rule that surprises** goes in a note where it bites: `:::caution[Watch out]`, closed by `:::`.

### Examples

Every `ista` fence is compiled. What its words mean is in `docs/reuse/documentation.md`; the ones a page needs:

| Fence | The code is |
| --- | --- |
| `ista` | a whole file |
| `ista statements` | lines inside an `ista async fn` (`statements live`: inside a live one) |
| `ista error 5025` | refused with that one code; the compiler's message is added below it for you |
| `ista title="leave.ista"` | shown under that name; `….test.ista` makes it a test file, which may import `testing` |

An example sees what the page's earlier `ista` examples declare and import; a later one of the same name replaces it, and is refused if that breaks an earlier example, so give it another name. `error` examples and test files give nothing on. What the page never shows goes in `<page>.setup.ista` beside it.

### Programs

A program worth running lives in `programs/<name>/`, a package with its own tests, which the suite runs. A page quotes it, never copies it:

```md
::program{file="approval/leave.ista" part="decide"}
```

`part` names lines between `# part: decide` and `# end` in the file, and a part may hold others (`//` in JavaScript). Without it the whole file is shown.

A program that its page builds goes to `builds/` in its folder. Git ignores it, and the program's test makes it.

## The rest

- `src/docs/`: how a page becomes what its readers get (`page-text.ts`), the std's pages (`std/`), the Markdown twins, and Starlight's replaced components.
- `src/landing/`: the landing, a folder per section with its styles and its moving parts. Its programs are in `programs/`. A moving part finds every line it will point at before it draws (`marksIn`), so a program edited past its words stops the build.
- `src/code-blocks/`: `ista` code coloured by the compiler, for both.
- The std's text is the std's own docstrings. Fix it there.
