---
description: plan of existential-constants — process and the single phase
status: active
last_updated: 2026-12-16
---
# existential-constants

Process: one phase, forked from the lead, with review and QA. The work is one chain (checker form →
lowering value → export), each step only testable once the one before exists, about 400 lines;
splitting buys only branch overhead. The merge review is skipped because the phase review sees the
whole merged diff. Final state: `design.md`. Research: `research/`.

## P1 · Any values in constants

Scope: everything in `design.md`: the spec (§5.1, §5.5, §17.3), the checker's `any` form, the
annotation refusal, lowering of `any` constants with the Definition holding only referenced
constants, the `--const` export's `concrete` map and `{}` schema for `any` parts, boundary.md,
the reuse rule, and tests.

Acceptance criteria:
1. `const home = Card<Did>{…, children: [Stat{…}, Respond<Did>{…}]}` compiles (no 5026), and a
   program that reads it calls each child's trait method with the result a run-time-built
   value gives, on every backend path the conformance suite runs (conformance tests under §5.1).
2. An annotation field given an `any` value fails with the annotation diagnostic.
3. A Definition holding `any` constants is identical however lowering orders its entries
   (`lowering-order.test.ts` case where the `any` type grows after the constant is first read), and
   holds no unreferenced constant.
4. `--const home` writes `value` as the codecs' JSON with no tag, `concrete` with one
   `{type, schema}` per `any` part at its pointer, those types in `types.write`, and `{}` for the
   `any` part in the root schema; a concrete type no codec writes fails the build where written.
5. `npm run verify` passes.
