---
description: annotations as compile-time struct values and where each applies; read before adding or reading an annotation
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-12-21
tags: [language, spec]
---

# 5.5 Annotations

An annotation attaches a compile-time value to a declaration. It is a struct value written with `@` before it, a struct's name, given its type arguments or not, bare or followed by its fields in braces (`@JsonName{"user_id"}`, `@Holds<T>`), and it stands before what it annotates: before the declaration on its line, or on a line of its own above the next declaration. One written after a declaration on its line is a compile error (2147). `ista fmt` writes each annotation of a field on a line of its own above the field, and an empty line between an annotated field and the field before it:

```ista
from '/std/json' import JsonName, JsonSkip

struct Deprecated:
    reason: String

struct GithubUser:
    login: String

    @JsonName{"user_id"}
    userId: Int

    @JsonName{"avatar_url"}
    @Deprecated{"use avatar instead"}
    avatarUrl: String?

    @JsonSkip
    cache: Map<String, Int>
```

- **Annotations are ordinary structs.** Any struct can be used as one, so libraries and tools declare their own. The `json` module declares `JsonName` (a single `String` field), `JsonSkip` and `JsonBigInt` (no fields), and the prelude declares `Waypoint` (a single `String` field) and the hints below.
- **Short forms come from the struct rules (§5.2):** a single-field struct takes its value without a field name, as in `@JsonName{"user_id"}`, and a struct without fields is written bare, as in `@JsonSkip`.
- **Checked at compile time.** An unknown annotation, a misspelled field or a wrong value type is a compile error. Each field follows the compile-time value rules of §5.1, including enum constructors and capture-free lambdas, but holds no value of an `any` type at any depth: an annotation is kept with what it annotates, which is laid out before every type an `any` type holds is known. A function or field annotation has one value across all instantiations, so the body of an inline lambda there must also be independent of the enclosing type parameters. A declaration's annotations are written in the scope of its type parameters, as a field's are in its struct's, and their values are computed once for the declaration, whatever its instance. So a struct declaration's may name its type parameters (`@Holds<T>` on `Slot<T>`), while a field's and a function's, which every instance carries, name none of them: `@Tag<T>` on a field of `Box<T>` is a compile error.
- **Where.** `JsonName`, `JsonSkip` and `JsonBigInt` apply to fields of struct declarations and enum variants (§17.4 says which fields), `@Suite` to functions (§18), `@Waypoint` to a statement that awaits or selects (§18), and the hints below to the declarations each names. The `lifetimes` module's `Holds` applies to an extern struct and `Keeps` to a function, both of the std's only (§19.2): a host keeps no language values (§17.4), and any other code shows what its values hold and keep; `Keeps` names the function's parameters, as `@Keeps{["self": ["value"]]}` on the prelude's `put` says that a slot keeps the value put in it. Its `UnboundedSize` applies to an extern struct, saying its natives change its values in place and a value's width has no bound (`Array`, `Map`), `Takes` to a function handing over a value it removed from an argument, and `Sends` to a function sending each function it is given plainly to another instance as a copy (§17.1), keeping none of it, all three the std's only. Any other struct may annotate fields, functions, struct and enum declarations and constants, top-level, context (`ista const`) and extern ones included, for tools to read, and statements take only `@Waypoint`. A host reads a constant's, such as a role's title on `extern approver: Role`, off its program, and a struct's or an enum's and its fields', such as a row type's `@PrimaryKey`, off its interface beside its type's schema (§17.3). A field of an anonymous struct type (§5.2) takes none, since no declaration carries it: a field needing `@JsonName` lives in a struct. Using an annotation anywhere else, or the same one twice on one item, is a compile error.
- **Warning on use.** `@Warn{"message"}` on a function reports warning 5915 with that message at each call or reference to the function as a value. An empty message produces a warning naming the marked function. The rule applies to the selected declaration, including a trait requirement, an operator or a method called implicitly. A call through a previously obtained function value runs normally. The annotation on a local function works the same way.
- **Blocking a release.** `@BlocksRelease`, a marker, stands beside `@Warn` on a function or a trait requirement; anywhere else, or without `@Warn`, it is a compile error at it (5958), since a release build refuses only what every other build warns of. Each use's warning 5915 then says, and carries in its data, that `ista build --release` refuses it (§17.3); the checker reports the same diagnostics in every build. The prelude's `fn todo() -> Never` carries both: it panics, and `Never` fits every result, so `todo()` stands for the body of a function of any signature until one is written.
- **Hints.** A declaration may word the diagnostics it causes, with an annotation the prelude declares for each situation:
  - `@OnEmpty{"…"}` on a type alias: a value meeting a `Never` a use of the alias gave (§4.6), directly or through another alias's body, or a call no function takes because an argument's type holds one;
  - `@OnUnmet{message: "…", note: "…"}` on a trait: a type that doesn't meet it, `note` optional;
  - `@MustUse{"…"}` on a struct declaration, not an extern one, or an enum declaration: a value of it left unused. It also makes the type's values must-use (§16), as the prelude's `Result` is (`@MustUse{}`, whose empty message words nothing).

  A hint's text names what a type parameter `P` of the declaration stands for where the diagnostic is reported as `{P}`, and the type not meeting a trait as `{Self}`; `{{` and `}}` write braces. A placeholder naming nothing else, or a `{` never closed, is a compile error at the annotation (5918). `@Warn`'s message is such a text too, naming nothing, since its function's type parameters stand for nothing at its uses. A hint changes only the wording: the diagnostic keeps its code, place and severity, and shows the compiler's own message, and the note, at the hinted declaration.

  ```ista
  @OnEmpty{"wants a String, given {T}"}
  type Strings<T> = match T:
      case String: T

  fn takes(x: Strings<Int>): ()        # takes(1): error 5001, "wants a String, given Int"
  ```
- **Read by the toolchain.** The boundary conversion, the `json` module and the test runner read annotations, and the compiler reads `lifetimes`' (§16).
- **Read by code.** The prelude's `annotation<A, S, K>()` gives the annotation of type `A` on the field `K` of the struct type `S`, and `annotation<A, S>()` the one on `S`'s declaration, a struct's or an enum's, or `none` where it carries none. `A` is a struct type; for a field's, `S` is a struct type, declared, anonymous or a type parameter with a shape condition (§8.6), and `K` one of `S`'s keys, typically a field loop's (§11.2), anything else a compile error at the call, as for any unmet condition (§8.1); for a declaration's, `S` is any type, one no declaration makes (a primitive, a union, an anonymous struct type) carrying none. The value is decided at compile time, per field loop pass and per instantiation, so it costs a constant, and a top-level `const` holds it where its type arguments name no type parameter (§5.1): the annotation whose type, the declaration's type parameters given `S`'s arguments, is `A`, so `@Tag<T>` on `Box<T>` answers `annotation<Tag<Int>, Box<Int>>()`. An anonymous struct type carries none, every query of it giving `none`. An annotation whose value reads, through `annotation`, the annotations it stands among, its own declaration's or, through others, one coming back to it, needs its own value first: a compile error at each such annotation (5961). A function value of `annotation` gives what the call would. There is no other reflection: code that dispatches at run time (`any(T)`, §8.3) reads annotations through a trait whose witness, beside each type, calls `annotation` at its own type.

  ```ista
  struct Table { name: String }
  struct Column { name: String }

  @Table{"users"}
  struct User:
      @Column{"email_address"}
      email: String

      displayName: String

  fn columns<S: { [_]: _ }>() -> Array<String>:
      [for K in keyof S: annotation<Column, S, K>()?.name ?? K]   # ["displayName", "email_address"] for User
  ```

  `TypeName`, a prelude struct of one `String` field, is answered for every declared struct and enum by the compiler, never written: `annotation<TypeName, User>()` is `TypeName{"User"}`, the declaration's own name, with no module and no type arguments (`Box<Int>` gives `"Box"`). Writing `@TypeName` anywhere is a compile error (5903).

## Function aliases

A module can give one of its functions another spelling with a bodyless `@AliasFor` header. The target name must identify one original declaration in the same module, with the same owner for static functions. A missing name, a target that is itself an alias or an overloaded target is an error (5916). The checker counts all declarations with that spelling on the same owner before testing the signature. Ordinary methods on different receivers can therefore make the target ambiguous.

```ista
fn next(n: Int, step: Int = 1) -> Int: n + step
@AliasFor{"next"} fn advance(value: Int, by: Int) -> Int
fn answer() -> Int: advance(value: 41)
```

The two signatures agree on the receiver, getter or static form, parameter types and modes, result, asyncness, mark and generic bounds. Type parameters can be renamed consistently. Calls accept the alias’s labels. The target supplies the defaults, body, witnesses and any `@Warn` message, including when the alias is acquired as a function value. Place `@Warn` and `@BlocksRelease` on the implementation; an alias's uses inherit both. An alias declares a source spelling only. The ordinary function owns its host start key, and `main`, `@Suite` and the runtime’s `dispose` must be declared on their implementations.

For a written method or namespace-qualified call, the formatter and editor can change the name and corresponding labels when ordinary lookup identifies a single accessible target. For example, `xs.any(predicate: f)` can become `xs.some(test: f)`. A competing overload disables the explicit rewrite and formatting preserves the call. Unqualified calls, optional calls, a trailing lambda's short form (§6.5), calls inside a field loop, and function values keep their spelling. Method calls with reference or spread arguments also keep it. Syntax-only formatting preserves every spelling. Ordinary functions support editor rename through their references. The editor declines whole-symbol renames of linked alias declarations, targets and their argument labels.
