---
status: done
---
PHASE p4b — done

SHIPPED: 13 equivalence files in `test/conformance/combinations/equivalences/`, beside P2's
`forms.ts`: about 110 run sets and checked sets, close to 300 members, every one in quick (the
equivalence generation is not sampled) and in slow's sweep subjects.
- **Generic ≡ instantiated, every form of the checker's `Type` union** (`instantiations.ts`):
  primitive, nominal (struct and enum), anonymous struct, tuple, function, type parameter, `any`,
  literal, union (collapsed, optional, nested optional), meet, difference, associated type,
  `S["x"]`, `keyof`, mapped, type `match`, recursive. The inference variable is every `inferred`
  member, and the error type is a checked set (`instanceErrorType`).
- **Where generic bodies and instances parted** (P9: `instantiation-edges.ts`,
  `intersections.ts`, `condition-members.ts`):
  - a literal merged into its base, a test or an or-pattern the argument decides, loop items,
    items widened, `==`, codecs, defaults and writes through a shape, union witnesses and field
    loops;
  - a type `match` distributing over a union, a key parameter `S[K]`, an optional mapped type,
    `Never`, closures carrying generic values, exhaustiveness at the instance, tuple patterns and
    generic defaults;
  - `in`, union conditions, a shape with a trait, and union fill (`T | Thunk<T>`).
- **Every spec-defined shorthand** (`shorthands.ts`, with `forms.ts`'s field shorthand, templates,
  trailing lambdas, operators, compound assignment, defaults and updated copies):
  - `T?` / `T | None` / `Optional<T>`; `fn(A) -> R` / `Fn<…>`, sendable ones included;
  - every compound operator; index reads and writes against `op_index` / `op_setIndex`;
  - indented values; a nested struct field's block; a positional single field; rest parameters;
    durations; the short trailing form; `T(x)` / `T.from(x)`;
  - local `fn` against a `const` lambda; keyed field reads; qualified calls; variant defaults;
    shared reads (`->`, `(*r).n`, `(*r)["n"]`); annotation short forms (`@json.JsonName{"…"}`).
- **Condition spellings** (`conditions.ts`, §8.5's list): `extends` / `:` / `<T: extends>`, `within`,
  `and` / `&`, `or` / `|`, `<T: in>` / `<T in>`, `T: _`, a shape bound, `case _ extends`, with
  checked sets refusing alike.
- **Call spellings** (`calls.ts`, P4's examples): getter against call (B88), literal receivers
  (B182), overload by tuple or scalar however produced (B187, B236), a local `fn` against a lambda
  (B89), comparison operators against `op_compare`, and checked sets for getter results, method
  reads (B22), `_ =` / `const` / statement (B196) and a missing overload.
- **Literal × expected type × overload** (P7, `literals.ts`): an int literal as `Float` and a
  string as a union member from 8 expectation sites, sibling order, literals into optionals and
  inference, spreads beside literals, with checked sets.
- **Type forms × consumers** (P2/P6, `type-forms.ts`, `consumers.ts`, `conversions.ts`,
  `coherence.ts`):
  - a meet, a difference, `S["x"]`, keys, a mapped type, a type `match`, `any` and a recursive
    alias, each with one body of reads, writes, `==`, patterns, field loops, codecs and overload
    choice;
  - differences and unions of structs against narrowing; optional chains; `any`;
  - wider arrays, maps, tuples, generic structs and declared → anonymous structs from each site;
  - §8.2's coherence examples (`json.parse<T?>`, union witnesses, the narrower union, a member's
    own, through `any`).
- **Checked verdicts across spellings** (`verdicts.ts`).

DEVIATED: none

PLAN IMPACT:
- Declarations are deduped by exact text in combined modules, so names must be unique across
  every generator file, and a std module must be imported by one identical line. p4b's sets follow
  this. P4a's and later files need the same (debt filed).
- Quick cost: `combinations.test.ts` grew from 432 to 543 tests, 24 s to 27 s wall at load ~60.

DEFERRED: none

DEBT FILED: `debts.md`: combined modules break on one name declared two ways across generator
files; a `shape.test.ts` check would catch it (P2's engine, the lead's call).

BUGS FILED: none. Every member of every set agreed with its set and with the spec's value. Where
a first draft disagreed, the cause was the set, never the toolchain, each against the spec:
- `exactly` on a binder is refused (5832);
- only literal unions and `T?` are Encodable, so `String | Bool` is not (§17.4);
- a declared struct met with braces is `Never` (§8.5);
- a getter's value called is 5506;
- a method read is 5504;
- a generic body's unreduced type `match` has no `toString`.
The open B170, B176, B185, B236, B243 and B262 were not re-found: no set reproduces them as filed.

QA: (pending)
REVIEW: (pending)

RISK: equivalence runs are all in quick. Their 15–20 ms each are about 3 s of quick CPU.
