---
description: how the docs outline covers spec 05 (declarations), 07 (variables and references) and 09 (marks), rule by rule, with the sentences to add; read before correcting the outline or writing those pages
owner: tech-lead
status: active
applies_to: website
last_verified: 2026-12-23
last_updated: 2026-12-23
tags: [docs, outline, review]
---

# Coverage: declarations, variables and references, marks

A second opinion: weigh each finding before applying it. Every example and refusal under `## Gaps` was put through
`ista check`.

## Table

| Spec | Rule | Verdict | Outline page · section | Weight |
| --- | --- | --- | --- | --- |
| 5.1 | A file holds declarations only; no top-level `let` or statement | covered | reference/files-and-names · A file holds declarations | |
| 5.1 | What a file's `const` may hold: literals, lambdas, constants, structs, variants, lists, maps | covered | reference/variables-and-constants · Constants of a file | |
| 5.1 | A plain function's call in a file's `const` (outline and compiler allow it; the spec's list omits it) | covered | reference/variables-and-constants · Constants of a file (the spec is stale) | |
| 5.1 | A template, an `if` or another constant's field isn't allowed there | thin | reference/variables-and-constants · Constants of a file | should |
| 5.1 | A default needing run time makes the constant write that field | not for users | rare; the message is enough | |
| 5.1 | A value put into `any(…)` in a constant | not for users | nobody expects otherwise | |
| 5.2 | Declare a struct; build with braces; name shorthand; order | covered | reference/structs · Declaring and building one | |
| 5.2 | An optional field without a default must still be given | missing | reference/structs · Declaring and building one; reference/optionals | must |
| 5.2 | One field: value without its name, but not a bare name | covered | reference/structs · Declaring and building one; Must warn | |
| 5.2 | No fields: written bare | covered | reference/structs · Declaring and building one | |
| 5.2 | Indented value form | covered | reference/indented-values | |
| 5.2 | Changed copy with a leading spread, once | covered | reference/structs · A changed copy | |
| 5.2 | `struct{...x, a: 0}` and `struct{…}` take the type from the value or the place | thin | reference/anonymous-structs · A type written in place | should |
| 5.2 | A struct comprehension ends a literal | covered | reference/mapped-types · Building one | |
| 5.2 | Naming conventions are checked | covered | reference/files-and-names · How things are named | |
| 5.2 | A `_` field can be named only in its file (and tests of it) | covered | reference/structs · Private fields; reference/modules · What others can see | |
| 5.2 | A one-field struct takes its value by position, so a private field doesn't stop others building it; same for a variant | wrong | reference/structs · Private fields; how-to/validate · A value that can't be wrong | must |
| 5.2 | Equality, JSON, spreads and field loops see `_` fields | covered | reference/structs · Private fields | |
| 5.2 | Copying a shared struct out makes its `_` keys readable; literal keys and `_` names in unions, meets, differences | not for users | how access is judged in corner cases | |
| 5.2 | Defaults: type left out, earlier fields, computed for each value | covered | reference/structs · Defaults | |
| 5.2 | A default that reads its own field needs a written type; never awaits; where its panic is reported | not for users | rare; the message is enough | |
| 5.2 | Associated types: declare, read | covered | reference/associated-types | |
| 5.2 | Cycles among associated types; which declarations may have one | not for users | error message is enough | |
| 5.2 | Anonymous struct types; same fields, same type | covered | reference/anonymous-structs | |
| 5.2 | A nested block under a field declares such a type | missing | reference/anonymous-structs · A type written in place | should |
| 5.2 | Exactly its fields; a wider struct needs a shape | covered | reference/anonymous-structs · A named struct fits one with exactly its fields | |
| 5.2 | A struct with an annotated field fits no anonymous struct | missing | reference/anonymous-structs · A named struct fits one with exactly its fields | should |
| 5.2 | An anonymous value never fits a declared struct | covered | reference/anonymous-structs · same | |
| 5.2 | Mapped types, `Pick`, `Omit`, named entries beside | covered | reference/mapped-types | |
| 5.2 | How a mapped type is checked over a shape; entry limits | not for users | compiler's checking | |
| 5.2 | `...S` in a declaration | covered | reference/mapped-types · A struct that takes in another's fields | |
| 5.2 | A struct with `...S` has no defaults of its own | missing | reference/mapped-types · same | skip |
| 5.2 | `keyof(S)`, `S[K]`, `s[k]`, differences, `typeof` | covered | reference/field-keys | |
| 5.2 | `keyof S` without parentheses is accepted, `fmt` rewrites it | missing | reference/field-keys | skip |
| 5.2 | Entry per key: `{ [K in keyof(S)]: Entry<S, K> }[keyof(S)]` | missing | reference/mapped-types | skip |
| 5.2 | Fields are visited in name order | covered | reference/field-loops; reference/json-values | |
| 5.2 | Recursive structs need an optional or a collection | covered | reference/structs · A struct that holds itself | |
| 5.2 | Recursive aliases | covered | reference/type-aliases · Types that contain themselves | |
| 5.2 | `implements` checks and adds nothing | covered | reference/structs · Promising what it can do | |
| 5.2 | Getters: form, one parameter, not async, not assigned | covered | reference/methods · Getters | |
| 5.2 | A getter is no field: absent from `==`, JSON, patterns, loops, copies, literals | missing | reference/methods · Getters | should |
| 5.2 | One name is a field, a getter or a method, never two | missing | reference/methods · Getters | should |
| 5.3 | Variants with fields in parentheses; one line; annotations | covered | reference/enums · One of several | |
| 5.3 | Defaults and a last rest | covered | reference/enums · Defaults and lists in a variant | |
| 5.3 | Built by position or name; the type is the enum | covered | reference/enums · Building one | |
| 5.3 | Without fields: no `()` (a warning) | covered | reference/enums · Building one | |
| 5.3 | All fields with defaults: still `()` | covered | reference/enums · Defaults and lists | |
| 5.3 | A variant is a function value | covered | reference/enums · A variant is a function | |
| 5.3 | Braces or a block after a variant are refused | thin | reference/enums · Building one | skip |
| 5.3 | When the enum's name may be left out | covered | reference/enums · When the enum's name can be left out | |
| 5.3 | Type arguments at a constructor | not for users | inferred; rare | |
| 5.3 | Type parameters and defaults | covered | reference/generics | |
| 5.3 | `implements` on an enum | thin | reference/structs · Promising (structs only) | skip |
| 5.3 | Exhaustive `match` | covered | reference/patterns · Every case, checked | |
| 5.3 | An optional is no enum | covered | reference/optionals · `T?` and `none` | |
| 5.4 | `new`, `->`, dot refused, methods by dot | covered | reference/shared-structs · Made with `new` | |
| 5.4 | `*x` as a plain copy | covered | reference/shared-structs · The whole value | |
| 5.4 | `*x = struct{…}` writes the whole value; `new C{...*x}` copies one | thin | reference/shared-structs · The whole value | should |
| 5.4 | Identity, `==` | covered | reference/shared-structs · Every copy leads to the same fields | |
| 5.4 | Never sendable, no JSON | covered | reference/shared-structs · It stays in its instance | |
| 5.4 | Matches its type parameters exactly | covered | reference/variance · Handles always match exactly | |
| 5.4 | A trait's getter needs a getter, a field isn't enough | missing | reference/shared-structs; reference/traits · Reading a value | should |
| 5.4 | May hold itself | covered | reference/weak-references · Parents and children | |
| 5.4 | `dispose` beside it | covered | reference/disposable-types | |
| 5.4 | `Shared<T>` | covered | reference/shared-structs · One shared value | |
| 5.5 | `@` with a struct value, before what it annotates | covered | reference/annotations · A value attached to a declaration | |
| 5.5 | Any struct is an annotation; where it may stand; once each | covered | reference/annotations · Your own | |
| 5.5 | An annotation's fields can't call a function, though a file's constant can | wrong | reference/annotations · A value attached to a declaration | should |
| 5.5 | No `any(…)` in one; which type parameters it may name | not for users | rare; the message is enough | |
| 5.5 | JSON annotations | covered | reference/json-values | |
| 5.5 | `@Suite`, `@Waypoint` | covered | reference/testing; reference/testing-instances | |
| 5.5 | `Holds`, `Keeps`, `UnboundedSize`, `Takes`, `Sends` | not for users | the std's own | |
| 5.5 | A host reads annotations from a build | covered | reference/annotations · Your own | |
| 5.5 | `@Warn`, `@BlocksRelease`, `todo()` | covered | reference/own-messages | |
| 5.5 | `@OnUnmet`, `@MustUse`, `@OnEmpty`, placeholders | covered | reference/own-messages; reference/type-matches | |
| 5.5 | `@OnUnmet`'s optional `note` | missing | reference/own-messages · A trait that isn't met | should |
| 5.5 | `annotation<A, S, K>()`, `annotation<A, S>()`, `none` | covered | reference/annotations · Reading one | |
| 5.5 | An annotation that reads itself; `annotation` as a function value | not for users | rare; the message is enough | |
| 5.5 | `TypeName` | covered | reference/annotations · The name of a type | |
| 5.5 | `@AliasFor`: no body, same types | covered | reference/overloads · Another name for a function | |
| 5.5 | An alias has its own argument names, the target's defaults; target can't be overloaded | thin | reference/overloads · Another name for a function | skip |
| 5.5 | `fmt` and the editor rewriting calls of an alias | not for users | convenience that explains itself | |
| 7.1 | `let`, `const`, deep `const`, handles inside one | covered | reference/variables-and-constants · `let` changes, `const` doesn't | |
| 7.1 | A `let` never changed gets a warning | covered | same | |
| 7.1 | A `let` takes the general type | covered | reference/variables-and-constants · The type is worked out | |
| 7.1 | `S["price"]` and sendable function types in a `let` | not for users | follows from use; rare | |
| 7.1 | Types settled by later uses | covered | reference/type-inference · From how it is used | |
| 7.1 | An empty list nobody fills is fine while it stays in its function; an error only where it goes out or an item is used | wrong | reference/type-inference · From how it is used; reference/variables-and-constants · The type is worked out | should |
| 7.1 | Block scope; fresh loop variables; shadowing; undeclared names | covered | reference/variables-and-constants · Where a name is visible | |
| 7.1 | A name twice in one block is an error, local functions too | missing | reference/variables-and-constants · Where a name is visible | should |
| 7.1 | A block lets go of its variables | covered | concepts/lifetimes; reference/disposal | |
| 7.1 | `transient let`: one per outermost call, where, first value, lifetime | covered | reference/transient-variables | |
| 7.1 | Per instance of a generic function | not for users | rare | |
| 7.1 | `ista const`: one per instance, made at first read, no `await` | covered | reference/instances · A constant each instance has for itself | |
| 7.1 | Reading an `ista const` needs the `ista` mark, whatever it holds | missing | reference/instances · A constant each instance has for itself | should |
| 7.1 | Order in which context constants are let go of | not for users | rare | |
| 7.2 | Values and handles; which types are which; `==` | covered | concepts/values-and-handles; reference/copies | |
| 7.2 | Two holders and a change need `clone`; cost | covered | reference/copies | |
| 7.2 | Only a change to a list or a map counts; setting a field of a struct copy needs no `clone` | wrong | reference/copies · When it isn't needed; concepts/values-and-handles · A copy is written as `clone` | must |
| 7.2 | A parameter's list counts as still held by the caller | thin | reference/copies · Two holders and a change need a `clone` | must |
| 7.2 | Changing a list or map inside a loop over it needs `clone` | wrong | reference/loops · Changing what you loop over | must |
| 7.2 | Keeping one value in two places | covered | reference/copies · Reading one out of another | |
| 7.2 | A useless `clone` warns | covered | reference/copies · When it isn't needed | |
| 7.2 | How holders are counted, frames, summaries, `dispose` runs | not for users | the outline leaves it out on purpose | |
| 7.2 | A test fails at a copy no `clone` caused | missing | reference/copies · Two holders and a change need a `clone` | should |
| 7.3 | `&` at both sides; `self` without | covered | reference/references · `&` in the parameter and at the call | |
| 7.3 | A method that changes needs a place, not a call's result or an optional chain | thin | reference/methods · A method that changes its value | should |
| 7.3 | Exact types | covered | reference/references · What can be passed | |
| 7.3 | What can be passed | covered | reference/references · What can be passed | |
| 7.3 | An item of a list is changed where it is: `items[i].price += 1`, but a loop's variable can't be | missing | reference/loops; reference/arrays · Changing | must |
| 7.3 | An item of your own indexable type is no place for a changing method | missing | reference/operator-functions · Reading and writing by key | should |
| 7.3 | No overlapping places; no second way in | covered | reference/references · Not two overlapping places | |
| 7.3 | Order of arguments and lends; panic where a lend ends | not for users | rare | |
| 7.3 | No item or handle's value to an async function | covered | reference/references · It ends with the call | |
| 7.3 | A `let` can go to async functions, and calls side by side see each other's changes | thin | reference/references · It ends with the call | should |
| 7.3 | Not stored, returned, captured; no constants | covered | reference/references · It ends with the call; What can be passed | |
| 7.3 | The variable outlives its block while a call has it | not for users | works as one expects | |
| 7.4 | What is sendable, what isn't | covered | reference/sendable-values · Plain data can, handles can't | |
| 7.4 | A `let` can't go; copy it to a `const` | covered | reference/sendable-values · Functions that can be sent | |
| 7.4 | A sendable function goes only through `spawn`, never to a host or JSON | thin | reference/sendable-values · Functions that can be sent | skip |
| 7.4 | Meets, differences, conditions implying `Sendable` | not for users | follows from the parts | |
| 7.4 | `Inert` | covered | reference/sendable-values · Values that need no cleanup | |
| 9.1 | Three marks and who calls whom | covered | reference/marks · Who may call whom | |
| 9.1 | Marked data needs a marked function; function values are free | covered | reference/marks · What code may hold | |
| 9.1 | A struct holding marked data has its mark; none may hold both | missing | reference/marks · What code may hold | should |
| 9.1 | `any(…)` hides a kind | not for users | the crossing is refused with a message | |
| 9.1 | Implicit calls count (operators, loops, cleanup) | not for users | rare; the message names the call | |
| 9.1 | A file's plain `const` can't hold an inbox | thin | reference/marks · What code may hold; reference/instances | should |
| 9.1 | `inbox`, `rpc`, `fanout` are durable code | covered | reference/marks · What code may hold | |
| 9.1 | Unmarked `async fn` takes its caller's mark; no type parameters | covered | reference/marks · Async functions without a mark | |
| 9.1 | A local `async fn` writes its mark | missing | reference/marks · Async functions without a mark | should |
| 9.1 | A field whose default makes an inbox writes its type | missing | reference/marks | skip |
| 9.1 | Lambdas infer their mark | covered | reference/marks · Lambdas get theirs | |
| 9.2 | Mark parameters on async and plain heads | covered | reference/mark-parameters · A mark as a parameter | |
| 9.2 | How a mark settles; `= Never` | covered | reference/mark-parameters · Must warn | |
| 9.2 | Generic code holds any `T`; the caller answers | covered | reference/mark-parameters · What generic code may hold | |
| 9.2 | Associated types are plain unless `DataKind` says otherwise | covered | reference/mark-parameters · What generic code may hold | |
| 9.2 | The same for a shape's fields; a type parameter meeting `DataKind` | not for users | rare; the message names the bound | |
| 9.3 | A requirement's mark; a plain function meets it; one for both; `Self.Mode` | covered | reference/mark-parameters · In a trait | |
| 9.3 | A plain requirement is met by a function of the type's own kind | missing | reference/mark-parameters · In a trait | skip |

## Gaps

### Must

1. **reference/structs · Private fields**, and **how-to/validate · A value that can't be wrong** (wrong).
   With one private field anyone can write `Email{"nonsense"}`: a value given by position names no field. Replace "The way
   to make a value that only one function can build" with: "Two private fields make a value that only its own file can
   build: a struct of a single field takes its value without the name, so `Email{"nonsense"}` would pass everywhere. A
   variant's fields are given by position too, so an enum can't do this." In how-to/validate: "a struct with two private
   fields, made only by `Email.parse`; a getter lets others read it."

   ```ista
   struct Email { _text: String, _checked: Unit }

   fn get text(self: Email) -> String: self._text

   fn Email.parse(input: String) -> Result<Email, String>:
     if not input.includes("@"): return Err("An address has an @, as in sam@shop.com.")
     Ok(Email{_text: input, _checked: ()})
   ```

2. **reference/structs · Declaring and building one**, after "a missing field is an error": "also an optional one: write
   `email: none`, or declare it `email: String? = none` and it can be left out." One clause in **reference/optionals ·
   `T?` and `none`**: "a field that may be missing is still written, unless it has a default".

   ```ista
   struct Customer { name: String, email: String? }
   struct Guest { name: String, email: String? = none }

   const sam = Customer{name: "Sam", email: none}      # Customer{name: "Sam"} is refused
   const dana = Guest{name: "Dana"}
   ```

3. **reference/loops · Changing what you loop over** (wrong: a `push` inside is refused, not ignored). Replace with: "a
   loop over a list or a map holds it, so changing it inside is refused; `for name in clone(names):` goes through what it
   was at the start while the body changes `names`."

4. **reference/loops · Changing what you loop over**, second sentence, and **reference/arrays · Changing**: "The loop's
   variable can't be changed, so `for item in items: item.price += 1` is refused: change the item where it is, by its
   position." In arrays: "`items[0].price = 5` changes a field of an item in its place."

   ```ista
   for i in 0..items.length(): items[i].price += 1
   ```

5. **reference/copies · When it isn't needed**, and **concepts/values-and-handles · A copy is written as `clone`** (wrong
   as "one of them changes"): "Only a change to a list or a map asks for one. Setting a field of a struct's copy doesn't:
   `let after = cart` then `after.total = 0` is fine, while `after.items.push(item)` needs `clone(cart)`, also when
   `after` was made with `Cart{...cart, total: 0}`." The page's example, a cart before and after a discount, must
   therefore change the list and not only the total.

6. **reference/copies · Two holders and a change need a `clone`**: "A parameter's list is still the caller's, so
   `let ys = xs` then `ys.push(…)` in a function that was given `xs` is refused even when `xs` isn't used again: write
   `clone(xs)`, or take it as `mut xs`."

### Should

7. **reference/variables-and-constants · Constants of a file**, beside "An operator isn't allowed": "nor a template with
   `${…}`, an `if`, or a field of another constant (`users.name`): let a plain function work it out."

8. **reference/variables-and-constants · The type is worked out**, and **reference/type-inference · From how it is used**
   (wrong: "one nobody fills is reported"). `const xs = []` that is only counted compiles. Replace with: "one that is
   given back, or whose items are used, before anything says what it holds is an error at the `[]`: write
   `let names: Array<String> = []`." In variables, "an empty list nobody fills" becomes "an empty list the function gives
   back".

9. **reference/variables-and-constants · Where a name is visible**: "a name can be declared once in a block, a local
   function too, so local functions have no overloads."

10. **reference/anonymous-structs · A type written in place**: "In a declaration the fields may stand in a block below the
    name. `struct{…}` takes its type from its place, a declared struct's too, and `struct{...order, total: 0}` from the
    value it copies."

    ```ista
    struct Order:
      id: String
      address:
        street: String
        city: String

    const order = Order{id: "7", address: struct{street: "Main St 1", city: "Berlin"}}
    ```

11. **reference/anonymous-structs · A named struct fits one with exactly its fields**: "and none of them annotated: a
    struct with a `@JsonName` on a field fits none."

12. **reference/methods · Getters**: "It is no field: `==`, JSON, patterns, a changed copy and a loop over fields don't see
    it. A name on a type is a field, a getter or a method, only one of them."

13. **reference/methods · A method that changes its value**: "It needs something that stays: `newCart().clear()` is
    refused, and so is `cart?.clear()`, since the change would be lost."

14. **reference/shared-structs · The whole value**: "`*visits = struct{label: "visits", count: 0}` replaces every field at
    once, and `new Counter{...*visits}` makes a second counter."

15. **reference/shared-structs · Made with `new`, read with `->`** and **reference/traits · Reading a value**: "A shared
    struct's field doesn't meet a trait's `fn get`, since it is read with `->`: declare a getter beside it."

    ```ista
    shared struct Counter { label: String, count: Int = 0 }
    fn get name(self: Counter) -> String: self->label      # meets a trait with `fn get name(self: Self) -> String`
    ```

16. **reference/annotations · A value attached to a declaration** (wrong: "as a file's constants are"): "its fields are
    literals, constants, variants, structs and lists of these. Unlike a constant's, they can't call a function: put the
    call in a constant and name that, `@Column{(nameColumn)}`."

17. **reference/own-messages · A trait that isn't met**: "a `note:` beside `message:` adds a second line, for what to
    declare."

18. **reference/instances · A constant each instance has for itself**: "Only `ista` code can read it, whatever it holds, so
    a plain function takes its value as a parameter. An inbox can't stand in a plain `const` of a file."

19. **reference/copies · Two holders and a change need a `clone`**: "Where the compiler misses a copy, `ista test` fails
    at the line that makes it." (It does miss one: see the note below.)

20. **reference/operator-functions · Reading and writing by key**: "An item read so is a copy: `playlist[0].price = 3`
    reads, changes and writes it back, but a method that changes it, `grid[0].push(1)`, is refused: change a `clone`
    and assign it back."

21. **reference/references · It ends with the call**: "A `let` can go to an async function: calls that run side by side
    change the same variable, and each sees what the others did."

    ```ista
    ista async fn addLater(total: &Int, price: Int, wait: Duration):
      await delay(wait)
      total += price

    ista async fn sum() -> Int:
      let total = 0
      const lamp = addLater(&total, 40, 1s)
      const desk = addLater(&total, 90, 2s)
      await lamp
      await desk
      total                                    # 130
    ```

22. **reference/marks · What code may hold**: "A struct with an inbox in it counts as one: `fn count(desk: Desk)` needs
    `ista`. No struct can hold both an inbox and a socket. A plain `const` of a file can hold neither: write `ista const`."

23. **reference/marks · Async functions without a mark**: "An `async fn` inside another function writes its mark."

## Not the outline's, but found on the way

- **Spec 5.1 is behind the compiler**: a file's `const` may call an unmarked function (`const users = tableOf("users")`
  checks, and error 5026 lists it); 5.1 names only `annotation`. The outline is right.
- **The checker misses a second keep** (spec 7.2, "one holder keeping a value twice"): this checks clean, and fails in
  `ista test` at the last push ("A write copied an array another holder shares"). `[row, row]`, or two pushes, are caught.

  ```ista
  let row = [0]
  let grid = [row]
  grid.push(row)
  grid[0].push(1)
  ```

## Root causes

- **The outline explains copying by variables, the compiler by lists and maps.** Gaps 3, 5 and 6 are one missing sentence:
  only a list or a map is ever copied by a change, and a loop, a parameter's caller and a struct around it all hold it.
- **"Private" was read as "can't be built",** while the language only hides the name.
