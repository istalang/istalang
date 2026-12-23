---
description: which rules of spec 13 to 16 (modules, packages, persistence, concurrency, lifetimes) the docs outline covers, and the sentences to add where it doesn't — read when correcting the outline or writing those pages
owner: reviewer
status: active
applies_to: website
last_verified: 2026-12-23
last_updated: 2026-12-23
tags: [docs, outline, review]
---

# Spec 13 to 16 against the outline

A second opinion: check a finding before acting on it. Pages are named by slug under `reference/` unless a folder is given.
"Probed" means compiled or run with this worktree's `ista`.

## Rules

| Spec | Rule | Verdict | Outline: page, section | Weight |
| --- | --- | --- | --- | --- |
| 13.1 | One module per file; a build is the whole set, never changed in part | covered | modules, A file is a module; concepts/versions | |
| 13.1 | Everything at the top level is exported but names with `_` | covered | modules, What others can see | |
| 13.1 | Passing on: `export a`, and also `export a as b`, `export *` | thin | modules, Passing names on: only the first form | should |
| 13.1 | A name passed on isn't usable in the module itself | covered | modules, Passing names on | |
| 13.1 | Conflicting or repeated exports by several paths | not for users | rare; the message says it | |
| 13.1 | A file or folder with `_` is internal to its package | covered | modules, What others can see | |
| 13.1 | Import forms: list, `as`, `* as m` | covered | modules, A file is a module | |
| 13.1 | `import *` brings every name in | thin | modules: only its clashes appear, under Leave out | should |
| 13.1 | Several forms in one list: `(* as json, encode)` | thin | modules | skip |
| 13.1 | Two imports of a name, or an import and a declaration, clash (4006, 4007) | missing | modules | should |
| 13.1 | A clash through `*` is reported only at the use | covered | modules, Leave out: "the compiler asks at the use" | |
| 13.1 | `/std`, `/pkg`, `/lib`, `./`; no extension; bare `'json'` is no module | covered | modules, Paths | |
| 13.1 | `../` works, but not out of the package | thin | modules, Paths: only `./prices` | should |
| 13.1 | Any root but `/std`, `/pkg` and `/ista` can be a link; letters allowed in a path | thin | packages; modules | skip |
| 13.1 | The package root is the nearest folder with `package.ista` | thin | packages: a term's clause only; tools/cli | should |
| 13.1 | A package imports only its own links, never those of its dependencies | missing | packages | should |
| 13.1 | The formatter shortens paths | not for users | it happens by itself | |
| 13.1 | Which files `ista check` takes | thin | tools/cli, check: "the package"; a folder with its own `package.ista` is left out | skip |
| 13.1 | Files may import each other | covered | modules, A file is a module | |
| 13.1 | A function comes along with its argument's type | covered | modules, What needs no import; methods | |
| 13.1 | It doesn't for an alias of a union or literals, for a list of your type, or for a struct without a name | missing | modules; methods; type-aliases says it "belongs to the type" | must |
| 13.1 | A function of yours equal to one of the type's own is an error where declared (5105) | missing | methods; overloads, When two clash, speaks of two of yours | should |
| 13.1 | `m.f(x)` looks only in `m` | not for users | follows from the form | |
| 13.1 | Externs are bound by module and name | covered | externs, How the host names it | |
| 13.1 | The prelude needs no import | covered | modules, What needs no import | |
| 13.1 | A top-level name can't be a prelude name; a function may join as an overload (4008) | missing | modules | must |
| 13.1 | Test modules see private names; only a test imports a test | covered | modules, What others can see | |
| 13.2 | The manifest is an ordinary checked module | covered | packages, The manifest | |
| 13.2 | It imports only `/std`, its constants call no function | missing | packages | skip |
| 13.2 | Required fields: name, version, `ista`, license; `programs`, `links` | covered | packages, The manifest | |
| 13.2 | Optional fields: description, authors, keywords, homepage | missing | packages, The manifest | should |
| 13.2 | A Git package without a license file is refused | missing | packages; how-to/share-code, "a short list" doesn't name it | should |
| 13.2 | `Source.Git(url, ref, dir)`: a tag, branch or commit; a package in a subfolder | thin | packages, Adding another package | should |
| 13.2 | `Source.Path`, `Source.Symlink` | covered | packages; package-copies | |
| 13.2 | No version ranges: a dependency is exactly what is written | missing | packages | should |
| 13.2 | A program's name and entry | covered | programs, Several programs in one package | |
| 13.2 | Names by path; an update renames nothing, a move does | covered | package-copies, Names stay | |
| 13.2 | Two paths are two copies with distinct types | covered | package-copies, Each package gets what it asked for | |
| 13.2 | A chain of links that comes back to itself; `Path` inside a dependency | not for users | rare; the message says it | |
| 13.2 | Overriding a dependency's link | covered | package-copies, Overriding | |
| 13.2 | `add` and `update` share compatible copies and say so | covered | package-copies, Sharing one copy | |
| 13.2 | What "compatible" means: same major, and same minor below 1.0 | thin | package-copies, Sharing one copy | should |
| 13.2 | Sharing renames the functions of the copy that goes | missing | package-copies, Names stay | should |
| 13.2 | An incompatible symlink is an error | missing | package-copies | skip |
| 13.2 | The lockfile's own structure, the hash, what is copied | not for users | how the tool works | |
| 13.2 | `vendor/` and the lock are committed; builds download nothing; stale is an error | covered | packages, It is kept in your repository | |
| 13.2 | A changed file in `vendor/` is found by `ista verify` alone | thin | packages: "refuses to run when they don't match" reads as if a build found it | should |
| 13.2 | Source only, no install scripts | covered | packages, What a package can't do | |
| 13.2 | `add` and `update` list the externs of a new package | missing | packages, What a package can't do | should |
| 13.2 | Fetching uses the system's `git` and its sign-in | covered | tools/cli, Packages | |
| 13.2 | Refused trees, URLs and hosts; the editor's view of vendored files | not for users | security of the tool | |
| 13.2 | The commands; `add` without `#ref` takes the newest stable tag | thin | packages, Updating: names only; how-to/share-code | should |
| 14 | `await` only in an `async fn`; every one saves in durable code, resolved or not | covered | awaiting, `await` waits and saves; concepts/awaits-and-commits | |
| 14 | The first `await` in a call you started saves nothing; your own next one saves both | thin | awaiting, An async call starts at once | should |
| 14 | `runtime.commit()` | covered | awaiting, Saving without waiting | |
| 14 | Waiting at any depth of calls is kept | covered | awaiting | |
| 14 | Calls nest at least 1,000 deep; deeper panics | missing | functions; errors, `panic`, has the list | should |
| 14 | A segment is atomic | covered | concepts/awaits-and-commits | |
| 14 | A call can be stopped only at an `await` | covered | how-to/cancel, Stop one early | |
| 14 | `now()` and `random` repeat | covered | awaiting, What a repeated stretch sees | |
| 14 | Only what can be reached is saved; sharing survives | covered | awaiting, How large; shared-structs | |
| 14 | Budgets: fuel and size | covered | how-to/limit-code | |
| 14 | 256 levels of nesting | covered | awaiting, How large a save can be | |
| 14 | Extern effects can repeat; the effect key | covered | concepts/awaits-and-commits; how-to/idempotent-calls | |
| 14 | A job starts after the save, runs at least once, result as JSON, arguments sendable | covered | jobs | |
| 14 | Letting go withdraws a job; it loses a `select` like a call | thin | jobs, Letting go cancels it: true under `ista run`, but in a host that activates, no timer goes off while a job runs (17.3) | must |
| 14 | A job that panics runs again | covered | jobs, When it fails | |
| 14 | Versions: first build, take-over, what may change, defaults | covered | concepts/versions | |
| 14 | A function value goes only to the same program | not for users | nobody can write the other case | |
| 15.1 | `put`, `take`, `read` and what each waits for | covered | slots, Room for one value | |
| 15.1 | Each gives a future, so `slot.put(v)` alone is an error, also on an empty slot | missing | slots | should |
| 15.1 | One queue, longest waiter first | covered | slots, Who gets it | |
| 15.1 | At once when it can; a `take` only once awaited | covered | slots, Who gets it | |
| 15.1 | Awaiting a ready one still saves | covered | awaiting | |
| 15.2 | A future resolves once and stays resolved | covered | futures, A value that arrives later | |
| 15.2 | Resolvers: `resolve`, `tryResolve`, dropped, `onCancel`, `Resolver.at`, `Resolver.of` | covered | awaitables | |
| 15.2 | The order of things that resolve together; who holds a resolver | not for users | awaitables, Leave out | |
| 15.3 | `create`, `send`, `receive`, `pending`; `send` never waits | covered | inboxes | |
| 15.3 | Order, one receiver each, the one waiting longest | covered | inboxes, Each message goes to one receiver | |
| 15.3 | A receive that loses takes nothing | covered | inboxes; select | |
| 15.3 | Revertible messages, final once read | covered | inboxes, A message you can take back | |
| 15.3 | `Revertible.holding`, a host's revertible queue | not for users | for makers of hosts' queues; std/inbox has it | |
| 15.3 | An inbox goes with its last holder, its messages with it | covered | inboxes, How long; disposal | |
| 15.3 | Noticing the other side is gone: `WeakRef` with `disposed()` in a `select` | covered | weak-references, Knowing when it is gone | |
| 15.3 | No message comes after `disposed()` | missing | weak-references | skip |
| 15.3 | Queues that outlive instances belong to the host | thin | inboxes; mocks names `FakeQueue` unexplained | skip |
| 15.4 | Cases top to bottom, all before any wins | covered | select, What a case can wait for | |
| 15.4 | The first to happen wins; listed order when already ready; no turns | covered | select, The first to happen wins | |
| 15.4 | Losers let go before the body; an outer future survives | covered | select, Losing cases are cancelled | |
| 15.4 | The winner's things live to the block's end | covered | select, Losing cases are cancelled | |
| 15.4 | One type; `as` for a value that must be used | covered | select | |
| 15.4 | A deadline made once, before the loop | covered | select; how-to/deadlines | |
| 15.4 | Without `await`: `else`, works in any function, takes nothing | covered | select, Checking without waiting | |
| 16 | What is disposable; only shared structs and host types can be | covered | disposal; disposable-types | |
| 16 | `dispose` in the type's file, never called by you, not async | covered | disposable-types | |
| 16 | `dispose` needs `ista` where the type holds an inbox (5609) | thin | disposable-types: "send a message", example without the word | should |
| 16 | How holders are counted; frozen constants | not for users | how the runtime works | |
| 16 | Who holds: variables, fields, items, closures, unread messages | covered | disposal, Who holds a value | |
| 16 | Assigning a variable or field lets go of the old value | missing | disposal, When it happens; how-to/deadlines uses it | should |
| 16 | Nameless values go at the line's end | covered | disposal, Who holds a value | |
| 16 | The same for a header, `if` or `match` | not for users | too fine | |
| 16 | A waiting receive keeps its inbox | missing | inboxes, How long | skip |
| 16 | Transients held by futures; callbacks; running calls | not for users | rare; the compiler refuses | |
| 16 | Values you must use, and what holds one | covered | disposal, Values you must use; futures | |
| 16 | The last line of a function is its result, so a forgotten `await` there is reported at the caller | missing | futures, It must be used | should |
| 16 | `_ =` ignores a `Result`, never something that needs cleanup | covered | disposal, Values you must use | |
| 16 | `drop`, and no use after it | covered | disposal, Letting go early | |
| 16 | `drop` not for a plain parameter, a captured variable, a constant or plain data (5705) | missing | disposal, Letting go early | should |
| 16 | `drop` lets go of this holder only | thin | disposal, Letting go early | should |
| 16 | Newest first, at the block's end | covered | disposal, When it happens | |
| 16 | Holder before what it holds; saved with the step | not for users | what one expects | |
| 16 | A circle with something that needs cleanup is refused; one of plain data isn't | covered | weak-references, Parents and children | |
| 16 | The fix is a `WeakRef` to the parent | wrong | weak-references, Parents and children: refused unless the parent itself has a `dispose` (5101, probed) | should |
| 16 | What disposing does, value by value | covered | disposal, What gets cleaned up | |
| 16 | A slot among them | missing | disposal, What gets cleaned up | skip |
| 16 | `WeakRef(x)`, `deref()`, `disposed()`, never sent | covered | weak-references | |
| 16 | Two weak references are equal for one value | missing | weak-references | skip |
| 16 | A `Shared` set to `none` | covered | disposal, Letting go early | |
| 16 | `await try … catch` gets `Cancelled`; no waiting in it | covered | cleanup, When a call is cancelled | |
| 16 | The first call of an instance is never cancelled | covered | cleanup, When a call is cancelled | |
| 16 | Cancelled even when its wait was already decided; round order of handlers | not for users | too fine | |
| 16 | `onExit`: every way out, reads late, kept in a name, not after a panic | covered | cleanup | |
| 16 | `holder`, `start`, `hold onExit` | covered | cleanup, Keeping many things | |
| 16 | A holder can be returned, and what it keeps goes on | missing | cleanup, Keeping many things | should |

## Gaps

### Must

**reference/modules · What needs no import**, add:

> It works for the struct or enum a type is, not for an alias: `Status` is only text, so its file isn't looked at, and neither
> is it for an `Array<Order>` or a struct without a name. Import those functions by name.

```ista
# orders.ista
type Status = "draft" | "sent" | "paid"
fn label(self: Status) -> String: `is ${self}`

# another file
from './orders' import Status, label     # without `label`: "Status has no field or method 'label'"
fn shown(s: Status) -> String: s.label()
```

Probed: 5214 without the import, for `Status` and for `fn sum(self: Array<Order>)`.

**reference/methods · Methods for types you didn't write**, change the end to: "those in the file of a struct or an enum come
along by themselves; those on an alias of a union, or on a list of your type, are imported by name."

**reference/type-aliases · Another name for the same type**: "A function declared on the alias belongs to the type" reads as
if it came along. Say: "A function declared on the alias takes every value of the type; other files import it by name."

**reference/modules · What needs no import**, add:

> A prelude name can't name your own struct, constant or import at the top level: `struct Error` and `const start` are refused
> ("'Error' is already a prelude name"). A function may share one, as another overload, and a variable inside a function may
> use one.

**reference/jobs · Letting go cancels it**, add, and repeat in one clause at how-to/deadlines, Opening:

> In a host of your own, no timer of the instance goes off while its job runs, so a `select` with `time.delay` can't cut a
> slow job short. Give the request its time limit in the host's function.

Source: 17.3, "waits for the host's answers its jobs await"; the current how-to/cancel, how-to/node-host and tools/runtime-api
say it. The outline has it only on how-to/deliver-events and how-to/node-host. Not run here.

### Wrong

**reference/weak-references · Parents and children** (should). `WeakRef<T>` takes only something that needs cleanup itself. A
plain shared struct that merely holds an inbox isn't that: "Parent doesn't satisfy Disposable: it needs 'dispose'". So "the
child keeps a `WeakRef` to the parent" doesn't compile for the case described. Replace by:

> the child keeps a `WeakRef` to what it needs of the parent, here its inbox. For one to the parent itself, the parent needs a
> `dispose` of its own; see disposable-types.

```ista
shared struct Room { news: Inbox<String>, guests: Array<Guest> }
shared struct Guest { name: String, news: WeakRef<Inbox<String>> }   # `room: Room` here is refused
ista fn enter(room: Room, name: String):
  room->guests.push(new Guest{name, news: WeakRef(room->news)})
ista fn say(guest: Guest, text: String): guest->news.deref()?.send(text)
```

Refused with `room: Room`: 5721, at the `push`. The block's first section, "For anything that needs cleanup", should add "a
shared struct only if it has a `dispose`".

### Should

**reference/modules**
- *A file is a module*: "`import *` brings in every public name; `import * as prices` is clearer in a file with several."
  "The same name imported twice, or imported and declared, is an error: rename one with `as`."
- *Paths*: a row for `../billing/tax`, one folder up; it can't leave the package.
- *Passing names on*: "`export now as currentTime` under another name, `export *` for all of them."

**reference/methods · Methods for types you didn't write**
- "A method the type already has can't be declared again with the same parameters: `fn trim(self: String)` is refused as
  'takes the same parameter types as another', though the other stands in the standard library. With other parameters it is
  one more overload."

**reference/packages**
- *Opening*: "The package is the nearest folder, here or above, with a `package.ista`; a folder inside with its own is another
  package."
- *The manifest*: "Optional: `description`, `authors`, `keywords`, `homepage`."
- *Adding another package*: "Written `Source.Git(url: "github.com/owner/router", ref: "v1.4.2")`, where `ref` is a tag, a branch
  or a commit, and `dir` the folder if the package isn't at the top of its repository. `ista add` takes `…#ref`; without one it
  picks the newest release tag, or the default branch when there is none." "There are no version ranges: you get what is
  written, until `ista update`." "You can import only packages your own manifest links, not those your packages link."
- *It is kept in your repository*: "A build notices a link that isn't fetched; a file edited in `vendor/` only `ista verify`
  notices, so run it in CI." Probed: `check` passes after such an edit, `verify` says "differs from what was vendored".
- *What a package can't do*: "`ista add` and `ista update` list the externs of each package they fetch: what your host would
  have to give it."
- *What a package can't do*, and how-to/share-code, *Before others use it*: "It needs a license file beside `package.ista`;
  `ista add` refuses it otherwise" ("it has no license file").

**reference/package-copies**
- *Sharing one copy*: "Compatible means the same first number, or below 1.0 the same first two; the highest version is kept."
- *Names stay when versions change*: "Sharing moves a copy too: its functions take the path of the one that stays, which
  `ista add` prints, so look for instances that wait in it first."

**reference/awaiting · An async call starts at once**
- "Its first `await` doesn't save: it hands control back to you, and your next `await` saves both. So a crash before that
  repeats your lines above the call too."

```ista
chargeCard(id)
const reminder = remind(id)     # runs to its first `await`; nothing is saved yet
await time.delay(1h)            # saves both
```

**reference/errors · `panic`** (the list), one clause in **functions**
- "A function that calls itself too deeply panics: a depth of 1,000 always works; for more, use a loop." Message: "A call nests
  deeper than the runtime allows."

**reference/futures · It must be used**
- "On a function's last line a call without `await` is no error there, since it is the function's result; the caller is told
  instead, and gets a future where it expected a value. Write `await` on the last line too."

**reference/slots · Room for one value**
- "Each gives a future, so write `await slot.put(name)`: `slot.put(name)` alone is an error, even when the slot is empty."

**reference/disposal**
- *When it happens*: "Assigning a variable or a field lets go of what it held: `reminder = remind(id)` stops the old reminder."
  Probed: the old call's `onExit` runs at the assignment.
- *Letting go early*: "`drop` lets go for this variable only; what a list or another variable holds too goes on. It works on a
  variable of the function, not on a plain parameter, one a closure uses, or a plain value such as a number."

**reference/disposable-types · `dispose` beside a shared struct**
- "A type that holds an inbox or a future needs the mark: `ista fn dispose(self: Seat): self->freed.send(self->table)`."

**reference/cleanup · Keeping many things until later**
- "A holder can be returned or stored, and what it keeps goes on as long: `fn … -> Holder<Ista>`."

## Root causes

- The outline tells what each construct does where it works; the gaps are mostly at its edge, where a second rule meets it: a
  method and an alias, a job and a timer, a `WeakRef` and a plain shared struct.
- "Needs cleanup" stands for two things: a value that is cleaned up itself (`Disposable`), and one that only holds such a value.
  `WeakRef` takes the first, the rule against circles speaks of both. Keep them apart in words.
- Not the outline's: `drop` on a future parameter says "write 'mut' or 'esc' to own it", and both are then refused for a future
  (5705, then 5185). A message to correct in the compiler; nothing was filed.
