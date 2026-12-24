---
description: cold review of the embedded-languages plan, verbatim; read before changing what it settled
status: archived
last_updated: 2026-12-24
tags: [review, orm]
---

RE-REVIEW: plan (orm), 107acb8769..4b526415f1
VERDICT: changes required

A second witness, not an instruction: check each point and decide yourself. All of this is by reading (docs, spike patch, evaluator, durable keys, spec); I ran nothing this time.
The direction is sound: errors and types come from the ordinary checker, and the compiler knows no SQL. What blocks is the contract, and one choice that works against its own cost target.

QUALITY - must fix before building
1. Unspecified contract - `enum Code: ...` (macros.md §2) is the feature's public API, and only `Name` and `Own` are described. P1 builds it, P2 reads its spans, every library writes it.
   List the variants: which carry a span (the spike's `Fn` parameters, argument names and literals have none, so P2 can't hover or rename an alias), what `${value}` arrives as, and which expression forms are in v1.

2. One representation per meaning - `Name` stands for two things: a lambda's parameter, and a name at the template's site.
   The spike resolves `locals.get(text) ?? visible.get(text)`. With no `as`, the alias is the table's name, so in `select id from users where exists(select id from users …)` the inner `from: Name("users")` sits under the outer `fn(users)` and means that parameter, not the table.
   Give a lambda's parameter its own variant, so `Name` always means the site. Add this query to P1's acceptance.

3. Local reasoning - `Own` means "the module of the `eval` function", not the one whose code wrote it.
   A second module writing `fn mine(ast): eval(toCode(ast()))` over the library's `toCode` makes `Own("gt")` look in the wrong module. Factoring `toCode` into another file of the library does the same.
   Tie `Own` to the module that writes it. Also say where a misspelt `Own` is reported: by §4 it blames the user's whole call for a library bug.

4. Step back - passing the tree as a lambda, `ast: fn() -> Syntax<…>`, works against §6's cost.
   A lambda is code, so each template's text is compiled into its side program; the spike blames exactly that for its 36-46 ms. "Compiled once, texts passed as data" needs the tree as a value: `fn query(ast: Syntax<Select>)`.
   A value also drops: the short-form grammar change (§5), the "a lambda is, if it captures nothing" rule, the build lambda's durable-key cycle, and running the tag twice (§3 runs it always, the lambda again).
   The price is `` query(sql`…`) ``, two characters. If the human wants `` query sql`…` ``, keep the lambda but say how the text stays data.

5. A signature should say it - whether a function is a macro shows only in its body: one `eval(…)`, and no result type, which today means "inferred" (spec §6.1). Yet callers owe it build-time arguments, and a call's type isn't the function's.
   Consider marking the declaration, e.g. an annotation the compiler reads (as it does `@BlocksRelease`) on an ordinary `-> Code` function. That removes `eval`, the "not a whole body" error and the missing result type, and the function can be tested as a plain one. The human may have chosen `eval`; if so, record why.

6. No double standards - §8 keys generated lambdas by "their order in its code". Written ones are keyed by type, then normalized code, with an ordinal only for ties (`checker/rules/durable-keys/index.ts`).
   By order, adding a `where` can move a later lambda's key and orphan saved runs, so "as it does with a written lambda" isn't true. Use the same rule. Normalized code is read from source text, so say what stands in for it. Add to acceptance: resume after the same template gained a clause.

7. Phases - P1 is the whole feature in one phase, with its riskiest number inside it.
   Suggested cut:
   a. structural, no language change: the constant evaluator compiles a function once and takes arguments apart from its Definition (today they are among its bytes, `constant-evaluator.ts`). Constants gain too, and 2 ms is proven or refuted first;
   b. tags giving a `Syntax`: std module, positions through escapes and indentation, problems;
   c. `eval`: names, errors, keys.
   Colours need only (b), so that half of P2 can run beside (c).

8. Premature release - the feature reaches main before the ORM uses it, proven only by "a small SQL". The spike tried one table with a filter; joins, grouping and nested queries through a macro are untried.
   Make the test SQL cover a join, a `group by`, and a correlated subquery before `herd task release`. Otherwise `Code` changes after it is public.

SMALLER
- DRY: `TokenKind` is a second list beside `editor/language-service/semantic-tokens/semantic-types.ts`. Say which owns the names and hold one to the other by type.
- P1's acceptance omits `ista fmt` over the new form, and the skill, docs pages and `docs/reuse` lines a language feature needs.
- `Own` names must count as used, or a library's `gt` is reported unused. Only imports used in a template are covered.
- Bodies are checked tentatively (overloads, inference): state that one call is evaluated once and a failed probe leaves nothing behind.
- `design.md`: D2 still rejects "SQL text as the main way", and D4-D6 follow from it. Mark them superseded with the reason. §8's key-set and `make().typed<Int>()` fixes are on main (your research says so), but not in this branch yet.

MY FIRST FINDINGS
- `typed<T>` fix: closed, main has it.
- All others still stand and are deferred by the plan, which I accept. But "the first review's findings" exist only in a message. Copy them into the task's docs now: the SQLite rebuild that deletes child rows, and the two writers that block each other, are measured results the rewrite needs.

ARCHITECTURE DOC
Accurate today. P1 will need to update "Build-time execution", whose list of side-program users grows.

ROOT CAUSES
- The spike's shortcuts became the design: the lambda argument, names by text, and an order counter for keys. Each was fine for proving it works; none was weighed again.
- The design describes how a call looks more than what crosses between library, compiler and editor. Findings 1, 2, 3 and 5 all sit there.
