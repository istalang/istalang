---
name: herd-issues-report
description: when herd misbehaves, write a full bug report in ~/Projects/dotfiles/docs/work/; check herd recorded a lead before `phase start`
metadata:
  type: feedback
---

When herd has issues or behaves unexpectedly, write a full report (what was run, what was expected, what happened, workaround, suggested fixes) in `/Users/arash/Projects/dotfiles/docs/work/` (front-matter as its other herd reports).

**Why:** the human, 2026-12-12, after `herd phase start` silently spawned fresh devs instead of forks: `herd task new` under a stale `HCOM_INSTANCE_NAME` had recorded `lead: null`.

**How to apply:** before `herd phase start`, check the task's state has a lead (`.git/herd/<task>.yaml`); if the shell's `HCOM_INSTANCE_NAME` is stale, every herd command needs `HCOM_INSTANCE_NAME=<me>`. Example report: `docs/work/herd-lead-not-recorded.md`.
