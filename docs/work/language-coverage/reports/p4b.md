---
status: done
---
PHASE p4b — done

SHIPPED: `test/conformance/combinations/equivalences/`, one file per spec rule, each banner citing
the bug-history pattern it targets; about 145 sets, about 400 members, every one in quick (the
equivalence generation isn't sampled) and in slow's sweep subjects.
- `spellings.ts` (new, beside the engine): sets generated from one body and its spellings, so the
  copies a set compares can't drift. `spelledSet` writes one function per head spelling.
  `instantiationSet` writes a generic function and its instance and calls it inferred, given and
  instantiated; `notInferred` states why a set can't infer: each reason was checked once, by
  forcing the call, when written; no test re-checks it, so a checker that later infers there leaves
  the set without its inferred member silently (review r43 nit). Functions are named for their set, so no two sets' functions meet.
- `instantiations.ts`, §8.1, every form of the checker's `Type` union, generic ≡ instantiated:
  primitive, nominal (struct, enum), anonymous struct, tuple, function, type parameter, `any`,
  literal, union (collapsed, optional, nested optional), meet, difference, associated type,
  `S["x"]`, `keyof(S)`, mapped, type `match`, recursive. The inference variable is every `inferred`
  member, the recursive form's included. The error type and a misfit are checked sets.
- `instantiation-edges.ts`, §8.1, where the instance decides (P9, with P2 and P6): a merged literal,
  decided tests, or-patterns, loop items, widened items, `==`, codecs, defaults, shape writes,
  `S[K]` key parameters, union witnesses, field loops, a type `match` distributing over a union,
  optional mapped types, `Never`, closures, exhaustiveness, tuple patterns, generic defaults.
- `conditions.ts`, §8.5: every condition spelling (`extends` / `:` / `<T: extends>`, `within`,
  `and` / `&`, `or` / `|`, `<T: in>`, `T: _`, shape bounds, `case _ extends`), with refusals alike;
  `in`, union conditions, a shape with a trait, and union fill (`T | Thunk<T>`).
- `calls.ts`, §6: methods, getters (B88), literal receivers (B182), named arguments, parameter,
  field and variant defaults, rest parameters, every trailing form and the nested short form, local
  `fn` against a capturing lambda (B89), `T(x)` / `T.from(x)`, qualified calls, overloads however the
  argument is produced (B187, B236). Checked: method reads (B22), `_ =` / `const` / statement
  (B196), getter results, missing overloads, rest items, trailing forms, conversions.
- `operators.ts`, §10.2 and §10.4: operator functions, every compound operator, compound through
  `->` and a struct key, `op_index` / `op_setIndex`, `op_compare`, `??`, optional chains, `x?->f`.
- `values.ts`, §3 and §5: field shorthand, a positional field, indented values, a field's block,
  keyed reads, shared reads (`->`, `(*r).n`, `(*r)["n"]`), durations in every unit, templates,
  updated copies, annotation short forms.
- `control.ts`, §10.1 and §11: a one-line body, `if` / match / early return, comprehensions.
- `type-forms.ts`, §4, §5.2 and §8.3:
  - `T?` / `T | None` / `Optional<T>`, `fn(A) -> R` / `Fn<…>`, and an alias, each with refusals;
  - each type form against its plain type, under one body of reads, writes, `==`, patterns, field
    loops, codecs and overload choice;
  - a difference's reads and codec;
  - a union of structs read per member and narrowed by each test.
- `literals.ts` (P7): literal typing from 8 expectation sites, sibling order, optionals, inference
  and spreads, with refusals. `conversions.ts`: values seen as a wider type from each site.
  `coherence.ts`: §8.2's own examples.
- QA added `spelled-types.ts`: async function types, one-element tuples, `@AliasFor`.

DEVIATED: with the lead's approval (msg #99947), P2's `forms.ts` is gone. Each of its sets moved
to the file of its rule: `calls.ts`, `operators.ts`, `values.ts`, `control.ts` and `type-forms.ts`.
`shape.test.ts` now floors the whole generation at 100 sets of two spellings or more, and
`runner.test.ts` reads `calls.ts`'s first sets. The engine (`equivalences.ts`, `generators.ts`,
`generated.ts`) is untouched.

PLAN IMPACT:
- A new equivalence set is `spelledSet` / `instantiationSet` from `../spellings.ts` where its members
  differ by a head, and goes in the file of its spec rule.
- Combined modules dedupe declarations by exact text, so a name declared two ways in two files
  breaks whichever 50-run chunk holds both. P4b's sets declare apart and import `/std/json` by one
  line (`json.Encodable`, `@json.JsonName`). P4a's files need the same (debt filed).
- Quick cost: `combinations.test.ts` and its neighbours grew from 432 to 576 tests, about 3 s of
  quick CPU.

DEFERRED: none

DEBT FILED:
- p4b: combined modules break on one name declared two ways across generator files; a
  `shape.test.ts` check of one text per name would catch it when written.
- review (r43): equivalences are never sampled in quick, against design §4/§7; and the 50-run
  chunking makes a collision surface or hide as unrelated sets are added.

BUGS FILED: none. Every member of every set agreed with its set and with the spec's value. Where
a first draft disagreed, the cause was the set, never the toolchain, each against the spec:
- `exactly` on a binder is refused (5832);
- only literal unions and `T?` are Encodable (§17.4);
- a declared struct met with braces is `Never` (§8.5);
- a getter's value called is 5506, and a method read is 5504;
- a generic body's unreduced type `match` has no `toString`;
- an array literal's items agree on no type without one expected (5301).
No set reproduces the open B170, B176, B185, B236, B243 or B262 as filed.

QA: r44 on 778ab1db6: "VERDICT: pass. I ran `combinations.test.ts`, `shape.test.ts` and
`runner.test.ts` in the quick tier: 577 passed. The three slow-tier combination sweeps passed 1644
tests. Typecheck and biome on `test/conformance/combinations` are clean. VIOLATIONS none. E2E TESTS
ADDED `equivalences/spelled-types.ts`: the async function type three ways (§6.4), a one-element
tuple against its element (§4.5), `@AliasFor` by label, position and value, with 5916's refusals
(§5.5)." Recheck on 8c27ef778: "VERDICT: pass (re-recorded). The one gap I reported before is
still open: no test guards that every `Type` kind stays in a generic ≡ instantiated set."
REVIEW: r43 recheck (778ab1db6): "APPROVE". Nit: `notInferred` is a stored claim nothing
re-derives, so the report now says so.
r43 first round, "VERDICT: changes required": must-fix 1, one generator (`spelledSet`
local to one file, about 45 pairs copied by hand); 2, `verdicts.ts` by role and `forms.ts`'s sets
in other categories' homes; 3, two sets for §6.4. Correctness: 1, `instanceRecursive` labelled
inferred but given; 2, a probe alike in both members; 3, durations missing `h` and `d`; 4,
shorthands with no set (`x->count +=`, `x?->f`, keyed compound, nested short form, one-line body);
5, multi-probe members unstated. All fixed in the recheck commit.

RISK:
- Every equivalence run is in quick, at 15–20 ms each.
- No test holds every `Type` kind to a generic ≡ instantiated set (QA's gap). A new kind added to
  the checker escapes the sets until one is written by hand. `Type` is a TS union with no runtime
  list of its kinds.
