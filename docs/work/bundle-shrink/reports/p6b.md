---
status: done
---
PHASE p6b — done
SHIPPED:      Tables baked into the JS; the run reads run tables alone. Definition format v14.
              - Code holds constants (literals, composites as `k<i>` made and shared once), dictionaries (`D`, `I`), each extern's signature (`rt.native(i, signature)`), `rebound`'s register type, and plain entries' arities (`arities`, calling-convention.ts `plainArityOf`). `Dictionaries` folded into `Instances`.
              - Run tables (definition/tables/run-tables.ts, `runTablesOf`, memoized): modules by id, types, starts with their arity, purpose, and per function its module/body/wrapping/key, plus a `frame` (registers, instructions…) only for entries that start an execution. A built module embeds them (`istalang-run-tables` v1, hash + base64); a host deploying a Definition runs the same projection (`keyedTablesOf`).
              - Q223 closed: one optional `ProgramDebug` kept with the code (codegen/program-debug.ts): line → frame, names, offsets, body starts, line starts. Release = no debug, and the same tables and hash as debug. In the IR, names, spans, line starts and keys are required again; instruction spans moved to a per-entry `spans` array, which validation holds to the instruction count. `release.ts`/`releaseDefinition`, `externNameOf` and `embeddedDefinition` are deleted.
              - Validation refuses a start that runs no code entry.
              - Docs: definition.md (v14, Run tables replaces Release builds), codegen.md, runtime.md, architecture.md, reuse docs; tracker Q223 removed.
              Bench (supplierForm), against P6a:
              - release module of the start alone: 634,521 B, brotli 81,114 B (P6a: 1,434,455 B / 193,517 B; −56% raw, −58% brotli)
              - built module (debug): 2,101,180 B, brotli 183,468 B (P6a: 4,033,066 / 437,649)
              - change p50: 0.789 ms (P6a 0.757)
DEVIATED:     - Arities are the code's statement: an `arities` literal array returned beside `entries`, not a Definition table. This is the reviewer's root fix, replacing reflection on `fn.length` and swc `keep_fargs`. A start's arity stays in the run tables, since a host is refused before any code runs.
              - Moves for cohesion: `register` → codegen/literal.ts, run-tables.ts under definition/tables/ (listed as a contract in tsm.json), `span` schema → tables/functions.ts. The functions.ts export limit was raised from 12 to 14 for the extern-signature contract.
PLAN IMPACT:  - Definition is v14. Whoever merges after this takes v15. The run-tables format is a new versioned format (v1), and a change of run tables bumps it.
              - The runtime takes `RunTables` (`Run.tables`, `WorldProgram.tables`), never a Definition. `CompiledProgram { instantiate, debug? }`; the instantiator returns `{ site, entries, arities }`.
              - New slot kinds still go through folding/operands.ts foldables and DictionaryItem. Codegen's `dictionaryTableLines` maps each item kind to its literal.
DEFERRED:     none
DEBT FILED:   Q225 (by reviewer): a built module's hash is its run tables' and a deployed Definition's is the Definition's. Today the paths don't meet: a built module runs only through startLive's memory store. Left for the lead.
QA:           zamile: "VERDICT: pass (verdict recorded: `herd verdict p6b approve`) VIOLATIONS None." Added e2e src/live/built-tables.test.ts (debug and release give the same 19-item result over composite constants, NaN/±Infinity/-0, U+2028, shared generics' dictionary slots, a plain entry with unused parameters called directly and as a value, an extern with a default). Uncovered: "the emitted code now returns an `arities: [...]` array for plain entries … the run tables still keep each start's arity. I read 'no arity or signature table' as the Definition tables"; bench payload vs P6a (now in this report); durable restore through a built module (LiveStart exposes no crashEveryAwait).
REVIEW:       ripova, round 1: "VERDICT: changes required". Must-fix: (1) arity by JS reflection plus `frame` punned as "plain function" → the code states arities; (2) frame lookup spelled three times → one `frameOf`. Correctness: `arityOf` default 0 → unreachable; two name fallbacks → `Traces.nameOf(index, fallback)`. Debt Q225.
              Round 2: "p6b re-review (ec88fc17c): APPROVE. Q1, Q2 and C1–C3 are fixed as described." Nit: instructionLocation's module -1 → unreachable (fixed, 67dc574ce).
RISK:         Snapshot restore of a built (release) module isn't e2e-tested. A host re-minifying a module is now harmless to arities.
