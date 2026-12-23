---
title: Set up your coding agent
description: Give your agent the Ista skill, which ships with the package. It teaches the language in one short file, and tells the agent to check what it writes.
references:
  - package.json
  - website/src/pages/skill.md.ts
  - website/src/pages/references/[name].md.ts
  - website/src/docs/markdown-twins.ts
  - src/cli/commands/check.ts
  - website/src/content/docs/tools/compiler-errors.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
next:
  - start/quickstart
  - start/tour
  - tools/compiler-errors
---

Models have seen little Ista, so without help they write Python or TypeScript and guess. The skill corrects that. It is one file for daily work, with a few more that the agent opens when it needs them.

## Claude Code

Copy the skill from the installed package into your project:

```sh
mkdir -p .claude/skills
cp -R node_modules/istalang/skills/istalang .claude/skills/
```

Claude Code reads it by itself when a task involves Ista. Copy it again when you update the package, so the skill matches the compiler.

## Other agents

Tools that read skills from another folder take the same copy. For one that reads a single file of instructions, such as `AGENTS.md`, add these lines:

```md
Ista code is in `.ista` files. Before writing any, read
node_modules/istalang/skills/istalang/SKILL.md.

After each change run `npx ista check`, and fix what it reports.
Before you finish, run `npx ista fmt` and `npx ista test`.
```

An agent without access to your files can read the skill at `https://istalang.com/skill.md`. The files it names under `references/` are there too, such as `https://istalang.com/references/durability.md`.

## The docs, as plain text

| Address | What it has |
| --- | --- |
| [`/llms.txt`](https://istalang.com/llms.txt) | Every page of these docs, with the question it answers |
| [`/llms-full.txt`](https://istalang.com/llms-full.txt) | All of them in one file |
| any page with `.md` at its end | That page as Markdown, such as `/start/tour.md` |

## Let the compiler teach it

`ista check` is what makes an agent good at Ista. It reports every problem at once, each with its line, and says what to write instead:

```ista error 5025
fn close(id: String):
  chargeCard(id)
  archive(id)
```

Let your agent run it without asking you each time. It only reads your files.
