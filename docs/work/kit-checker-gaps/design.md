---
description: final state of kit-checker-gaps — the rules each checker fix establishes, per phase, with the research each rests on — read when implementing or examining the task
status: active
last_updated: 2026-12-18
---
# kit-checker-gaps · design

Research files: `5182` = `research/forwarded-closure-5182.md`, `5026` =
`research/static-field-default-5026.md`, `D` = `research/diagnostics-d1-d2.md`. "Root-cause first"
marks an item the research only observed: its phase finds the cause before changing code, and
raises a cause that doesn't fit the rule below to the lead.

One file per phase, each read only by its phase and examiners; `design/shared-roots.md` holds what
every wave-2 phase builds on.

- `design/p1a-escape-words.md`: Escape words (P1a, `checker/rules/words`, lifetimes)
- `design/p1b-constants.md`: Constants (P1b, `checker/rules/computation`)
- `design/p1d-any-types.md`: Any types (P1d, `checker/types`, `noted-checks`)
- `design/shared-roots.md`: Wave 2 · shared roots
- `design/p2a-lifetimes.md`: Lifetimes through joins and cycles (P2a, `checker/rules/lifetimes`)
- `design/p2b-inference.md`: Inference order and settling (P2b, `checker/types/inference`, `wiring/body/scopes`)
- `design/p2c-agreeing-values.md`: Agreeing values and literals (P2c, `checker/constructs/agreement`, `types/fitting`, `types/parts`)
- `design/p2d-type-match.md`: Type match and conditions (P2d, `checker/types/algebra`, `resolution/type-matches`, patterns)
- `design/p2f-visible-copies.md`: Visible copies (P2f, `checker/rules/copies`, lifetimes summaries, `runtime/run/holders`)
- `design/p2g-crash-mode.md`: Crash-mode re-runs (P2g, `runtime/run`, `runtime/host/instances`, `runtime/testing`)
- `design/p2h-async-traces.md`: Async traces (P2h, `runtime/run/compiled/traces.ts`, `codegen/program-debug.ts`, §12)
- `design/p2i-std-modules.md`: Std modules (P2i, `src/stdlib`, `definition/formats/codec.ts`, §19.2–19.3)
- `design/p2j-result-value.md`: Taking a Result's value (P2j, `checker/constructs`, prelude, checker inputs, §10.4, §12, §18)
- `design/p2l-ista-apps.md`: Ista-apps reports (P2l, `checker/rules/reach`, `/std/runtime` job serving, codegen start keys)
- `design/p2k-callee-closure.md`: Callee closure (P2k, `checker/rules/reach`, `noted-checks`, `rules/lifetimes`)
