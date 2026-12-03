---
name: language-issues-in-text
description: language design questions go to the human as explained text with examples, never as AskUserQuestion pickers; probes include a must-fail case
metadata:
  type: feedback
---

Explain language design issues (semantics, spec changes, variance, lifetimes rules) in a text message
with real explanation and examples — what is today, what changes, consequences — and let the human
answer in words. Don't use the AskUserQuestion tool for them, and don't squeeze them into a 3-line
option list.

Before stating how the language behaves today, probe it with a program that includes a case which
must fail; a probe printing nothing proves nothing.

**Why:** 2026-12-02, exit-outcomes: I asked about mark variance through a picker, built 3b work
before the human understood it, then "corrected" myself from an empty-output probe and was wrong.
The human: "this needs more thought than a simple 3-line explanation/question", "stop using the qa
toolcall, explain such language issues in text messages with more explanation and examples", and
"pause until I approve".

**How to apply:** no implementation of a language change before explicit approval of it; a
design-level doubt from the human means research + a written explanation, not options. Related:
[[surface-spec-simplifications]], [[least-surprise]].
