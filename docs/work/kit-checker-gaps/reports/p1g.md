---
status: done
---
PHASE p1g — done
SHIPPED:      B400: every park of an entry on its frame record jumps to one case that saves the
              registers (codegen/control/jumping.ts), so code grows with parks + registers, not their
              product. The 600-await repro was 27.5 MB of JS and aborted Node 26 arm64
              (`is_int26`); it now runs and prints 600 (parking.test.ts, parking.slow.test.ts).
              B263: validation refuses a shared entry named with no dictionary, in code
              (`Operands.entries`), a table's instance reference (`Held.entry`), or a constant
              closure; definition.md lists it.
              B142: a Segment carries a `spelling()`. It is the holder's spelling plus a hash of the
              segment's header text, from one home (parser/segment-texts.ts) that reuse also
              compares, and is set once the parse ends (`SegmentPlaces.seal`). keys.ts `placed`
              spells by it, so ties no longer fall back to identity numbering (keys.test.ts: overloads,
              f/g, trait members). The reuse sweep checks that reused segments spell as a fresh parse.
              Tracker rows B142, B263, B400 deleted.
DEVIATED:     B142 follows lead option (a). The segment's spelling is held in a per-segment cell
              that the parse fills when it ends; reading it earlier throws. This is the reviewer's
              form of "derive on demand, memo keyed by the segment": the Segment object itself never
              changes and holds no parser state. No conformance cases: none of the three is .ista-level.
              Each has a test at the level of the bug, red on the base.
PLAN IMPACT:  `Segment` gains `spelling()`; a hand-made segment in a test uses tree.test-kit
              `handMadeSpan`. `Operands.functions` is renamed `Operands.entries`.
DEFERRED:     none
DEBT FILED:   - (p1g, found) Compiling a function of thousands of registers is slow: B400's
                600-await expression spends ~5 s in register liveness and ~5 s in GC (~19 s for
                `ista run`; its slow test takes 45 s under load, long limit).
QA:           lodu (r28): "VERDICT: pass — VIOLATIONS none. E2E TESTS ADDED: keys.segments.test.ts
              … fails against the old `segment.kind` key (3 of 3 cases failed, and so did the existing
              keys.test.ts) … UNCOVERED: `npm run typecheck` fails in this worktree with Cannot find
              module 'covertable' … The 'unshared entry named with a dictionary' direction in B263's
              row was already caught by the existing closure and dictionary checks. ROOT CAUSES none."
              Recheck after review fixes: approve. Its test is merged into keys.test.ts with the
              overloads case.
REVIEW:       gami (r27), round 1: "changes required — 1. dry: a header segment's text from the start
              of its line is worked out in two places with different end rules … give it one home
              both read; #ends goes too. 2. the Segment.spelling closure holds the whole
              SegmentPlaces … compute every segment's spelling into a string when the parse ends,
              throw if read before. 3. codeIssues reads every operands.functions as 'named with no
              dictionary' … check the instance operand kind or document the invariant. Nits:
              sharedEntriesOf computed twice; definition.md § Validation." Round 2: "approve. (1) DRY
              fixed: segment-texts.ts is the one home of header text … (2) Segments hold only a
              string sealed after parse, throw before … (3) Operands.entries names the meaning; shared
              computed once; definition.md updated. Note: seal leaves segments spellingsOf misses
              unspelled, so reading one throws; the reuse sweep … guards it."
RISK:         A segment that spellingsOf misses throws when its spelling is read; the reuse sweep
              reads every node's segment over corpus edits. The combinations suites can't run here
              (`covertable` missing from node_modules), so they weren't run.

## Reopen (task-branch verify)

- compile.test.ts "one module diagnosed alone" (06, 07). Cause: B142's `Segment.spelling` was a
  closure. Diagnostic 5180 carries anchored spans, segments included, in its arguments, so two parses
  of one text gave unequal segments under `toEqual`, though both printed alike. Fix (540cd69cd):
  `spelling` is a string property, a getter that throws before the parse ends. Segments from
  parses of one text now compare equal.
- golden emitted "callers". Its diff is B400's intended shape: the park jumps to `pc = 100`, and
  one `case 100` saves the registers. Re-recorded with `-u` (770bc6b4d); that is the only change.
- verify after the fixes: two failure groups, neither from p1g.
  - examples.slow FormBuilder `tsc` (2): an empty `node_modules` in this worktree hid the main
    checkout's `typescript`. Environment only; removed.
  - revisions.slow "checks only the body edited in std time/time.test.ista" (both routes): an edit
    inside `suite()` also rechecks `arithmetic()`. It fails on main too, and implements-clause
    debts.md records it ("fails at 9b2ccdf16"). Bisected: passes at 5d5dd117c (p1c), fails at
    ee05e0330 (the p1b merge). This is p1b's regression, not p1g's.

## Reopen (wave-1 merge review, finding 3)

- Holds. `seal` left a segment that `spellingsOf` misses unspelled, so the getter threw far from the
  cause, with a message wrong for that case. The two phases are load-bearing: a header's text, and
  so its spelling, is known only once its parse ends (an ordinal or a start offset at construction
  is not stable under a reuse). Fix (this commit): `seal` refuses, at the parse that made it, any
  segment it can't spell, so every segment of a finished tree is spelled and only a read during its
  own parse can throw. The banner says so. Stale `docs/reuse/syntax-and-trees.md` line: now
  `Segment.spelling`, a property given as its parse ends.
- Review correctness 2 (one header text written twice under one holder spells alike) is left as
  is. An ordinal among runs of one text broke reuse consistency: after a duplicated line, a reused
  segment keeps an ordinal that a fresh parse assigns differently (the reuse sweep failed on
  traits.ista and invalid-mark-heads.ista). Recorded as rejected in segment-texts.ts's banner.
- Ran: parser, syntax, keys, compile.test and the reuse sweep (1520), plus the check-totality and
  editor-corpus-3 sweeps (1161). All pass.
