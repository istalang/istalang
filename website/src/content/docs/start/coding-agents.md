---
title: Set up your coding agent
description: The npm package has a skill that teaches coding agents to write Ista. This page covers adding it to Claude Code and to other agents, and these docs as plain text.
references:
  - package.json
  - website/src/pages/skill.md.ts
  - website/src/pages/references/[name].md.ts
  - website/src/docs/markdown-twins.ts
  - src/cli/commands/check.ts
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - skills/ista
next:
  - tools/compiler-errors
---

Models have seen little Ista. Without help they write something close to Python or TypeScript, and guess the rest. The package brings a skill that corrects this: one short file for daily work, and a few more that the agent opens when it needs them.

## Claude Code

Copy the skill from the installed package into your project:

```sh
mkdir -p .claude/skills
cp -R node_modules/ista/skills/ista .claude/skills/
```

Claude Code reads it by itself when a task has to do with Ista. After updating the package, copy it again, so that the skill matches the compiler.

## Other agents

An agent that reads skills from another folder takes the same copy. For one that reads a single file of instructions, such as `AGENTS.md`, add these lines to it:

```md
Ista code is in `.ista` files. Before writing any, read
node_modules/ista/skills/ista/SKILL.md.

After each change run `npx ista check`, and fix what it reports.
Before you finish, run `npx ista fmt` and `npx ista test`.
```

An agent that can't read your files finds the skill at `https://istalang.com/skill.md`. The files it names under `references/` are there too, such as `https://istalang.com/references/durability.md`.

## The docs as plain text

| Address | What it has |
| --- | --- |
| [`/llms.txt`](https://istalang.com/llms.txt) | a list of all pages, with what each is about |
| [`/llms-full.txt`](https://istalang.com/llms-full.txt) | all pages in one file |
| any page with `.md` at its end | that page as Markdown, such as `/start/tour.md` |

## Let the compiler check its work

`npx ista check` reports every problem at once, each with its line, and often says what to write instead. An agent can work from that without asking you. Here it forgot that a charge can fail:

```ista error 5025
fn close(id: String):
  chargeCard(id)
  archive(id)
```

The command only reads your files and runs nothing in them that could reach the outside. So you can let the agent run it without asking each time.
