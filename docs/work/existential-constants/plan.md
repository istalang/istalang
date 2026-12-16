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
constants, the `--const` export's `held` map, boundary.md, definition.md "Names", the reuse rule,
and tests. Commits structural first: the constants prune (no behavior change, sweep and
`lowering-order.test.ts` green), then checker → lowering → export.

Acceptance criteria:
1. `const home = Card<Did>{…, children: [Stat{…}, Respond<Did>{…}]}` compiles (no 5026), and a
   program that reads it calls each child's trait method with the result a run-time-built
   value gives, on every backend path the conformance suite runs (conformance tests under §5.1).
2. An annotation field given an `any` value fails with the annotation diagnostic.
3. Conversions build the held form as the run does, each checked at run time and in the export's
   `held` type: an `any` constant into another `any`; a union constant into `any`;
   `Array<any(A)>` into `Array<any(B)>` part by part; a literal held as its base (`==`, a downcast
   to `String`, `held[ptr].type` is `String`).
4. Lowering's Definition holding `any` constants is identical however lowering orders its entries
   (`lowering-order.test.ts` case where the `any` type grows after the constant is first read); both
   lowering's and the optimized Definition hold no unreferenced constant.
5. `--const home` writes `value` as the codecs' JSON with no tag, `held` with one `{type, schema}`
   per `any` part at its pointer, those types in `types.write`, and `{}` for the `any` part in the
   root schema; a held type no codec writes fails the build where written.
6. `npm run verify` passes.
