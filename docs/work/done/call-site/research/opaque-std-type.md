---
description: raw research — how to declare an opaque std type (CallSite) with ==, map key, text Encodable; read before building runtime.CallSite
status: active
applies_to: src/stdlib/runtime
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [call-site, research, stdlib]
---

# Opaque std type for `runtime.CallSite` (raw scout findings, opus Explore)

Recommendation: declare `CallSite` like `time.Zone` — an `extern struct` with a canonical text payload and only a `toJson` codec. No new construct. A `_`-field struct does NOT hide its value.

## 1. Privacy
- Top-level `_` names are unexported; only same-package test modules name them (docs/spec/13-modules-and-packages/01-modules.md:29, docs/spec/18-testing/00-testing.md:13).
- `_` fields are private by name only (§5.2, docs/spec/05-declarations/02-structs.md:24-28): whole-value ops (JSON, ==, spreads, field loops) see every field; single-field `Secret{2}` positional; `{ _n: Int }` copy exposes it. Conformance `test/conformance/05-declarations/02-structs/field-privacy-structural.ista` accepts cross-module `const s: { _n: Int } = b; s._n`, `Box{2}`, `Box{...b}`, `b[k]`; `invalid-field-privacy-loops.ista` allows `for k, v in ...b`.
- So a `struct CallSite { _site: String }` is forgeable/readable and derived JSON is `{"_site": …}`.
- Module-private constructor: not found. Extern struct has no fields → no literal (structs.ts:203 → 5012 "is not a struct"); values only from private externs (`_decimal`, `Zone._read`).
- Existing opaque std types: `decimal.Decimal` (src/stdlib/decimal/decimal.ista:16, payload `[units, scale]`); `time.Zone` (src/stdlib/time/time.ista:99, canonical id text payload; natives src/stdlib/time/zones.ts:67-70 use `resultExtern(context, utcId)`, `itemExtern`; `toString` native via `textPayloadOf`) — closest model. Handles: `runtime.Store`, `_Runtime` (`extern live struct`), `Instance<T>` (`extern sendable struct`), prelude `Future`, `WeakRef`, `_Cell`, `_Call`.
- docs/reuse/stdlib-and-natives.md: "Extern types needing canonical equality keep their one form as the extern payload … which only its module's code builds."

## 2. == and map keys
- `==` built in, not overloadable (§10.2, docs/spec/10-expressions-and-operators/02-operators.md:74). No Equatable/Hashable trait.
- Extern values compare/hash by payload canonical JSON: `sameHead` (src/definition/values/equality.ts:76), `headKey` `extern:${encodeJson(value.payload)}` (:93); rules in src/foundation/language/values/index.ts (`ValueSemantics`).
- `site == name` (name: String) is an error; `site == "x"` decided false by types (§10.2), likely warning 5421. No implicit conversion.

## 3. Encodable / Decodable
- src/stdlib/json/json.ista:18-21: `trait Encodable { fn toJson(self: Self) -> Json }`; `Decodable` needs `fn Self.fromJson(json: Json, path: String) -> Result<Self>`. Both imply Sendable (§8.4).
- Text-shaped types: `fn toJson(self: Zone) -> json.Json: json.encodeText(self)` / `decodeText`. Decimal, Regex, Time, Duration, Zone, DateTime encode as JSON strings (§17.4 table). encodeText needs Stringable; decodeText needs Parsable.
- Declaring one codec suppresses derivation of the other (§17.4; src/compiler/checker/rules/boundary/json-forms.ts:17-19 `#declaresCodecs`).
- std extern types get no derived codec (`#opaque`, json-forms.ts:283-296).
- Only `toJson` → Encodable, not Decodable: blocks forging via `json.parse<CallSite>`; host extern results must be Decodable (std externs exempt, src/compiler/checker/surface/declared/host-externs.ts). No std precedent besides None/Never.
- Text without public toString: private native `extern fn _text(self: CallSite) -> String` via `textPayloadOf`, `fn toJson(self: CallSite) -> json.Json: _text(self)`.
- Tensions: Encodable exposes text (`json.encode(site) is String as s`). `Map<CallSite, V>` Encodable only if CallSite Stringable (§17.4 Map row); snapshots unaffected (extern payloads persist directly). Not Decodable → no `delegate` result / host start arg; user struct holding one is Encodable-only. Tests can forge via `testing.handle<T>()` (§18) and `runtime._text`.

## 4. Docs and tests
- Spec: `runtime` row docs/spec/19-standard-library/02-standard-modules.md:28. §17: 01-program-structure.md:36 (runtime.run), 03-host-interface.md (keyOf §17.3), 04-values-at-the-boundary.md (§17.4 table row), 02-extern-declarations.md (extern structs). Cheat sheet docs/spec/00-cheat-sheet/00-cheat-sheet.md.
- Tests: std suite src/stdlib/runtime/runtime.test.ista; conformance test/conformance/19-standard-library/02-standard-modules/ (recipe docs/reuse/testing.md:116-123; e.g. context-id.ista whole program `#@ outcome:`, invalid-isolate.ista with `#~^ code`). Update test/conformance/uncovered-sections.ts / uncovered-codes.ts.
- Natives: src/stdlib/runtime/natives.ts, `keys.of('callSite')`, `keys.of('_text', keys.type('CallSite'))`.

## 5. Native returning declared std type
src/stdlib/values/results.ts: `declaredResult`, `resultStruct`, `resultExtern(context, payload)` = `externValue(declaredResult(context), payload)`, `itemStruct`/`itemExtern`. Examples src/stdlib/decimal/natives.ts:22, src/stdlib/time/zones.ts:67-90. Args via `externPayloadOf`, `textPayloadOf` (src/stdlib/values/arguments.ts). Optionals/Results built by the .ista wrapper.

## 6. Quality flags
1. `_` privacy name-only; Runtime/Mock/Deferred use it as if it hid data — two ways to "opaque".
2. json-forms.ts:295 `noForm(isHost ? 'host' : 'handle')` labels a codec-less std extern value type 'handle' → message "which no handle has: it stays in its instance" (json-formless.ts:18). Punning.
3. Time/Duration public `{ value: Int }` vs Zone/Decimal extern payloads in one module.
4. Traces empty in release: `NativeContext.trace`/`callerTrace` give `module:line:column` (`locationOf`/`traceText`, src/runtime/run/compiled/traces.ts) only with debug data; src/cli/commands/build.slow.test.ts:183 asserts release "traces empty". callSite must be compiler/lowering-assigned, not trace-read. `Error.trace = _trace()` default + `callerTrace` dropping prologue frame shows how a caller site is reached today (debug-dependent).
5. toJson/fromJson via encodeText/decodeText repeated per type (6 types).
6. src/compiler/lowering/tables/constants.ts: only Decimal has a compile-time constant extern payload form — check `callSite()` in a top-level const.
