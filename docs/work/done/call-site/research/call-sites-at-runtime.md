---
description: raw research — how calls are represented checker→IR→JS, whether a callee can learn its call site, call kinds, per-site injection; read before building runtime.callSite
status: active
applies_to: compiler/lowering, definition, codegen, runtime
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [call-site, research]
---

# Call sites at runtime (raw scout findings, opus Explore, tree at 61e4e578b)

Bottom line: no call instruction carries a site id today; a callee cannot learn its caller at runtime except by reading the JS stack (debug builds only, only while the caller frame is on the stack). Workable route: lowering injects a per-call-site constant, spelled from start+end of the span (`module:line:col` alone collides for chained calls).

## 1. Representation checker → JS
- Checker: `src/compiler/checker/surface/calls/call-sites.ts` `ResolvedSite = NodeOf<'Call'|'Binary'|'Unary'|'Assignment'|'Index'|'MemberAccess'>`; implicit calls tagged `ImplicitRole` (iterate, onAwait, compare, includes, length, item, rest, write, default, insert). `resolution/calls/call-records.ts` `CallRecords` site→`ResolvedCall` per pass; value calls in `CheckedBody.valueCalls`. `surface/flow/flow-ir.ts` `Operation = { site } & ({op:'call', call, role, arguments} | {op:'callValue', callee, arguments, spreads} …)` — semantics, no layout. `rules/flow/build/implicit-calls.ts` builds written+implicit calls through `emitCall(builder, call, role, at)`.
- Lowering: `src/compiler/lowering/flow/operations.ts` `called`/`calledValue` take `site.span` → `emitFunctionCall`/`emitCall`. `src/compiler/lowering/calls/emit-call.ts` is "the one place lowering writes a `call` instruction": `context.code.emit({ kind: 'call', span: call.span, dst, callee, arguments })`, span an `AnchoredSpan {segment, from, to}`. ~20 users: fitted-calls.ts, flow/places/parts.ts, flow/waits/prelude.ts, functions/built-entries.ts, functions/fits/*, synthesized/boundary/{host-externs,inbound,starts}.ts, synthesized/index.ts, values/members/holdings.ts. `functions/code/code-writer.ts` `spanIn` is the one place anchored→text Span.
- Definition: `src/definition/instructions/calls.ts` `call = defineInstruction('call', { dst, callee, arguments })`; callee instance operand or `{kind:'value', register}`; args value|handed|omitted|whenGiven. No span/site on the instruction. `src/definition/tables/functions.ts:86-87` `spans: z.array(span)` per instruction ({start,end} into the function's module). Site today = (entry, pc) → (module, entry.spans[pc]). No per-call-site table. `run-tables.ts` drops spans (definition.md "Run tables").
- Codegen: `src/codegen/instructions/calls.ts` `callLine`: `f<i>(args, cl)` code entry; `x<i>(args[, cl])` extern; `start(i, [args], cl)` async callee; `callValue0..3(f, …)` / `callValue(f, [args], [handed])` values. No site passed. `codegen/entry.ts`: one instruction per line, traces read lines.
- Traces: runtime, from JS stack + compile-time map. `codegen/program-debug.ts` `ProgramDebug { lines: (LineFrame|null)[], functions, lineStarts }`, `LineFrame = [entry, instruction, calling]`; `lineFrameOf` null for `wrapping`, `rebound`. `emit.ts` line 2 `const site = new Error();` calibrates. `runtime/run/compiled/traces.ts` `Traces`: `#running()` `wholeStack` → (entry, pc) → offset; `here()`, `callerHere()`, `panicOf()`; `callerTraceText` drops innermost prologue frame. `Error.trace`: prelude.ista:783 `trace: String = _trace()`, :1040 `extern fn _trace() -> String`, native `stdlib/prelude/natives.ts:38` `context.callerTrace()`. Release: no ProgramDebug → traces empty (codegen.md "Release builds"; spec §12, §17.3 "keeps no function names or source locations"). `waitingAt` → `instructionLocation` (`host/instances/waiting.ts:45`) needs debug too.

## 2. Callee learning its caller at runtime
- `runtime/run/objects/execution.ts` `Frame { function, parkedAt, registers, closure, decision, execution, stopping }`; `Execution` + given, awaiting, transients. No caller/site. Snapshots keep function index + park label.
- `runtime/natives/index.ts` `NativeContext`: name, resultType, signature, types, values, instance, version, now, changes, spend, trace, callerTrace + capabilities. No per-call site. Built once per extern (`externs.ts:124` `context ??= contextOf(...)`); only `current` ({passed, removed}) per call.
- runtime natives: id → context.instance; version → context.version; `_keyOf` → `context.starts.keyOf(f)` (`runtime/run/start-keys.ts`, unwraps `wrapping`); none know the caller.
- Only caller info: JS stack via Traces. Limits: release (no lines); async after await ("A frame on a frame record shows only from where it last resumed"); native caller (Run.callValue) → wrong frame; synthesized hops visible; whole-stack capture cost.
- Transients (`runtime/run/executions/transients.ts`) follow calls, not sites.

## 3. Call kinds
All source calls: flow-IR call/callValue → operations.ts → emit-call.ts → one `call` → `callLine`. Exceptions:
- Direct fn/method/static/trait-constrained: plain call to an entry.
- Operators, index, `T(x)`, getters: call to resolved fn; primitive operators (`primitiveOfExtern`, own.kind 'primitive') and `clone` inline, no call.
- Variant constructor with every field: in place, no call.
- `any` value call: `call.kind === 'dispatch'` → synthesized dispatch entry (`lowering/synthesized/trait-objects.ts` `dispatchEntry`, spans at `required.name.span`) → member fn. Two hops.
- Extern leaving out defaults: `tables.leavingOutIndex(instance)` entry → extern. Two hops.
- Widened fn value: `wrapping` entry (functions.ts:83); traces and keyOf see through.
- Values/closures/lambdas: `{kind:'value'}` → `callValue*` (`run/compiled/closure-calls.ts`) → `Run.callValue`.
- Async callee: same instruction; codegen `start(i, …)`, `Executions.start` runs to first park.
- Implicit (onAwait, `_wait`, `_caseResolver` in `lowering/flow/waits/prelude.ts`): same path, construct's span.
- No source call expression: start entries (`synthesized/boundary/starts.ts`), spawn/instance roots, natives calling closures (`run.ts:137,176,356` callValue), dispose entries, outcome encoders (`Run.callInstance`), remote context calls (`instances/remote-calls.ts`).
- Synthesized entry kinds: `lowering/entry-kinds.ts` (start, converting, wrapping, dispatch, anyConversion, anyField, constants…) — seam for transparency.

## 4. Per-site injection mechanisms
- Defaults computed by callee (§6.1; functions.ts:17 "Defaults are the callee's"); call passes `omitted`, prologue inlined per instance (`frame-variables.ts`). `fn f(s = callSite())` runs in callee.
- `Error.trace = _trace()` reaches caller at runtime by dropping prologue frame.
- Proposal 24 (context parameters, appended hidden args) archived "Not taken… keep `transient`"; notes: "context arguments are appended after the explicit ones", "A context value is a parameter: an async frame keeps it… survives awaits and commits".
- Per-site compile-time data existing: `@Waypoint` → `park.waypoint` (`definition/instructions/suspension.ts`; `lowering/flow/waits/prelude.ts:104-115`); tagged template texts as per-site constant array; rest arrays built at caller.
- Compile-time position text: `program-interface/description.ts:363` `locationIn` → `locationText(module, lineMapOf(tree.source).positionAt(spanIn(tree, at).start))`; lambda names `lambda@line:col` (`tables/instances/instance-keys.ts:81`), `${id}@${offset}` (`entry-keys.ts:57`).
- No #line feature, no callSite/caller intrinsic, no implicit-param mechanism.
- Interned constants: literal or `k<i>`, made once per run (`codegen/literal.ts`).

## 5. One source call ↔ many IR calls
- Generic instantiation: entry per instance (`lowering/tables/instances/index.ts`), lambdas too → N calls, same (module, span).
- Folding merges equal-shape instances with dictionaries (`lowering/tables/folding/index.ts`, `classes.ts`); (entry, pc) id unstable across fold; (module, span) stable; per-instance site constant would add a dictionary slot.
- Field loops unrolled/re-rolled (definition.md "Field loops"): N calls same span.
- Defaults inlined per instance prologue; struct field defaults in fields entry.
- Optimizer: no inlining; coalescing, compaction, dead code, releases, jumps (`compiler/optimizer/transformations/`); `code-edits.ts` `editedCode` keeps spans; optimizer before hashing → debug and release share one hash.
- Std lowering cached per process (`tables/std/std-lowering.ts`): std sites same in every program.
- `--start` builds renumber entries (proposal 27 l.81, 83): numeric ids not stable server vs browser; module+span text is.
- `module:line:col` (start only) not injective: `x.f().f()`, `f(a).f(b)`, `a + b + c` outer node starts at inner's offset. Need start+end or a dedicated anchor.
- Implicit calls of one construct share its span: `x[k] += v` (op_index, operator, op_setIndex); `for` (iterate, cursor).

## 6. Quality flags
- Likely dead: `NativeContext.trace` (`externs.ts:183` `run.traces.here()`) and `Traces.here()`; only callerTrace used (`_trace`).
- Missing seams: native context memoized per extern; Frame/Execution no caller/site; run tables have no spans/line starts → site text must be compile-time constant; release presence contradicts §17.3.
- Three position→text paths: traces.ts `locationOf`, description.ts `locationIn`, instance-keys.ts `lambdaPosition` (span→position step repeated).
- Two "see through wrapping" rules: program-debug.ts `lineFrameOf`, start-keys.ts `startKeyOf`.

## Options
1. Compile-time constant per site (best): emit-call.ts passes an extra constant argument to callees that read callSite(); survives awaits, snapshots, folding, field loops, release. Needs a mark on such functions; decisions for value calls, dispatch, leaving-out, wrapping, host/native callers.
2. Runtime stack reading (like `_trace`): fails release, async after await, native callers, synthesized hops.
3. Encoding: `fn toJson(self: CallSite) -> json.Json: json.encodeText(self)` like time.ista:85, decimal.ista:69.
