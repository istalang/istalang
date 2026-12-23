---
description: the whole outline of the human docs — every page in reading order, with its title, what it answers, its example and its sections — read before writing or changing any docs page; a writer fills a page in and never redraws it
owner: tech-lead
status: active
applies_to: website
last_verified: 2026-12-23
last_updated: 2026-12-23
tags: [docs, outline]
---

# Docs outline

Decided in one session, so that no two pages explain one thing and no page needs a later one.

- **The order is `website/src/docs/page-list.ts`'s,** breadth first. A page uses what the pages above it taught.
- **Each page's block here is binding:** its title, its sections in order and what each covers. The writer words the
  headings of its own accord only where one here doesn't fit the text, and adds no section.
- **A subject's space follows how often people need it,** not how long the specification is about it. `Leave out` names
  what a page must not spend text on. Such a rule is met in a compiler message, and that is enough.
- **A concept gives the idea, the language reference every form.** Where both touch a subject, the concept stops at what
  lets the reader predict a program, and links on.
- **A way to build an app is not the language.** Splitting an app into a process and its views, a form builder or an ORM
  are uses of Ista: no concept or reference page presents one or relies on its words. One simplified app with a screen is
  a tutorial, and says it is one way to do it. `examples/` is never named.
- `From` is the specification's sections (and other files) a page is written from.

# Start · `start/`

### start/what-is-ista · What Ista is
Written.

### start/why-ista · Why Ista
Answers: why a language, and not a library in the one I know?
- **Waiting is part of the program**: control flow in place of state tables, queues and cron jobs.
- **Quick code and long work are one program**: one set of types and functions, checked across both.
- **Code reaches only what you give it**
- **Mistakes show before anything runs**
- **Weeks are tested in moments**
- **What waits is cleaned up**
- **Deploys don't break running work**
- **It lives in your stack**: a package, your store, your server.
- **When not to use it**: nothing waits, heavy computation, no young language allowed.
Each reason is one short paragraph and its limit in a sentence; code for at most three of them.

### start/install · Install
Answers: how do I get it working?
- **Add the package**: Node's version, `npm i -D ista`, check it with `npx ista --help`.
- **Start a project**: `ista init`, a first file, `ista check`.
- **Connect your editor**: VS Code and any LSP editor in two sentences, link to Editors.
Leave out: the other commands (The ista command has them).

### start/quickstart · Quickstart
Answers: can I see a program wait, be killed and carry on?
- **Write a program that waits**
- **Run it, and kill it**
- **Run it again**
- **Why it carried on**: three sentences: the `await` saved it, the store held it, the second run read it.
- **Test it without waiting**

### start/tour · A tour of the language
Answers: what does everyday code look like, on one page?
Example: one shop order, grown through the page.
- **Values and variables**
- **Functions**
- **Lists and maps**
- **Structs**
- **Enums and match**
- **A value that may be missing**: `T?`, `??`, `is`.
- **A call that may fail**: `Result` and `?`.
- **Functions as values**: one lambda, one trailing block.
- **Files and imports**
- **The world outside**: one `extern`.
- **Waiting**: an `ista async fn` and a timer.
- **Two things at once**: `select` with a deadline.
Each section is one example of at most ten lines and two or three sentences.

### start/coding-agents · Set up your coding agent
- **Claude Code**
- **Other agents**
- **The docs as plain text**: `.md` twins, `llms.txt`, `llms-full.txt`, in a table.
- **Let the compiler check its work**

# Concepts · `concepts/`

## How a program runs

### concepts/overview · The parts of a running program
Answers: what are the pieces, and what does each one do? The page every other concept hangs from.
From: 17.1, 17.3, 14, src/runtime/store.ts
Example: a leave request: someone asks, a manager answers days later.
- **Your application is the host**: it starts the program, gives it the functions it may call, and keeps its saves.
- **An instance is one piece of work**: one leave request, with memory and a name of its own; thousands can wait at once and cost only what is stored.
- **The store keeps what waits**: each save goes there; an instance is loaded when something it waits for happens.
- **What happens between asking and answering**: one sequence diagram: host starts it, it saves and leaves memory, the answer comes, it carries on. Then two sentences on each step.
Elsewhere: how to write externs → host; the marks → durable-and-live; what a save holds → awaits-and-commits.

### concepts/host · A program and its host
Answers: how does a program reach a database, an API or a person?
- **The program declares, the host provides**: one extern and its JavaScript function side by side.
- **Two kinds of host functions**: one that answers at once is called directly; one that takes time is `extern live async fn`, and durable code waits for it through a job. One example each.
- **What can pass between them**: JSON, checked on the way in against the declared type.
- **The host decides what a program can do**: no extern, no access; the same program runs in a test with stand-ins.
Elsewhere: keys, host types, constants → reference/externs; repeated calls → awaits-and-commits.

### concepts/durable-and-live · Durable and live code
Answers: what do `ista`, `live` and no mark mean, and which do I write?
- **Two kinds of waiting**: work that must outlive the process, and work that belongs to it. A table: kept where, survives what, used for.
- **Code without a mark**: calculates, never waits, and both kinds call it. Most functions are this.
- **The two never mix**: a socket can't be saved, so the compiler keeps durable code from holding one. One refused example.
- **Handing live work to durable code**: a job, `await runtime.delegate …`: queued with the save, run as live code, its result saved.
- **Starting durable work from live code**: `main` is live and opens a runtime; or your host starts it.
Elsewhere: each mark's exact rules → reference/marks; code generic over the mark → reference/mark-parameters.

### concepts/awaits-and-commits · Awaits and commits
Written.

### concepts/instances-and-messages · Instances and messages
Answers: how does one piece of work find, start and tell another something?
- **Side by side inside one instance**: an async call not awaited yet runs beside its caller and shares its memory.
- **On its own, with `spawn`**: an instance of its own; what it is given is copied; it fails alone. When to choose which, in a small table.
- **Found by its name**: one order, one instance named after it.
- **Telling it something**: calling a function in it, which puts a message into an inbox. A sequence diagram.
- **Waiting for a message**: the inbox keeps what comes before anyone waits.
Elsewhere: every form → reference/instances, inboxes, slots.

### concepts/errors-and-panics · Failures and bugs
Answers: what do I return, and what freezes an instance?
- **A failure is a value**: `Result`, handled where it happens or passed on with `?`.
- **A bug stops the instance**: `panic`, and what panics by itself (an index outside, a missing key).
- **A frozen instance loses nothing**: back to its last save, still holding its messages; fix and retry, or end it. A state diagram: waiting, panicked, finished, terminated.
- **Keeping a bug from spreading**: `runtime.isolate`.
Elsewhere: `try`, own error types, traces → reference/errors.

### concepts/versions · Versions and deploys
Answers: what happens to running work when I deploy?
- **New work runs the new code**: an instance stays on its build while that is kept.
- **When the old build is gone**: the newest build takes an instance over if what it waits in is unchanged and its data still fits; otherwise it is refused and stays saved.
- **Changing a program that is running**: which edits are safe, in a table.
- **Work that never ends**: end and start again at a good moment.

## Values, types and lifetimes

### concepts/values-and-handles · Values and handles
Answers: when do two names mean one thing, and when two?
- **A value is yours alone**: structs, arrays, maps; a function can't change what you pass.
- **A handle leads to one shared thing**: inboxes, futures, shared structs. A small diagram of two names and one cell.
- **Changing the caller's variable is visible**: `&` at the call.
- **Another instance always gets a copy**
Elsewhere: when `clone` is required → reference/copies.

### concepts/types · How types fit together
Answers: how do unions, traits and inference work as one?
- **A type is a set of values**: `Int | String`, `T?`, `"draft" | "sent"`; what fits where follows from this.
- **A test makes a type smaller**: narrowing after `is` or in a `match`, and the compiler's list of cases left.
- **A trait asks what a type can do**: no declaration needed to meet one.
- **Types are worked out, but never guessed**: parameters written, the rest found; no union is invented.
Elsewhere: marks and sendability are properties of types too: one sentence, link to marks.

### concepts/lifetimes · Lifetimes and cleanup
Answers: when does a timer, a call or a message go away?
- **A block lets go of what it holds**: a timer in a block ends with it.
- **Who else holds it keeps it**: returning, storing, capturing.
- **The loser of a race is cancelled**
- **Your own cleanup**: `onExit`.
- **Nothing is dropped by accident**: an unused future is a compile error.

# Tutorials · `tutorials/`

### tutorials/approval · An approval workflow
Written.

### tutorials/payment · A payment that undoes itself
Builds: an order that reserves, charges and books, and undoes what is done when a later step fails.
- **Declare the three services**
- **Write the steps**
- **Undo one step**
- **Undo every step, newest first**
- **Test the failure**
- **See what a crash repeats**
- **The finished program**

### tutorials/agent · An AI agent that waits for people
Builds: a research agent with a model, a slow tool and a person's verdict.
- **Name what the agent uses**
- **Write the loop**
- **Wait for a person**
- **Give it a host**
- **Run it**
- **Kill it while it waits**
- **Test it**
- **Put a real model in**

### tutorials/interactive-form · A form that drives a workflow
Builds: an expense claim: a form in the browser, and durable work that waits for a manager. One simple way to connect the
two, out of plain functions and messages; the page says so, and explains its own words ("screen", "claim").
- **Two parts, and what passes between them**: a sequence diagram: the durable part sends what to show, the browser sends an answer.
- **Write the rules once**: the same check runs in the form and in the durable part.
- **Make the form keep itself up to date**: states and computeds, explained as far as the form needs them.
- **Write the durable part**
- **Check every answer again**: who sent it, whether they may, whether it still applies; the browser can't be trusted.
- **Remember what each person sees**
- **Put the form on a page**
- **Host it**
- **Try it**
- **Test it without a browser**

# Language reference · `reference/`

## Basics

### reference/files-and-names · Files, names and comments
Answers: what may a file hold, and how is it laid out?
From: 2.1, 2.2, 2.3, 5.1
Example: a small file with a struct, a constant and two functions.
- **A file holds declarations**: no code runs at the top level; any order.
- **Indentation makes blocks**: spaces only; `;` between statements on one line.
- **Lists over several lines**: inside brackets a line break ends an item, so commas are optional.
- **How things are named**: PascalCase types, camelCase the rest, `_` for private; the compiler checks it.
- **Comments and docstrings**
Leave out: how a leading operator or a glued sign is read, BOM and line-ending rules, contextual keywords. Reserved words are one line, not a table of modifiers.

### reference/variables-and-constants · Variables and constants
Answers: how do I name a value, and may it change?
From: 7.1, 5.1
- **`let` changes, `const` doesn't**: a constant can't be changed inside either; a handle's contents can.
- **The type is worked out**: and when to write one.
- **Where a name is visible**: blocks, a fresh variable per loop turn, shadowing.
- **Constants of a file**: computed when the program is built, plain functions may be called there; what they can't reach.
Elsewhere: several names at once → destructuring; `clone` → copies; `ista const` → instances; `transient let` → transient-variables.

### reference/built-in-types · Built-in types
Answers: which types does every file have, and where are they explained?
From: 4.1, 19.3, 8.4
- **The types**: one table: type, what it holds, its page.
- **Turning one type into another**: `T(x)` for what can't fail, `T.parse` for what can; nothing converts silently between `Int` and `Float` once stored.
- **`Unit` and `Never`**: nothing to give, and never gets there.
Leave out: conversion through one-element tuples, where primitives are declared.

### reference/numbers · Numbers
From: 3.1, 3.4, 10.2, src/stdlib/math/math.ista
Example: splitting a bill.
- **`Int` is exact at any size, `Float` isn't exact**
- **Division gives a `Float`**: `/`, and the whole division pair `div`/`%`, `floorDiv`/`mod` with one table of a negative example.
- **Ways to write a number**: separators, hex, binary, exponents.
- **Mixing and converting**: `Int + Float`, `Int(x)`, `Int.parse`.
- **Exact decimals**: `Decimal` in three sentences, link to how-to/money.
Leave out: representation limits, exact-destination rules of a literal beyond "a literal fits the type it goes into".

### reference/text · Text
From: 3.1, 19.3, src/stdlib/strings/strings.ista, src/stdlib/regex/regex.ista
Example: a message built for a customer.
- **Strings and templates**: quotes, `${…}`, what can stand in one.
- **Text over several lines**
- **Characters and slices**: counted in characters, negative positions, outside an end.
- **Common functions**: six or so used most, link to the String page.
- **Raw text and tagged templates**
- **Regular expressions**: a literal, `test`, `find`, `replaceAll`.
Leave out: when a slash is a division, escape tables beyond the common four.

### reference/operators · Operators
From: 10.2, 10.3
- **All of them**: one table by strength, tightest first, with an example each.
- **Equality compares contents**: handles by identity; types that can't be equal are refused.
- **Comparisons chain**: `0 <= x < 10`, `in` among them.
- **`and`, `or` and `not`**
- **Changing in place**: `+=` and the rest.
Elsewhere: division → numbers; `?.`, `??`, `!` → optionals; `->` → shared-structs; your own types → operator-functions; `as` → narrowing.

### reference/functions · Functions
From: 6.1, 4.4
Example: a price with shipping.
- **What a function gives back**: its last value; `return` for early exits; when the result type is written.
- **Arguments by position or by name**
- **Defaults**: may use the parameters before them.
- **Any number of arguments**: `...items: Array<T>` and spreading.
- **Parameters don't change**: the caller's value is safe.
- **Async functions**: one paragraph: gives a future, link to awaiting.
Elsewhere: `mut`, `esc` → parameter-words; `using`, `__caller` → context-parameters; patterns as parameters → destructuring; externs.

### reference/blocks-and-conditions · Blocks and conditions
From: 10.1, 11.1
- **`if` gives a value**: every branch one type; without `else` it gives nothing.
- **A block's last line is its value**
- **On one line**: `if … : …`, braces with `;`, and why a `;` after a one-line body is refused.
- **Tests the compiler already knows**: a warning, and the dead branch isn't checked. Three sentences.
Elsewhere: `match` → patterns.

### reference/arrays · Arrays
From: 19.3, 3.1, 3.3, 10.2, src/stdlib/collections, src/stdlib/prelude/prelude.ista
Example: the items of an order.
- **Making and joining**: literals, `[]`, spreads.
- **Reading**: `xs[i]` panics outside, `xs.at(i)` gives `none`; negative positions.
- **Changing**: `push`, `pop`, assigning an item or a slice; only through a `let`.
- **Finding, mapping, sorting**: the usual functions, `sort` and `reverse` work in place.
- **Slices are copies**

### reference/maps · Maps
From: 19.3, 3.1, 3.3
Example: stock by product.
- **Making one**: `["a": 1]`, `[:]`, spreads, later key wins.
- **Reading**: `m[k]` panics, `m.get(k)`, `m.has(k)`; a stored `none` looks like a missing key.
- **Adding and removing**
- **Going through one**: in the order keys were first set.
- **What can be a key**: anything compared by `==`; grouping with `Map.groupBy`.

### reference/ranges · Ranges
From: 19.3, 3.1, 10.2
- **With and without the end**: `0..3`, `0..=3`.
- **Steps, and counting down**
- **Open ends**
- **As a slice**: positions from the end, reversing.
- **As a test**: `x in 1..=5`.

### reference/loops · Loops
From: 11.1, 7.1, 8.4
- **`for` goes through anything with items**: arrays, maps with two names, text, ranges.
- **`while`**
- **Leaving early**: `break`, `continue`, labels for nested loops.
- **Changing what you loop over**: the loop has its own copy.
- **Waiting inside a loop**: each turn saves, in two sentences.

### reference/comprehensions · Comprehensions
From: 10.5
- **An array from a loop**
- **Keeping some of the items**: `if`, and taking apart with `is`.
- **Inside a larger array**: spread one in.
Elsewhere: over a struct's fields → field-loops.

### reference/modules · Modules and imports
From: 13.1, 19.1
- **A file is a module**: importing names, renaming, a whole module.
- **Paths**: `/std`, `/pkg`, relative; other packages in a sentence.
- **What others can see**: everything but `_` names; internal files.
- **What needs no import**: the prelude, and functions found through their arguments' types.
- **Passing names on**: re-exports.
Leave out: how clashing `*` imports and prelude overloads resolve, beyond "the compiler asks at the use".

### reference/dates-and-times · Dates, times and durations
From: src/stdlib/time/time.ista, 3.1
Example: a due date at nine in the morning in Berlin.
- **Durations**: `5d`, `90m`, arithmetic, comparing.
- **A point in time**: `Time`, `time.now()`, adding.
- **What a clock on the wall shows**: `Zone`, `DateTime`, days across a clock change.
- **Reading and writing dates**
Elsewhere: waiting for one → awaiting.

## Your own data

### reference/structs · Structs
From: 5.2
Example: an order.
- **Declaring and building one**: short names, one field without its name.
- **Defaults**
- **A changed copy**: `Order{...order, total: 0}`.
- **Reading and changing fields**
- **Private fields**
- **A struct that holds itself**: only through an optional or a collection.
- **Promising what it can do**: `implements`, two sentences, link to traits.
Elsewhere: getters → methods; types inside → associated-types; spread types → mapped-types.

### reference/methods · Methods
From: 6.2, 5.2, 13.1
- **A function whose first parameter is `self`**
- **A method that changes its value**: `&Order`, called without `&`.
- **Getters**: `fn get full(…)`, read like a field.
- **Functions of the type itself**: `Order.empty()`.
- **Methods for types you didn't write**: where they are visible.

### reference/enums · Enums
From: 5.3
Example: a payment's state.
- **One of several, each with its own fields**
- **Building one**: when the enum's name can be left out.
- **Defaults and lists in a variant**
- **A variant is a function**: `xs.map(Result.Ok)`.
Elsewhere: taking apart → patterns.

### reference/patterns · Match and patterns
From: 11.3, 11.4
Example: the payment again.
- **Every case, checked**: a missing one is an error that names it; `case _`.
- **Variants, structs and tuples**: fields by name, `field is …`, comparisons, `...`.
- **Literals, ranges and alternatives**
- **Arrays**: first, rest, last.
- **By type**: `case Int as n`, on a union.
- **A condition on a case**: `if`, and why it doesn't count towards the list.
- **One test with `is`**: `if r is Ok(value) and value > 0`.
- **A name binds, it doesn't compare**: how to compare with a constant.
Elsewhere: what a test does to a name's type → narrowing.

### reference/tuples · Tuples
From: 4.5
- **A few values together**: written, read by position.
- **Giving back two results**
- **When a struct is better**
- **A tuple of one**: `(x,)`, two sentences.

### reference/destructuring · Taking values apart
From: 4.5, 6.1, 11.3
- **In a declaration**: tuples and structs, renaming, `_`.
- **The other fields**: `...rest`.
- **In a loop and in a parameter**
- **Assigning several at once**: swapping.
- **Only what can't fail**: anything else belongs in `match` or `is`.

### reference/anonymous-structs · Structs without a name
From: 5.2, 4.6
- **A type written in place**: `{ x: Int, y: Int }`, `struct{…}` to build one.
- **The same fields, the same type**
- **A named struct fits one with exactly its fields**: a copy, one way only.
- **Naming one**: an alias or a struct?

### reference/indented-values · Values over several lines
From: 3.2
Example: a service's configuration.
- **Structs, maps and arrays without brackets**: the three side by side with their bracket forms.
- **Nesting them**
- **Where one can start**: after `=`, `return`, a field's `:` or an item's `-`; not inside brackets.
Leave out: how an item's first token is told apart.

## Missing values and failures

### reference/optionals · Values that may be missing
From: 10.4, 4.2, 11.3
Example: a customer who may have no email.
- **`T?` and `none`**
- **Test it, then use it**: `if email is not None`, leaving early.
- **A value in its place**: `??`.
- **Reaching inside**: `?.` and whole chains.
- **Passing a missing value on**: `?`.
- **When you are sure**: `!` panics, and is warned about.
- **There is no optional of an optional**

### reference/errors · Results and panics
From: 12, 10.4
Example: reading an amount, then charging it.
- **A function that can fail returns a `Result`**
- **Handling one**: `match`, `is`, `!`, in one table with when to use each.
- **Passing a failure on**: `?`, and which error types it takes.
- **Your own error types**: a union of them.
- **`try` and `catch`**: a block's failure in one place; what the handler gets.
- **`panic`**: for bugs; what it does to the instance in a sentence, link to the concept.
- **Where an error came from**: `trace`.
Leave out: the table of `try`'s rows beyond `Result`, optional and awaited.

## Unions and narrowing

### reference/unions · Unions
From: 4.2
Example: a contact that is an email address or a phone number.
- **One of several types**
- **Taking one apart**: `match` by type.
- **What all members share**: a common field, a trait's function.
- **Never invented**: branches of different types need the union written.
- **A union or an enum?**: a small table.
Leave out: how members merge, factored forms.

### reference/literal-types · Literal types
From: 4.3
- **A text or number as a type**: `type Status = "draft" | "sent"`.
- **When a literal keeps its exact type**: `const` against `let`.
- **A status is a text, a text is no status**: turning input into one.
- **A field that tells the members apart**: `kind: "circle"`.

### reference/narrowing · Narrowing
From: 11.3, 10.2
Example: an `Int?` handled step by step.
- **A test changes the type below it**: `is`, `== none`, `match`.
- **After leaving early**
- **A variable forgets when it is assigned**
- **What can't be narrowed**: getters, `->`, items, calls; bind it first.
- **Reading a variant's fields after a test**
- **Reading a value at a wider type**: `x as Int?`.

### reference/type-aliases · Type aliases
From: 4.6
- **Another name for the same type**
- **A new type, not a new name**: `struct UserId { value: String }`.
- **Types that contain themselves**: `type Tree<T> = T | Array<Tree<T>>`.
Elsewhere: a type chosen by `match` → type-matches.

### reference/type-inference · How types are worked out
From: 4.4, 7.1, 8.1, 4.2
- **What you write and what is found**: a table: parameters, fields, results, locals, lambdas.
- **From how it is used**: an empty array gets its type from what is put in.
- **From where it goes**: the expected type guides a literal.
- **When branches differ**: one type must hold all; `none` makes an optional.
- **When the compiler asks**: the two usual messages and what to add.
Leave out: the order inference settles in.

## Functions as values

### reference/closures · Functions as values
From: 6.4
Example: filtering and pricing a cart.
- **Writing one in place**: `fn(x): …`, several lines, untyped parameters.
- **What it remembers**: a `const` is copied, a `let` is shared.
- **Passing a named function**
- **The type of a function**: `fn(Int) -> Bool`, async ones, in a parameter and in a field.
- **One that calls itself**
Elsewhere: a function sent to another instance → sendable-values.

### reference/trailing-lambdas · Blocks after a call
From: 6.5
Example: `retry { … }`.
- **The last argument as a block**: and `it`.
- **With parameters**: `xs.reduce(0) fn(acc, x): …`.
- **One call, later**: `spawn purchase(order)`, `onExit log(…)`; what is read when it runs.
- **What a block can't do**: no `return`; `?` leaves the block only.
Leave out: how `{` after a name is parsed, comma messages, the list of operands that need braces beyond "a call inside takes braces".

### reference/overloads · Several functions of one name
From: 6.3, 5.5
- **The arguments choose**
- **The closest one wins**: concrete over generic, narrow over wide, in one table.
- **When two clash**: the error, and what tells them apart.
- **Another name for a function**: `@AliasFor`.
Leave out: tie-breaking among generic overloads.

### reference/context-parameters · Context parameters
From: 6.1, 19.1
Example: a currency that every price function below needs.
- **Asking for something from around you**: `using { currency: Currency }`.
- **Providing it**: `Using{currency: euro} { … }`, passed down by itself.
- **Leaving `using` out**: what a function needs is found.
- **When nobody provides it**: an error, or `none` for an optional.
- **Who called this function**: `__caller`.

### reference/transient-variables · One value for nested calls
From: 7.1
Example: counting paths with a table of answers.
- **Shared by a call and all it calls**: `transient let`.
- **When it is made and let go of**
- **Where it can stand**

## Changing and sharing

### reference/copies · Copies and clone
From: 7.2
Example: a cart before and after a discount.
- **Two holders and a change need a `clone`**: the refused program, the fix.
- **`clone` costs nothing until a change**
- **When it isn't needed**: a last use, a handle, numbers and text.
- **Keeping an argument**: in a shared struct's field.
Leave out: how holders are counted.

### reference/references · Changing the caller's variable
From: 7.3
- **`&` in the parameter and at the call**
- **What can be passed**: variables, fields, items; not a constant, not a slice.
- **Not two overlapping places**
- **Not kept, and not an item to an async function**: copy, change, write back.

### reference/parameter-words · Keeping and changing an argument
From: 6.1, 6.4
Example: a function that sorts its own copy, and one that stores what it gets.
- **`mut`: the function's own copy to change**
- **`esc`: the function keeps the argument**
- **`confined`: it changes nothing else**
- **In a function's type**
- **What the compiler tells you**: it asks for a word that is missing and warns of one too many.

### reference/shared-structs · Shared structs
From: 5.4, 10.2
Example: a counter that two calls raise.
- **Made with `new`, read with `->`**
- **Every copy leads to the same fields**: `==` compares which one it is.
- **The whole value**: `*x`.
- **One shared value**: `Shared<T>`.
- **It stays in its instance**

## Durable code

### reference/programs · Programs
From: 17.1, 13.2, 17.3
- **`main` starts a program**: live, no parameters.
- **Running durable work from it**: `runtime.run`, with the usual two-line `main`.
- **Keeping a runtime open**: `Runtime.open`, `rt.call`.
- **Without `main`**: a host starts functions by name.
- **Several programs in one package**

### reference/marks · Marks
From: 9.1
Example: a function of each mark calling another.
- **Who may call whom**: one table.
- **What code may hold**: a timer, a socket.
- **What takes a mark, and what doesn't**: most functions need none; how to read the message that asks for one.
- **Async functions without a mark**: they take their caller's.
- **Lambdas get theirs from where they stand**
Elsewhere: writing code for both marks, marks in traits → mark-parameters.

### reference/awaiting · Awaiting
From: 14, 6.1, src/stdlib/runtime/runtime.ista
- **`await` waits and saves**: in durable code; in live code it only waits.
- **Waiting for a time**: `time.delay`, `time.at`.
- **An async call starts at once**: until its first `await`.
- **Saving without waiting**: `runtime.commit()`.
- **What a repeated stretch sees**: the same time and random values.
- **How large a save can be**: nesting and a host's budget, two sentences.

### reference/instances · Instances
From: 17.1, 7.1, src/stdlib/runtime/runtime.ista
Example: one instance per order.
- **Named by a key**: `rt.call("order-17") …`; made if there is none.
- **Started from durable code**: `spawn`.
- **Waiting for its end**: `result()`.
- **A panic as an error**: `runtime.isolate`.
- **A constant each instance has for itself**: `ista const`, usually its inboxes.

### reference/sendable-values · What can leave an instance
From: 7.4, 6.4, 8.4
- **Plain data can, handles can't**: a table.
- **Functions that can be sent**: `sendable fn`, and the `let` it can't take along.
- **In generic code**: `T: Sendable`.
- **Values that need no cleanup**: `Inert`, for callbacks kept in a shared struct.

### reference/externs · Externs
From: 17.2, 17.3
Example: a card service.
- **A function the host provides**
- **One that takes time**: `extern live async fn`; the JavaScript side returns a promise.
- **A value the host sets**: read once per instance.
- **A type only the host understands**: `extern sendable struct Queue<T>`.
- **How the host names it**: the key, in three examples.
Elsewhere: what crosses → json-values; a host type that needs cleanup → disposable-types.

### reference/json-values · Values as JSON
From: 17.4, src/stdlib/json/json.ista
- **How each type is written**: one table.
- **Another name, or not at all**: `@JsonName`, `@JsonSkip`, `@JsonBigInt`.
- **What a missing field becomes**
- **A form of your own**: `encodeText`, or `toJson` and `fromJson`.
- **What has no JSON**: functions, handles, most unions.

### reference/jobs · Outside work from durable code
From: 14, 17.2, 12
Example: charging a card.
- **Hand it over, then wait**: `await runtime.delegate charge(…)`.
- **It starts after the save**: so a crash before it starts nothing; it may run more than once.
- **Letting go cancels it**
- **When it fails**: a `Result`, or a panic that is tried again.
- **Or call directly?**: a table of `extern fn` against a job.

### reference/futures · Futures
From: 15.2, 6.1, src/stdlib/futures/futures.ista
Example: three prices asked at once.
- **A value that arrives later**: started now, awaited later, awaited twice.
- **All of them, or the first**: `futures.all`, `allSettled`, `any`, `race`, `timeout`, in a table.
- **It must be used**: letting go cancels.
- **`Future<T, Ista>`**: reading the type.

### reference/inboxes · Inboxes
From: 15.3, src/stdlib/inbox/inbox.ista
Example: votes for a proposal.
- **Send never waits, receive does**
- **Each message goes to one receiver, in order**
- **A message you can take back**: `sendRevertible`.
- **Looking without taking**: `pending()`.
- **How long an inbox lives**

### reference/slots · Slots
From: 15.1
Example: one seat that two calls want.
- **Room for one value**: `put`, `take`, `read` in a table.
- **Who gets it**: the longest waiting.
- **A slot or an inbox?**

### reference/select · select
Written.

## Cleaning up

### reference/disposal · Holding and letting go
From: 16, 7.1
- **What gets cleaned up**: one table: value, what letting go does.
- **Who holds a value**: names, fields, closures, messages.
- **When it happens**: at the block's end, newest first.
- **Letting go early**: `drop`, or a `Shared` set to `none`.
- **Values you must use**: and `_ =` for what you mean to ignore.

### reference/cleanup · Your own cleanup
From: 16, 12, src/stdlib/lifetimes/lifetimes.ista
Example: a reserved seat released unless paid for.
- **At the end of a block**: `onExit`.
- **When a call is cancelled**: `try` and `Cancelled`.
- **Keeping many things until later**: `holder`.
- **What cleanup can't do**: wait; and it doesn't run after a panic.

### reference/disposable-types · A resource of your own
From: 16, 5.4, 17.2
Example: a lease.
- **`dispose` beside a shared struct**
- **What `dispose` may do**
- **A host type the host must be told about**

### reference/weak-references · Watching without holding
From: 16, 15.3
- **`WeakRef` and `deref()`**
- **Knowing when it is gone**: `disposed()`.
- **Parents and children**: why a circle of holders is refused, and the weak link that breaks it.

## Testing and packages

### reference/testing · Tests
From: 18, src/stdlib/testing/testing.ista
- **A test file and a suite**
- **Checking**: `assert`, `assertEq`, `expectPanic`, `!`.
- **Setting something up**: `Setup`, combining several.
- **Many cases from a list**
- **Skipping, focusing, known failures**
- **Running them**: the command and its three options.

### reference/mocks · Standing in for the outside
From: 18, src/stdlib/testing/testing.ista
- **Replacing a function**: `mock`, for as long as it is held.
- **What it was called with**: `calls()`.
- **A clock you move**: `withClock`, `FakeClock`.
- **A host's values and queues**: `handle`, `FakeQueue`.
- **Everything not replaced panics**

### reference/testing-instances · Testing an instance
From: 18
- **Start it, and wait until it waits**: `idle()`.
- **Naming a place**: `@Waypoint`, `reaches`, `waitingAt`.
- **Its end and its state**
- **Crashing at every step**: `spawnCrashingEveryAwait`.

### reference/packages · Packages
From: 13.2, src/stdlib/package/package.ista
- **The manifest**
- **Adding another package**: from Git, from a folder; how it is imported.
- **It is kept in your repository**: `vendor/`, the lockfile, no downloads in a build.
- **Updating and checking**: the commands in a table.
- **What a package can't do**: no scripts, no access but its externs.

### reference/package-copies · Two copies of one package
From: 13.2
- **Each package gets what it asked for**: so two versions can stand side by side, with different types.
- **Sharing one copy**: symlinks, written by `ista add`.
- **Overriding a link of a dependency**
- **Names stay when versions change**: and when they don't.

## Generic code

### reference/generics · Generic functions and types
Answers: how do I write code once for every type, and what may it do with one?
From: 8.1
Example: `Page<T>`: one page of results of anything.
- **A type left open**: a function written once for `Int` and `String`, and what goes wrong without it (copies, or a union that loses the type).
- **The type is found at the call**: from the arguments, or written `parse<Int>(…)`.
- **Structs, enums and aliases take them too**
- **What the body may do**: keep, pass on, compare with `==`; everything else needs a condition, shown refused, then fixed in one line.
- **A default type**: `Result<T, E = Error>`.
- **Checked once, compiled for each type**: errors show at the declaration, no cost at run time.
Leave out: `<` read as a comparison, the order inference settles in, endless instantiation.

### reference/type-conditions · Conditions on a type
Answers: how do I say what a type must be?
From: 8.5, 8.1
Example: the most expensive of some items.
- **After the colon**: a trait (`T: Comparable`), a type (`T: Status`), fields (`T: { price: Float }`): one table with what each lets the body do.
- **More than one**: `&`, and either with `|`.
- **What a caller sees**: the message for a type that doesn't fit.
- **A type inside another**: `T: Status` keeps the caller's exact type; compare with a plain `Status` parameter.
- **A condition between two parameters**: `<U, T: U>`.
- **When the bare form isn't enough**: `extends Point`, `exactly`, `in`, a line each with its page.
Leave out: `within` as a spelling, canonical forms, `_`, alternatives' limits.

### reference/traits · Traits
Answers: how do I ask for what a type can do, and how does a type offer it?
From: 8.2, 13.1
Example: `Priced`: things with a price, and a total over any of them.
- **A list of functions a type must have**
- **Meeting one is having the functions**: nothing to declare; `implements` checks it at the type.
- **Reading a value**: a getter in a trait, met by a field.
- **Functions without a value**: `fn Self.zero() -> Self`, `T.zero()`.
- **Traits with parameters, and `Self`**
- **One trait built on others**: `extends`.
- **Where the functions must stand**: beside the type or the trait, and what to do for two types you don't own: pass a function.
- **Unions meet a trait when every member does**

### reference/any-types · Values of different types together
Answers: how do I keep an `Email` and an `Sms` in one list?
From: 8.3, 11.3
Example: notifiers.
- **`any(Notifier)`**: any value that meets the trait.
- **Generic or `any`?**: one type per call against many in one list; a table.
- **Calling and reading through it**
- **Finding out what is inside**: `match` by type.
- **Which traits can't be used so**: those that take a second `Self` or a static function.

### reference/associated-types · Types a trait asks for
Answers: how does a type name another type that belongs to it?
From: 5.2, 8.2, 8.1
Example: a form field and the data it gives.
- **A type inside a struct**: `type Data = T`, read `Field<Int>.Data`.
- **A trait that asks for one**: and generic code using `F.Data`.
- **With a condition**
- **A parameter or a type inside?**: who chooses it.
- **Give the type argument yourself**: it isn't found through `F.Data`.

### reference/operator-functions · Operators for your own types
From: 10.2, 6.2, 8.4
Example: `Money`.
- **`+` is a function**: `op_add`; one table of operators, functions and traits.
- **Ordering**: one `op_compare` for four operators.
- **Mixed types**: `money * 3`.
- **Reading and writing by key**: `op_index`, `op_setIndex`.
- **Calling a value**: `op_call`.
- **In generic code**: `T: Addable`.
Leave out: what can't be overloaded beyond one sentence.

### reference/built-in-traits · Traits the language uses
From: 8.4, 8.2
Example: a playlist.
- **The traits and what they switch on**: one table.
- **As text**: `toString`, in templates.
- **In a `for` loop**: `iterate`, a cursor, usually another's.
- **From another type**: `T(x)`, and `parse`.
- **An empty one**: `default`.
- **Derived for you**: `Sendable`, `Inert`, `Encodable`, `Decodable`.
Elsewhere: operators → operator-functions; JSON → json-values; `dispose` → disposable-types; `await` → awaitables.

### reference/variance · When one generic type fits another
Answers: why does an `Array<Int>` fit an `Array<Int?>`, and an inbox not?
From: 8.1, 8.3
Example: a box, a sink and an inbox.
- **What only gives values fits a wider one**
- **What only takes values goes the other way**
- **What does both must match exactly**: and what could go wrong if not.
- **Handles always match exactly**
- **Saying it**: `gives` and `takes`, checked.
- **Functions and traits follow the same rule**

### reference/member-parameters · A type that is one of a few
Answers: how do I write code for one member of a union, known at each call?
From: 8.1
Example: `Status`.
- **`S in Status`**: exactly one; compared with `S: Status`, side by side.
- **Its value is its name**: `S` read as text.
- **A union has to be narrowed first**
- **In a struct**: an event and its payload type.

## Structs of any shape

### reference/shapes · Shapes
Answers: how do I write code for any struct that has certain fields?
From: 8.6, 8.5
Example: a total over anything with a `price`.
- **The fields a struct must have**: `S: { price: Float }`, others are welcome.
- **Naming one**: `shape Priced`, `extends`, `Self`.
- **Writing a field needs `exactly`**: why, in one refused example.
- **A condition on every other field**: `[_]: Stringable`.
- **Fields inside fields**
- **A shape, a trait or a struct type?**: one table.

### reference/field-keys · Field names as values
Answers: how do I pass "which field"?
From: 5.2, 8.1, 10.2
Example: sorting a table by a chosen column.
- **`keyof(S)`: the names as a type**
- **`s[key]`: reading and writing the field it names**
- **`S[K]`: the field's type**
- **Several fields at once**: `K: keyof(S)`, `pick(row, "id", "name")`.
- **All names but some**: `keyof(S) - "id"`.
- **The type of a value**: `typeof(settings)`.

### reference/mapped-types · Struct types from other structs
Answers: how do I get "the same fields, but …" without writing them again?
From: 5.2, 10.5, 19.1
Example: a settings struct and its half-filled form.
- **A field for each field**: `{ [F in keyof(S)]: S[F]? }`.
- **Some of the fields**: `Pick`, `Omit`.
- **Extra fields beside them**
- **Building one**: a struct from a loop, `struct{for k, v in ...s: [k]: …}`.
- **A struct that takes in another's fields**: `...S`.

### reference/field-loops · Loops over fields
Answers: how do I do something for every field of any struct?
From: 11.2, 10.5, 5.5
Example: printing a report, then checking a form.
- **Each field with its name**: `for name, value in ...order`.
- **Each turn has its own type**: why the body works on an `Int` and a `String`.
- **Without a value**: `for K in keyof(S)`, calling `S[K]`'s functions.
- **In generic code**: a shape with `[_]`.
- **An array from the fields**

## Types from types

### reference/type-matches · Types chosen by a match
Answers: how do I say "for an array its item, else the type itself"?
From: 4.6, 5.5
Example: the data a form field gives.
- **A `match` on a type**
- **Naming a part**: `infer`.
- **A union goes through one member at a time**: and filtering one.
- **Matching a union whole**
- **Types that go deep**: recursion.
- **A better message for no match**: `@OnEmpty`.

### reference/packs · Functions of any parameters
Answers: how do I wrap a function without knowing its parameters?
From: 8.1, 6.4
Example: `logged(f)`.
- **`...A` stands for a list of types**
- **Taking them and handing them on**
- **Keeping the function's mark**: `Fn<A, R, M, S>`, read part by part.
- **What can't be done with one**

### reference/type-operators · Combining and subtracting types
From: 4.2
- **All but some values**: `Int - 0`, `T - None`.
- **Both at once**: `T & any(Stringable)`.
- **Where they come from**: narrowing makes them; reading one in a message.
Leave out: precedence beyond one table line, exact pairing rules.

## For library authors

### reference/mark-parameters · Code for either mark
Answers: how does one function serve durable and live code?
From: 9.2, 9.3, 9.1
Example: `retry`.
- **An async function without a mark already does**
- **A mark as a parameter**: `M fn each<…, M: Persistence = Never>`, `K async fn`.
- **In a trait**
- **What generic code may hold**: a caller answers for its type arguments; `DataKind`.

### reference/awaitables · Something of your own to wait for
From: 15.2, 19.1
Example: a barrier that opens once three have arrived.
- **`onAwait` makes a type awaitable**
- **A resolver answers a wait**: once.
- **Cancelled waits**: `onCancel`.
- **Racing safely**: `Resolver.at`, against a callback.

### reference/annotations · Annotations
From: 5.5, 5.1
Example: table and column names on a struct.
- **A value attached to a declaration**
- **The ones the language has**: a table.
- **Your own**: any struct, computed at build time.
- **Reading one**: `annotation<…>()`, per field in a loop.
- **The name of a type**: `TypeName`.

### reference/own-messages · Compiler messages of your own
From: 5.5
Example: a trait for table rows.
- **A trait that isn't met**: `@OnUnmet`.
- **A result left unused**: `@MustUse`.
- **A function to stay away from**: `@Warn`, and `@BlocksRelease`.
- **Code not written yet**: `todo()`.

### reference/glossary · Glossary
- **Running**, **Values**, **Types and code**: each term in one line with its page.

# How-to · `how-to/`

Every page: when it comes up and the short answer, the code, then the variations named here.

## Waiting
### how-to/deliver-events · Deliver an event to running work
- **An inbox and a function that fills it** · **Calling it from your server** · **An answer for the caller** · **Say "received" only once it is saved**
### how-to/deadlines · Set a deadline
- **One deadline over several waits** · **Until a time of day**
### how-to/reminders · Send reminders
- **Less and less often** · **At nine in the morning** · **Then ask somebody else**
### how-to/schedule · Run something on a schedule
- **Choosing the next time** · **After a long stop** · **Starting it once** · **Or let your host do it**

## Outside calls
### how-to/call-an-api · Call an API or an AI model
- **Declare it** · **Answer it in the host** · **A model** · **A stream of answers**
### how-to/retry · Retry a failing call
- **Only a failure is tried again** · **For days** · **When you have given up**
### how-to/idempotent-calls · Make a call safe to repeat
- **An id for a job** · **Choosing the key** · **The key a direct call is given** · **When the service takes none** · **Testing it**
### how-to/parallel · Run work in parallel
- **Different things at once** · **Not all of them** · **A few at a time** · **In instances of their own**
### how-to/cancel · Cancel work
- **Stopping one early** · **Undoing what was done** · **From outside** · **A job on its way**

## Data
### how-to/json · Read and write JSON
- **Names that differ** · **Several shapes** · **Data of no known shape**
### how-to/validate · Refuse bad input
- **Every problem at once** · **A type that can't be wrong** · **Input from outside**
### how-to/money · Calculate with money
- **Rounding once** · **Dividing without losing a cent** · **The currency with the amount** · **In and out**

## Testing
### how-to/test-time · Test work that takes days
- **Moving the clock** · **Many days in a row** · **Starting on a certain day**
### how-to/mock · Replace an outside call in a test
- **The function that delegates** · **Different answers over time** · **An answer that never comes** · **The same for many tests**
### how-to/test-crashes · Test that a crash changes nothing
- **Running each step twice** · **Every test this way** · **What can't differ** · **Jobs**

## Hosting
### how-to/node-host · Write a host in Node.js
- **The program** · **Building it** · **A place for saves** · **The functions it asks for** · **Turning instances over** · **A web server** · **Running it** · **When a function of yours fails**
### how-to/own-store · Keep instances in your database
- **Over SQLite** · **Over a network** · **Several servers** · **Deleting what is done**
### how-to/limit-code · Limit what code can do
- **What it can reach** · **How long it runs** · **How large it gets** · **For one run**

## In the browser
### how-to/browser · Run a program in the browser
- **Setting it up** · **The page as the host** · **What a page can run**
### how-to/reactive-state · Keep values up to date on a page
A library of the std, `/std/reactives`, not a part of the language.
- **A state is set, a computed follows** · **Reading is a call** · **Running something when a value changes** · **One state for one fact** · **Only live code has it**

## In production
### how-to/observe · Log, and see where work waits
- **Logs** · **Where it stands** · **A status for your users**
### how-to/deploy · Deploy a new version
- **Adding a build** · **Serving the old one** · **When an old build can go** · **A bug in the old version** · **Work that never ends** · **A smaller build**
### how-to/fix-frozen · Repair a frozen instance
- **Making one freeze** · **Looking at it** · **Fixing the cause and trying again** · **Ending it** · **When the program is wrong** · **Being told**
### how-to/share-code · Share code between packages
- **Making the package** · **From a folder beside it** · **From Git** · **Host functions in a package** · **Before others use it**

# Tools · `tools/`

### tools/cli · The ista command
- **init** · **check** · **fmt** · **test** · **run** · **build** · **add, remove, update, vendor, verify** · **lsp** · **In CI**
### tools/compiler-errors · Reading compiler errors
- **What a message holds**, then the ones met first: **A future that goes nowhere** · **A case left out** · **A misspelled name** · **A value where nothing may be** · **Durable code called from plain code** · **A copy you didn't ask for** · **A call in a short form** · **The numbers**
### tools/editors · Editors
- **VS Code** · **Neovim** · **Helix** · **Any other editor** · **When it doesn't work**
### tools/runtime-api · JavaScript API: running programs
- **createRuntime** · **A deployed program** (activate, start, outcomeText, what a host can start) · **States** · **Your functions** (those that answer later) · **ista/live** · **ista/store** · **ista/clock** · **ista/json** · **Refusals**
### tools/tooling-api · JavaScript API: building tools
- **ista/formatter** · **ista/documentation** (checking examples, coloring code, describing modules)
