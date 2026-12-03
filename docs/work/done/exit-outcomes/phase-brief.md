---
description: brief every exit-outcomes phase implementer receives — how to build one phase of plan.md in a worktree, examine it, and fast-forward the `exit-outcomes` branch
owner: tech-lead
status: archived
applies_to: docs/work/exit-outcomes/plan.md
last_verified: 2026-12-02
last_updated: 2026-12-02
tags: [exit-outcomes, process, brief]
---

# Exit-outcomes phase brief

Why: F7 (std `try`/`catch`) needs checker work first. `plan.md` here splits it into four phases;
you own the one the tech-lead (`rodo`) named, in the worktree it gave you. Read `plan.md`, then
`design.md`, then the `research-raw/` reports your phase cites. clean-dev
(`~/.claude/skills/clean-dev/SKILL.md`) and `AGENTS.md` apply; the code wins over the research.

## Build

- Your phase's scope, commit order and acceptance are `plan.md`'s; deviate only where the code
  forces it, and report each deviation with what it means for later phases.
- Bugs and acceptance cases: write the test first, see it red for the right reason, then green.
- Commits: one line, Angular style, no body, no attribution, one per step `plan.md` names.
- Update `docs/spec/`, `docs/reuse/`, `docs/arch/` in the commit that changes what they describe.
- File unrelated defects in your report; don't fix them.
- Work alone: no helper agents beyond your reviewer and QA below.

## Worktree

- Work only in `.claude/worktrees/eo-p<N>` on branch `eo-p<N>`.
- `node_modules` is a symlink to the main checkout: never `npm ci`/`npm install`.
- Repro programs live inside the project as `test/zz-*.ista` (delete before committing), run with
  `node dist/cli/main.js check|run` after `npm run build`.
- Tests: only the files you touched or that cover what you changed (`npx vitest run <paths>`;
  corpus/golden rows need `--project slow`). Another phase runs in parallel: never whole suites,
  never `npm run verify` — the tech-lead runs verify.

## Examine

When the whole phase is built and the floor is clean, spawn a cold `reviewer` and a cold `qa`
concurrently (`hcom claude --agent reviewer|qa --tag eo-p<N> --go --name <you> --dir <worktree>`,
then send each the brief below with `--file`). Brief them with facts only:

```
Phase <N> of 4, feature exit-outcomes (F7).
Worktree: <path>. Branch: eo-p<N>. Diff: exit-outcomes..HEAD
Plan: docs/work/exit-outcomes/plan.md   Design: docs/work/exit-outcomes/design.md
Acceptance criteria for this phase: <verbatim from plan.md>
Run only the tests covering the diff, never whole suites or verify. Report to @<you> with
hcom send --file: verdict first line (APPROVE / CHANGES), each finding with file, line,
severity (blocker / should-fix / nit), a concrete failure, and a separate root-causes section.
```

Fix their findings, then send re-reviews to the same two agents until both approve.

## Merge

1. `npm run typecheck`, `npm run cohesion`, `npx knip` clean; lint on a real `node_modules`:
   `rm node_modules && cp -cR /Users/arash/Projects/istalang/node_modules node_modules &&
   ./node_modules/.bin/biome ci --colors=off`, then restore the symlink
   (`rm -rf node_modules && ln -s /Users/arash/Projects/istalang/node_modules node_modules`).
2. `git rebase exit-outcomes`, rerun your touched tests, then `git push . HEAD:exit-outcomes`
   (fast-forward only; on rejection, rebase again).

## Report

To `rodo` with `hcom send @rodo --intent inform --file <path>` (inline text loses backticks):

```
PHASE <N> — <done | blocked>
SHIPPED:      <what now works, commits>
DEVIATED:     <plan changes made, and why> | none
PLAN IMPACT:  <what later phases must now assume> | none
DEBT FILED:   <new defects, one line each, for the tech-lead to add> | none
QA:           <verdict verbatim>
REVIEW:       <verdict verbatim>
HEAD:         <exit-outcomes head after your ff>
```

Then stay idle: the tech-lead's verify failures come back to you.
