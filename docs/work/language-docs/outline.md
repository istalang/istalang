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
- **Every section says what it covers.** Its line holds the facts, the names and the values the section must give, so that
  two writers would write the same section. A writer adds the explanation and the example, not another fact (but see rule 4 below).
- **An example is compiled with the shop's own declarations before its page is written.** A form that works on an `Int` may be
  refused for an `Order` with its list of items, and the reader meets the second.
- `Example` is what the page's code is about. `Must warn` is a caution or a sentence that may not be left out. `Elsewhere` is
  what the page only names, with a link to the page that has it. `Leave out` is told nowhere.
- `From` is the specification's sections (and other files) a page is written from.

# How the pages stay one work

Six rules, for whoever writes them:

1. **One writer for each group, never for each page.** A group is a section of the sidebar with a heading. Its writer
   writes the group's pages in order, in one session, and so knows what it has said.
2. **Concepts first, then the language, group by group, then tutorials, how-to and tools.** Later writers are given the
   finished text of start and concepts, and of the pages their page names under `Elsewhere`, where those are finished.
3. **What a writer is given:** `website/WRITING.md`; this whole outline; the references of the page (`From`, or its front
   matter); the older text it takes over (below); the finished pages of rule 2.
4. **The older text is a source of facts, not a draft.** Its measured outputs, commands, warnings and checked examples are
   kept; its order, length and wording aren't. A fact it has and the block lacks stays only where a reader of that section
   would otherwise be misled. Where it and the specification differ, the specification wins.
5. **Checks before a page counts as written:** its sections are those of its block, in order; every fact its block names is
   there, and its warnings; every example compiles; every link leads somewhere; the words are those of the tables below. A
   writer who finds the block wrong or impossible asks the session that wrote it, and doesn't write around it.
6. **One session reads every page in order at the end,** for what is said twice, said differently or used before it is
   explained, and corrects it. It is the session that wrote this outline.

## One word for one thing

It holds for the four finished pages too, which the last reading brings in line.

| Say | For | Never |
| --- | --- | --- |
| program | the Ista code a host runs | app, script |
| host | your application, which runs programs | server, engine, platform |
| instance | one running piece of durable work, with its own memory and name | workflow instance, process, run, context |
| workflow | the everyday word for work of several steps that waits, in two tutorial titles and on the start pages | a name for an instance or for durable code |
| durable code, live code, plain code | code marked `ista`, marked `live`, unmarked | workflow code, simple code, normal code |
| save (verb and noun); "commit" on the page that introduces it, and in names such as `runtime.commit` | what every `await` in durable code does | persist, snapshot, checkpoint |
| step | the code from one save to the next; "segment" on the page that introduces it | transaction, turn |
| repeat | code or a call that runs again after a crash | replay, re-execute |
| freeze, frozen | what a panic does to an instance | crash, fail, suspend |
| crash | the process stopping without warning | failure |
| hold, let go of | keep a value alive, and stop doing so | own, dispose, free, release |
| job | live code handed over with `runtime.delegate` | task, activity |
| call, message, event | calling a function; what is put in an inbox; something that happened outside | signal |
| fits | a value may go where a type is expected | is assignable to, conforms to |
| meets | a type has what a trait or a shape asks | implements, satisfies |
| trait, shape, condition | functions asked for; stored fields asked for; either, on a type parameter | interface, constraint, bound |
| missing | what `none` means | null, absent, empty |
| build | a compiled program; "version" for the code as people speak of it | artifact, bundle |

## Which page explains a term

The first page to use a term as a word of its own explains it, in the words here, and every later page uses it as known.
An earlier page that can't avoid it says it in a clause of plain words and links. The glossary is made of this table.

| Term | Explained on | Meaning |
| --- | --- | --- |
| host | concepts/overview | the application that runs a program, gives it functions and keeps its saves |
| instance | concepts/overview | one running piece of durable work, with its own memory and name |
| store | concepts/overview | where a host keeps what is saved |
| extern | concepts/host | a function or value the program declares and the host provides |
| job | concepts/durable-and-live | live work that durable code hands over and whose result is saved |
| mark | concepts/durable-and-live | the word `ista` or `live` before a function: the kind of code it is |
| commit, segment | concepts/awaits-and-commits | a save at an `await`; the code between two of them |
| spawn | concepts/instances-and-messages | to start a new instance from durable code |
| inbox | concepts/instances-and-messages | a queue of messages inside an instance |
| panic, frozen | concepts/errors-and-panics | the stop a bug causes; what the instance then is, until someone retries or ends it |
| build | concepts/versions | one compiled form of a program, which its instances stay on |
| value, handle | concepts/values-and-handles | data that is copied when given away; a value that leads to one shared thing |
| union | concepts/types | a type whose values are those of several types |
| narrowing | concepts/types | knowing a smaller type after a test |
| trait | concepts/types | a list of functions a type must have |
| hold, holder | concepts/lifetimes | to keep a value alive; the function that keeps many until it goes itself |
| module, package | reference/modules, reference/packages | one file; a folder with a `package.ista` |
| variant | reference/enums | one of the forms an enum's value can take |
| pattern | reference/patterns | what a `case` or `is` compares a value with, naming its parts |
| optional | reference/optionals | a type with `?`: a value or `none` |
| literal type | reference/literal-types | a type with one value, such as `"draft"` |
| lambda, closure | reference/closures | a function written in place; the same, with the variables it remembers |
| trailing block | reference/trailing-lambdas | a function in braces after the call it is given to |
| overload | reference/overloads | one of several functions with the same name |
| context parameter | reference/context-parameters | a value a function takes from around its call, with `using` |
| reference | reference/references | the caller's own variable, passed with `&` for one call |
| shared struct | reference/shared-structs | a struct made with `new`, whose copies all lead to the same fields |
| sendable, inert | reference/sendable-values | able to go to another instance; holding nothing that needs cleanup |
| key | reference/externs | the name by which a host finds a function: file, name, parameter types |
| future | reference/futures | a value that arrives later |
| slot | reference/slots | a place for one value, where senders and takers wait |
| cleanup | reference/disposal | what happens to a value once nothing holds it |
| suite, setup | reference/testing | a function that lists tests; one that prepares for a test and tidies up after it |
| waypoint | reference/testing-instances | a name for a place where an instance waits |
| type parameter, type argument | reference/generics | a type left open in a declaration; the type put there |
| condition | reference/type-conditions | what a type parameter must be |
| `extends`, `within`, `in`, `exactly` | reference/type-conditions | has these functions or fields; every value is one of these; is one member of this union; is this very type |
| associated type | reference/associated-types | a type that belongs to another and is read from it |
| shape | reference/shapes | a list of fields a struct must store |
| mapped type | reference/mapped-types | a struct type made from another's fields |
| pack | reference/packs | a type parameter that stands for a list of types |
| resolver | reference/awaitables | what answers a wait |
| annotation | reference/annotations | a value attached to a declaration with `@` |

## One world of examples

Pages take their examples from one small shop, so that a reader knows the names. A page's `Example` line says where it
leaves the shop: approvals, a form, tickets and rooms. People are Sam, who asks, and Dana, who decides. Amounts are whole
euros in an `Int`; cents and `Decimal` appear only where money is the subject. These are the declarations, spelled so wherever
they appear:

```ista
struct Item { name: String, price: Int }
struct Order { id: String, items: Array<Item>, total: Int }
struct Customer { name: String, email: String? }
enum Payment { Paid(by: String, amount: Int), Declined(reason: String), Expired }
type Status = "draft" | "sent" | "paid"

extern fn findOrder(id: String) -> Order?
extern fn sendInvoice(order: Order)
extern fn sendEmail(to: String, text: String)
extern live async fn charge(id: String, total: Int) -> Result<String>   # gives the receipt's number

ista const payments = Inbox.create<Int>()
ista fn paid(euros: Int): payments.send(euros)
ista async fn place(order: Order) -> String: …                          # invoices, waits for the payment, ships
```

- A page may leave out fields it doesn't use, and give an order a `customer: Customer` where it needs one. It never uses one of
  these names for anything else. An instance is named after its order: `order-17`.
- An `Order` holds a list, so a function that keeps one, in an inbox or a job, writes `esc order` or takes the `id` and the
  `total` it needs. Card charges go through `ista async fn askCard(id: String, total: Int) -> Result<String>`.
- The hosting pages' program, `website/programs/shop`, sells one item an order: its `Order` has `item: String` in place of
  `items`, and its `euros` is renamed `total` before those pages are written.
- `Priced` is a trait with `fn price(self: Self) -> Int`, met by `Ticket` and `Room`; the shape with a `price` field is
  `HasPrice`; `Notifier` is a trait with `fn send(self: Self, text: String)`, met by `Email` and `Sms`.

## Where the older text goes

Older pages that are kept hand their text to the page of the same name. The rest, section by section, with their one new
home; a page takes over nothing that isn't named here, so no fact is lost or written twice.

| Older section | New home |
| --- | --- |
| concepts/processes-and-views, all | tutorials/interactive-form; "Who may do what" and "Several people at once" become its section on checking answers |
| concepts/reactive-state, all | how-to/reactive-state |
| reference/literals: Text | text |
| · Numbers | numbers |
| · Durations | dates-and-times |
| · Arrays and maps | arrays, maps |
| · Ranges | ranges |
| · Tuples, structs and the rest | tuples, structs |
| · What brackets mean | files-and-names, a sentence |
| reference/built-in-types: Text, Arrays, Maps, Ranges | text, arrays, maps, ranges |
| reference/operators: Whole division | numbers |
| · `as` | narrowing |
| · Your own types | operator-functions |
| · A struct by key | field-keys |
| reference/variables-and-constants: Types | type-inference |
| · Several names at once | destructuring |
| · Copies are made when you say so | copies |
| · One value per context | instances |
| · One value per outermost call | transient-variables |
| reference/functions: Changing or keeping an argument | parameter-words |
| · Without a body | externs |
| · Which function called | context-parameters |
| reference/blocks-and-loops: `if`, Blocks, Conditions that never change | blocks-and-conditions |
| · `for`, `while`, Leaving a loop | loops |
| · `match` | patterns |
| reference/structs-and-tuples: Declaring, Building, Reading and changing one | structs |
| · Structs without a name | anonymous-structs |
| · Getters | methods |
| · Types inside a struct | associated-types |
| · Checking what it can do | structs, traits |
| · Tuples | tuples |
| reference/methods: Calling a struct | operator-functions |
| reference/patterns: Narrowing | narrowing |
| reference/unions-and-optionals: Unions, Optionals, Literal types | unions, optionals, literal-types |
| · `&` and `-` | type-operators |
| reference/type-aliases: Where types are written | type-inference |
| reference/comprehensions: Over a struct's fields | field-loops |
| reference/programs: Contexts, Spawning | instances |
| · The code an instance runs | concepts/versions |
| reference/marks: Code for either mark, In traits | mark-parameters |
| · Sendable values, Inert values | sendable-values |
| reference/awaiting: Work that touches the outside | jobs |
| · Limits | awaiting |
| reference/externs: Values as JSON, A form of your own | json-values |
| reference/slots-and-inboxes: Inboxes | inboxes |
| · Slots | slots |
| · They stay inside their instance, When they end | inboxes, slots |
| reference/futures: Your own awaitable | awaitables |
| reference/disposal: What is cleaned up, Who holds a value, Values you must use | disposal |
| · Keeping many things, Code that runs at the end | cleanup |
| · A resource of your own | disposable-types |
| · Watching without holding, No circles | weak-references |
| · With an instance's end | disposal |
| reference/testing: Replacing functions, Time | mocks |
| · Watching an instance, Crashing on purpose | testing-instances |
| reference/packages: Two versions of one package | package-copies |
| reference/generics: Conditions | type-conditions |
| · One choice from several | member-parameters |
| · Any number of parameters | packs |
| · When types with parameters fit each other | variance |
| · `<` as a comparison, Limits | nowhere |
| reference/type-conditions: Shapes, Which should I use? | shapes, type-conditions |
| · Conditions on union values | unions |
| reference/traits: Types a trait requires | associated-types |
| · `any` | any-types |
| reference/built-in-traits: JSON | json-values |
| reference/computed-types: Types about fields | field-keys, mapped-types |
| · Some of the fields, Spreading a struct type into a struct | mapped-types |
| · Looping over fields | field-loops |
| · Choosing a type | type-matches |

# Start · `start/`

### start/what-is-ista · What Ista is
Finished. Covers:
- **What you no longer build**: status columns, queues, scheduled jobs.
- **Python's shape, with checked types**: how it looks, and what differs from languages people know.
- **It runs inside your application**
- **Work that waits, and work that doesn't**

### start/why-ista · Why Ista
Answers: why a language, and not a library in the one I know?
From: the current page
Example: none runs through the page. Code for three reasons only, each at most ten lines: the first, the fourth and the sixth.
- **Opening**: a workflow library leaves you a list of rules to remember (don't read the clock here, don't reorder these calls, cancel this timer); in Ista the compiler or the runtime keeps them. Each reason below is one short paragraph and its limit in one sentence.
- **Waiting is part of the program**: a loop over the people who must sign, `await` in it, in place of a status column, a queue and a scheduled job. Code: that loop. Limit: the save covers the program, not the world, so a service may be asked twice.
- **Quick code and long work are one program**: the form's check and the workflow's decision are one plain function, with the same types on both sides. Limit: your host still draws the screen.
- **Code reaches only what you give it**: no files, network or environment exist in the language, so the `extern` lines are the whole list of what a program can do; it matters when a customer or a model wrote it. Limit: a boundary of the language, not of the operating system.
- **Mistakes show before anything runs**: a forgotten case, an ignored failure, a call started and lost. Code: a `match` without its last case, refused. Limit: types find what is inconsistent, not what is wrong.
- **Weeks are tested in moments**: a test moves the clock, replaces outside calls by name and can crash at every save. Limit: a test replaces your host, so it doesn't show that the host is right.
- **What waits is cleaned up**: the loser of a race is called off, and so is whatever a function still holds when it returns. Code: two people asked, the first answer wins. Limit: an email that was sent stays sent.
- **Deploys don't break running work**: work stays on the build it started with, and no code asks for a version number. Limit: a fix doesn't reach what already runs.
- **It lives in your stack**: one npm package, a store over your own database, no cluster; waiting work takes no memory. Limit: you write the host.
- **When not to use it**: a list of four: nothing waits; heavy computation; many libraries needed inside the program; a team that can't take on a young language.
Leave out: names of other products, and comparisons with them.

### start/install · Install
Answers: how do I get it working?
From: the current page, src/cli
- **Add the package**: Node.js 22.18 or later, `npm i -D ista`; `npx ista --help` shows that it is there.
- **Start a project**: a folder, `npx ista init`, which writes `package.ista`, the package's manifest; a `main.ista` of one line that gives a text; `npx ista run` prints it. `npx ista check` reports every problem without running anything.
- **Connect your editor**: two sentences: a VS Code extension, and `ista lsp` for any other editor; link to Editors.
Leave out: the table of other commands (The ista command has it).

### start/quickstart · Quickstart
Answers: can I see a program wait, be killed and carry on?
From: the current page, its measured output included
Example: `countdown`, which counts to four with five seconds between. Program: `website/programs/greeting`.
- **Opening**: five minutes, and what the reader will see: a program killed in the middle that goes on where it was.
- **Write a program that waits**: the whole file; the only new things are `ista`, `await` and `main`, a clause for each; nothing in the loop is about saving.
- **Run it, and kill it**: `npx ista run --store saved`; what `--store` does; the output; Ctrl+C after step 2.
- **Run it again**: the same command and its output, from step 3; a third run gives the outcome at once; delete the folder to start over.
- **Why it carried on**: the `await` saved the loop and its variable, the store kept them, the second run read them. Then one sentence on the `ista const`: it is made once, so a second run waits for the same count and doesn't begin another.
- **Test it without waiting**: the test and its output; the clock moves only when told.
Must warn: after a change of the program, start with an empty folder. Check what `ista run` says there before writing it.
Elsewhere: what a crash repeats → awaits-and-commits; `ista const` → instances.

### start/tour · A tour of the language
Answers: what does everyday code look like, on one page?
From: docs/spec/00-cheat-sheet; the page each section leads to
Example: one shop order, grown through the page with the declarations of "One world of examples".
Each section is one example of at most ten lines, two or three sentences, and a link to its page. No section gives a rule's exceptions.
- **Values and variables**: `const` and `let`, a template with `${…}`; types are worked out; `5d` is a length of time.
- **Functions**: parameters with types, a default, an argument by name; the last line is the result.
- **Lists and maps**: `[…]` for both, `xs[0]` against `xs.at(0)`, a comprehension that keeps some. A `for` over a map with two names, an `if` in it.
- **Structs**: `Order` and `Item`, built with braces, a changed copy with `...order`; a function on it called with a dot.
- **Enums and match**: `Payment` with its three variants, `match` giving a text; a missing case is an error.
- **A value that may be missing**: `String?`, `none`, `??`, and `is not None` before using it.
- **A call that may fail**: `Result<Int>`, `Ok`, `Err`, and `?` that hands the failure on; no exceptions.
- **Functions as values**: `fn n: n * 2` in one call, `{ it > 100 }` in another.
- **Files and imports**: `from './orders' import Order`, `/std/…`; a name with `_` is private.
- **The world outside**: one `extern fn`, one `extern live async fn`; the host provides both.
- **Waiting**: an `ista async fn` that sends an invoice, waits three days and reminds; it is saved at the `await`.
- **Two things at once**: `select` with a payment and a deadline; the loser is called off.

### start/coding-agents · Set up your coding agent
Answers: how do I make my agent write Ista well?
From: the current page, skills/ista
- **Opening**: models have seen little Ista, so they guess; a skill in the package corrects that.
- **Claude Code**: the two commands that copy the skill into `.claude/skills/`; it is read by itself; copy it again after updating the package.
- **Other agents**: the lines to put in `AGENTS.md`; the skill's web address for an agent without your files.
- **The docs as plain text**: a table: `/llms.txt`, `/llms-full.txt`, any page with `.md` at its end.
- **Let the compiler check its work**: `ista check` reports everything at once, with lines and what to write instead; let the agent run it without asking, since it only reads. One refused example.

# Concepts · `concepts/`

A concept page gives the idea and its reason, one example, and what surprises. It names no option, no second form and no
function that the example doesn't need.

## How a program runs

### concepts/overview · The parts of a running program
Answers: what are the pieces, and what does each one do? The page every other concept hangs from.
From: 17.1, 17.3, 14, src/runtime/store.ts
Example: a leave request: Sam asks, Dana answers days later. One `ista async fn` of about eight lines, which asks, waits and tells Sam.
- **Opening**: a program that waits for days can't live in one process, so three things share the work: your application, the running piece of work, and a place to keep it. Then the example.
- **Your application is the host**: an ordinary Node.js server or a web page. It starts programs, gives them the functions they may call, and keeps their saves. `ista run` is a ready one for development.
- **An instance is one piece of work**: one leave request, with memory of its own and a name such as `leave-17`. A thousand requests are a thousand instances of one program; one that waits takes no memory and no processor time.
- **The store keeps what waits**: a save goes there at each `await`; the instance leaves memory, and is loaded when what it waits for happens. You write the store over your database; a folder does for a start.
- **What happens between asking and answering**: one sequence diagram with Sam's browser, the host, the instance and the store: ask, start, save, days pass, answer, load, carry on. After it only what the picture can't show: the process may be another one by then.
Elsewhere: how to write externs → host; the marks → durable-and-live; what a save holds → awaits-and-commits.

### concepts/host · A program and its host
Answers: how does a program reach a database, an API or a person?
From: 17.2, 17.3, 17.4
Example: a shop that looks an order up, emails its customer and charges a card.
- **Opening**: the language has no network, files or clock settings of its own; whatever it reaches is a function that your application hands it.
- **The program declares, the host provides**: `extern fn findOrder(id: String) -> Order?` and its JavaScript function, side by side; the host finds it by a key made of file, name and parameter types.
- **Two kinds of host functions**: one that answers at once is called like any function; one that takes time is an `extern live async fn` returning a promise, and durable code hands it over with `await runtime.delegate …`. One line of each. Say only that the waiting is saved; why, the next page tells.
- **What can pass between them**: data, as JSON: a struct is an object, `none` is `null`, an `Int` is a `bigint`. It is checked against the declared type on the way in, so a wrong answer is reported at that call and never travels on. Expected failures come back as an `Err`.
- **The host decides what a program can do**: read the `extern` lines and you know everything it can do; a test puts stand-ins in their place; one program runs in a server and in a page with different hosts.
Must warn: a call can reach the host twice after a crash, in one sentence with a link to awaits-and-commits.
Elsewhere: keys, host types, constants → reference/externs; every JSON form → json-values; writing the host → how-to/node-host.

### concepts/durable-and-live · Durable and live code
Answers: what do `ista`, `live` and no mark mean, and which do I write?
From: 9.1, 14, 17.1
Example: an order that is charged and then waits for its delivery.
- **Opening**: an open connection can't be saved in a database, and a five-day wait can't be kept in memory, so there are two kinds of waiting code and a word before `fn` says which.
- **Two kinds of waiting**: a table: durable (`ista`) and live (`live`): what an `await` does, what is left after a restart, what each is for.
- **Code without a mark**: calculates and never waits; both kinds call it. Most functions are this. The three questions that choose: does it wait? must it survive a restart? else live.
- **The two never mix**: durable code can't call live code or hold what live code made, because it couldn't be saved. One refused example with a socket or a screen.
- **Handing live work to durable code**: a **job**: `await runtime.delegate charge(…)`. Three numbered steps: saved with the job in it, called by the process, its result saved. It may run again if the process stops in between. The function that does it takes plain values, `askCard(id: String, total: Int)`, never the whole order (see reference/jobs).
- **Starting durable work from live code**: `main` is live, since a process starts it; `runtime.run("order-17") …` runs durable code in the instance of that name. A host does the same from JavaScript.
Must warn: a job is for a service that answers by itself, never for a person; a loop over thousands of items with an `await` in each saves thousands of times.
Elsewhere: each mark's exact rules → reference/marks; code generic over the mark → reference/mark-parameters; jobs in full → reference/jobs.

### concepts/awaits-and-commits · Awaits and commits
Finished. The page that introduces "commit" and "segment", and says what a crash repeats. Covers:
- **A segment happens whole, or not at all**
- **Outside calls are the exception**: they can repeat.
- **Time stands still inside a segment**
- **Live code doesn't commit**

### concepts/instances-and-messages · Instances and messages
Answers: how does one piece of work find, start and tell another something?
From: 17.1, 15.3, 15.1, 7.1
Example: orders of the shop, each an instance; a payment that reaches the right one.
- **Opening**: two ways to have things happen side by side: within one instance, or in instances of their own. They differ in what they share and how they end.
- **Side by side inside one instance**: call an async function without `await` and it runs; both share memory, are saved together, and the call stops when you let go of it.
- **On its own, with `spawn`**: an instance of its own; what you give it is copied; it goes on after you return, and a bug freezes only it. A table of three rows: memory, when you return, a panic. Use a call for a part of the work, `spawn` for another piece of work.
- **Found by its name**: one order, one instance named after it; calling into a name makes the instance if there is none. The names are yours: take a number you already have.
- **Telling it something**: `ista const payments = Inbox.create<Int>()`, made once in each instance, and `ista fn paid(…)` that sends to it; the host calls `paid` in the instance `order-17`. One sequence diagram: the payment service, the host, `paid`, the waiting `place`.
- **Waiting for a message**: `await payments.receive()`; the inbox keeps what comes before anyone waits, so nothing is lost by coming early.
Must warn: each call into a name starts the function given, so start the work once; a report from outside can come twice.
Elsewhere: every form → reference/instances, inboxes, slots; the host's side → how-to/deliver-events.

### concepts/errors-and-panics · Failures and bugs
Answers: what do I return, and what freezes an instance?
From: 12, 14
Example: a card charge that is declined, and a shelf that should exist and doesn't.
- **Opening**: a declined card is an ordinary day and code handles it; an index outside a list is a mistake in the code, and code can't handle its own mistakes. A table of the two: example, what you write, who deals with it, what happens.
- **A failure is a value**: `Result<T>` is `Ok` or `Err`; `match` handles it, `?` hands it to the caller. The type shows it, and ignoring one is a compile error. There are no exceptions.
- **A bug stops the instance**: `panic("…")`; the language panics by itself for an index outside, a missing key, a whole division by zero. Where a value may well be missing, ask for an optional: `xs.at(9)`.
- **A frozen instance loses nothing**: it stands at its last save, with a message and the place in the code; nothing is half done and no cleanup ran. A person retries it, right when the cause was outside, or ends it. A state diagram: waiting, frozen, finished, ended. Instances it had spawned go on.
- **Keeping a bug from spreading**: `runtime.isolate { … }` runs a part in an instance of its own and gives its panic as an `Err`.
Must warn: a retry runs the same code, so a bug in the program meets itself again.
Elsewhere: `try`, own error types, traces → reference/errors; what an operator does → how-to/fix-frozen.

### concepts/versions · Versions and deploys
Answers: what happens to running work when I deploy?
From: 14, 17.3
Example: an order placed on Monday, a deploy on Wednesday, its payment on Friday.
- **Opening**: nothing: the order goes on with Monday's code while new orders run Wednesday's, side by side in one store. No `if version > 3` is ever written.
- **New work runs the new code**: an instance stays on the build it started with, as long as the host keeps that build; what this means for a fix: it reaches new instances only.
- **When the old build is gone**: the newest build takes the instance over if it can; else the host gets an error that names what is missing, and the instance stays as it was saved until the old build is back.
- **Changing a program that is running**: a table of edits: a function it waits in changed, renamed or gone: no; comments, layout or a function it calls: yes; a field removed: yes; a field added with a default or optional: yes, with that default; a field added without: no.
- **Work that never ends**: it would need its first build for ever; let one instance do one month and have the next one start afresh.
Must warn: taking over says nothing, so an order may finish under rules it didn't begin with; keep the old build where that matters.
Elsewhere: finding out what still runs, serving both → how-to/deploy.

## Values, types and lifetimes

### concepts/values-and-handles · Values and handles
Answers: when do two names mean one thing, and when two?
From: 7.2, 7.3, 5.4
Example: a cart of items, then a counter two calls raise.
- **Opening**: in most languages a list given to a function may come back changed; here it can't, so a function can be read on its own.
- **A value is yours alone**: numbers, text, structs, enums, arrays and maps are values; two are equal when their contents are. `const` holds all the way down. A changed copy: `Order{...order, total: 0}`.
- **A copy is written as `clone`**: only when two names lead to one list or map and it is changed through one of them; one refused `push` and its fix. Setting a field of a struct's copy, `after.total = 0`, needs none. The editor offers it.
- **A handle leads to one shared thing**: inboxes, futures and shared structs; copying the handle copies the way there. `new Counter{}` read with `->`. A small diagram: two names, one counter. `==` asks whether they are the same one.
- **Changing the caller's variable is visible**: `&` in the parameter and at the call, for the length of the call only.
- **Another instance always gets a copy**: so a handle can't be sent, and the compiler refuses it; send its value, or a message.
Elsewhere: when `clone` is required, exactly → reference/copies; `&` → reference/references; `->`, `*` → reference/shared-structs.

### concepts/types · How types fit together
Answers: how do unions, traits and inference work as one?
From: 4.1, 4.2, 4.3, 8.1, 8.2, 11.3
Example: an order's status, then anything that has a price.
- **Opening**: you write types on parameters and fields; the compiler finds the rest and checks all of it. Four ideas explain most of what it says.
- **A type is a set of values**: `Int` is all whole numbers, `"draft"` is a type with one value, `Int | String` joins two, and `T?` is `T | None`. A smaller set fits a larger one: every `Status` is a `String`, not the other way round.
- **A test makes a type smaller**: after `is not None` or in a `match` case the variable has the type that is left, so the compiler also knows which case was forgotten.
- **A trait asks what a type can do**: a list of functions; a type that has them meets it, with nothing to declare. `<T: Priced>` for one type at a time, `any(Priced)` for several together: one line each.
- **Types are worked out, but never guessed**: an empty list learns its type from what is put in; `if … else none` is an optional; two branches of different types are an error until you write the union, since it may be a mistake.
- **A union or an enum?**: a union of values that already have types; an enum when the cases have names and carry fields. Two sentences, link to unions.
Elsewhere: marks and sendability are properties of types too: one sentence, link to marks.

### concepts/lifetimes · Lifetimes and cleanup
Answers: when does a timer, a call or a message go away?
From: 16, 15.4
Example: a reminder that runs beside an order until it is paid.
- **Opening**: what waits must also be stopped: a timer nobody needs, a question answered elsewhere. Here it lives as long as something holds it, so nothing is listed or cancelled by hand.
- **A block lets go of what it holds**: a variable holds its value until its block ends, or a `return` leaves it; the reminder kept in a constant stops when the function returns, and what it held goes too.
- **Who else holds it keeps it**: returning it, storing it in a field or using it in a closure; the last one to let go decides. Several things, or things made in a loop: a `holder`, one line.
- **The loser of a race is cancelled**: a `select` lets go of what lost; a timer made before the `select` is still held by its variable, which is how one deadline covers several waits.
- **Your own cleanup**: `onExit` runs code when it is let go of, on every way out; the last made runs first; `drop` lets go early.
- **Nothing is dropped by accident**: a call neither awaited nor kept is a compile error. One refused example.
Must warn: a panic is no way out of a block: nothing is cleaned up until the instance is ended.
Elsewhere: a table of what is cleaned up → reference/disposal; holders, cancelled calls → reference/cleanup.

# Tutorials · `tutorials/`

A tutorial's steps are its sections, in order; each says why it is needed, shows its code and explains what is new in it,
naming the page that has the rules. The finished program stands whole at the end, from the tested file.

### tutorials/approval · An approval workflow
Finished. Builds: a leave request that waits five days for a manager. Teaches externs, an inbox, `select`, a loop of reminders,
and a test with a clock. Covers:
- **Describe a request and its decision**
- **Name what the host provides**
- **Give the answer a way in**
- **Wait for an answer or five days**
- **Remind the manager every day**
- **Test five days in a moment**
- **The finished program**

### tutorials/payment · A payment that undoes itself
Builds: an order that reserves stock, charges a card and books a courier; a later failure undoes the earlier steps. Teaches
`Result` with `?`, `onExit`, `holder`, `mock`, and what a crash repeats. Program: `website/programs/payment`.
- **Declare the three services**: which can be undone; an inbox for the warehouse, which takes days.
- **Write the steps**: `?` leaves at the first failure, and what is then left standing.
- **Undo one step**: `onExit` and a flag it reads when it runs.
- **Undo every step, newest first**: one `holder`; a step that didn't happen has no undo. Must warn: register the undo after its step succeeded.
- **Test the failure**: three mocks and a courier that refuses; the output.
- **See what a crash repeats**: a test that crashes at every `await`; the card is asked twice, and the order's id tells the service.
- **The finished program**: the file and its test, whole; nothing new is said here.

### tutorials/agent · An AI agent that waits for people
Builds: a research agent that drafts with a model, searches with a slow tool and waits for a person. Teaches jobs, a loop
that lasts days, a host module, and carrying on after a kill. Program: `website/programs/agent`. A stand-in answers for the model.
- **Name what the agent uses**: the externs, and a small `ista` function for each job.
- **Wait for a person**: an inbox, not a job, and why.
- **Write the loop**: draft, ask, search, draft again; its variables are its memory.
- **Give it a host**: `host.mjs`, how values arrive, an answer that comes later.
- **Run it**: `main`, the live part that listens to the terminal, the output.
- **Kill it while it waits**: the same command again; nothing is asked twice.
- **Test it**: replace the function that hands the job over.
- **Put a real model in**: change one host function; compare the draft's revision, so nobody approves one they didn't see.

### tutorials/interactive-form · A form that drives a workflow
Builds: an expense claim: a form in the browser, and durable work that waits for a manager. One simple way to connect the
two, out of plain functions and messages; the page says so in its opening, and explains its own words ("screen", "claim")
where they first appear. Teaches an inbox for each person, one rule used on both sides, `/std/reactives` as far as the form
needs it, and checking what a browser sends. Program: `website/programs/expense`; its longest tutorial, up to 1,400 words.
- **Two parts, and what passes between them**: a sequence diagram: the durable part sends what to show, the browser sends what a person did. A screen is a list of parts (`Part`), and a person types or presses (`Event`): `screen.ista`, part `contract`.
- **Remember what each person sees**: an `ista const` map of screens, and one inbox for each person; `did` is the way in, `nextEvent` waits. Why it is kept: after a restart the server draws every screen again.
- **Write the rules once**: `expenseOf` gives an expense only from a filled form; `needsApproval` is called by the form, to say what comes next, and by the durable part, to decide.
- **Make the form keep itself up to date**: `state` for what a person types, `computed` for what follows from it, read by calling. Why no code says "when the amount changes". Then the loop: show, wait for an event, apply it, show again; saved at each `await`, so a half-typed form survives. Only what this form uses; link to how-to/reactive-state.
- **Write the durable part**: `claim`: ask for the expense, ask Dana for more than 500 euros within two days, pay, tell Sam. Asking a person is a function call, so `select` can race it with a timer.
- **Check every answer again**: anyone can send the server anything, so hiding a button protects nothing. Who it was comes from the host's login, never from the browser; whether they may is checked when the answer arrives, with the same function the screen uses; whether it still applies, since the claim may be settled. `mayDecide`, in at most ten lines.
- **Put the form on a page**: `host.mjs` sends each person's parts to their browser and answers `nextAct`; `page.html` draws them and knows nothing about expenses; `main.ista` starts the claim once and passes on what people do.
- **Try it**: the command, then five numbered steps: type, kill the server, see the text come back, send, approve; the output.
- **Test it without a browser**: a test calls `did` as the browser would; 900 euros approved, then two days without an answer.
- **The finished program**: links to its files, since it is too long to show whole.
Must warn: this host believes the address in the browser; a real one takes the person from their login.
Elsewhere: every part of the library → std/reactives; writing a real host → how-to/node-host.

# Language reference · `reference/`

A reference page opens with what the thing is for and one example that shows the common use, then its sections. A section
gives its rule, one small example where the sentence isn't enough, and the message or the panic a mistake meets. What a
section names here is what it must say; it adds no other rule. `errors`, `patterns`, `functions` and `type-conditions` may take
1,000 words, since everyone returns to them; what a line gives as a refused form is one sentence, not an example each. `Leave out` is kept out even where the specification has it.

## Basics

### reference/files-and-names · Files, names and comments
Answers: what may a file hold, and how is it laid out?
From: 2.1, 2.2, 2.3, 5.1
Example: `orders.ista`: a docstring, an import, a constant, a struct and two functions, one calling the other above it.
- **A file holds declarations**: imports, structs, enums, traits, functions, constants, externs; no statement runs by itself and there is no top-level `let`; their order means nothing.
- **Indentation makes blocks**: spaces only, any width that agrees within the block, two by `ista fmt`; a line's end ends the statement; `;` puts two on one line; a long expression goes in parentheses, since nothing continues a line. So does a chain of calls over several lines, each line beginning with its dot.
- **Lists over several lines**: inside brackets a line's end separates items, so commas are optional there. A comma after the last item is fine. An item may be an `if` or a `match` with its block below it.
- **How things are named**: a table of two rows: PascalCase for types and variants, camelCase for the rest. The compiler checks it, because the first letter decides how `Point{…}` and `each { … }` read. A leading `_` makes a name private to its file. One line with the reserved words. Names use a to z, digits and `_`: `café` is refused as a name, and fine in text.
- **Comments and docstrings**: `#` to the line's end, no block comments; `"""…"""` as the first line of a file or a body is shown by editors; a declaration without a body has it on the next line, indented. Fields, variants, aliases and constants take no docstring: a `#` comment.
- **What brackets mean**: one sentence each: `[…]` a collection or an index, `(…)` a call or a group, `{…}` a struct after a type's name and a function after anything else.
Must warn: inside brackets, `- 1` with a space goes on with the line above; `-1` is a new item.
Leave out: other glued signs, BOM and line-ending rules, words reserved only in their place.

### reference/variables-and-constants · Variables and constants
Answers: how do I name a value, and may it change?
From: 7.1, 5.1
Example: a total over amounts with an upper limit: a constant of the file, a `let` that grows, a `const` in the loop.
- **`let` changes, `const` doesn't**: a `const` can't be assigned again, nor anything inside it be changed; one refused `push`. A constant handle can't be pointed elsewhere, but what it leads to can change. A `let` that never changes gets a warning.
- **The type is worked out**: write it where the value says too little: a union, an empty list the function gives back, a variable that begins as `none`: `let found = none` can only ever be `none`, so `let found: Int? = none`. A `let` takes the general type (`let s = "draft"` is a `String`), a `const` keeps `"draft"`.
- **Where a name is visible**: in its block and those inside; each turn of a loop has fresh ones; an inner block may use an outer name anew; assigning to a name nobody declared is an error. A block declares a name once, a local function too.
- **Constants of a file**: worked out while the program is built. They hold literals, structs, lists and other constants, and what a plain function gives: `const users = tableOf("users")`. An operator isn't allowed (`60 * 1000`: write `60_000`), and the function can't read the clock, draw a random value, log or call the host. Nor a template with `${…}`, an `if`, or a field of another constant: let a plain function work it out.
Elsewhere: several names at once → destructuring; `clone` → copies; `ista const` → instances; `transient let` → transient-variables.

### reference/built-in-types · Built-in types
Answers: which types does every file have, and where are they explained?
From: 4.1, 19.3, 8.4
Example: none: the table is the page.
- **The types**: one table: type, what it holds, its page here, its page in the standard library. Numbers, `Bool`, `String`, `T?`, `Array`, `Map`, `Range`, `Result`, `Future`, `Slot`, `Shared`, `WeakRef`, `Instance`, `Unit`, `Never`; below it one line on `Time`, `Duration`, `Decimal` and `Inbox`, which are imported.
- **Turning one type into another**: `Int(3.9)`, `Float(3)`, `String(42)` can't fail (though `Int` of an infinity panics); `Int.parse("42")` can, and gives a `Result`.
- **What fits without a word**: a table with an example each: a value into a union or an optional, a literal into its base type, a value into `any(…)`, a plain function where an async one is asked. It reaches into lists (`Array<Int>` as `Array<Int?>`), never into a handle. An `Int` never becomes a `Float` by itself.
- **`Unit` and `Never`**: `()` is what a statement gives; `Never` is what `return` and `panic` give, so a branch that leaves needs no value.
Leave out: conversion through one-element tuples, where primitives are declared.

### reference/numbers · Numbers
Answers: which number type do I use, and how do I divide?
From: 3.1, 3.4, 10.2, src/stdlib/math/math.ista
Example: a bill of 100 euros split among three people: how much each, and what is left.
- **`Int` is exact at any size, `Float` isn't exact**: an `Int` never overflows; a `Float` is the usual 64-bit number, so `0.1 + 0.2` isn't `0.3`.
- **Division gives a `Float`**: `7 / 2` is `3.5`. For whole results a table with `-7` by `3`: `div` and `%` round toward zero (`-2`, `-1`), `floorDiv` and `mod` round down (`-3`, `2`). The four panic for a zero; `/` gives an infinity.
- **Ways to write a number**: `1_000_000`, `0x1F`, `0b1010`, `1e9`; a digit stands on both sides of a point.
- **Mixing and converting**: `Int + Float` works, `count == size` across the two is an error: convert one. A written number takes the type its place asks for (`const rate: Float = 2`), and so does a constant that holds one with no type written (`const n = 2`, then `const rate: Float = n`); a `let` or a parameter doesn't: `Float(n)`. `Int ** Int` stays whole; a negative power of an `Int` panics.
- **Exact decimals**: `Decimal` for money: imported, written `19.99` where a `Decimal` is expected, never mixed with a `Float`. Link to how-to/money.
- **Rounding and the rest**: `math.round`, `floor`, `ceil`, `min`, `max` in a sentence, link to std/math.
Leave out: representation limits, exact-destination rules of a literal beyond "a literal fits the type it goes into", bit operators.

### reference/text · Text
Answers: how do I build, cut and search text?
From: 3.1, 19.3, src/stdlib/strings/strings.ista, src/stdlib/regex/regex.ista
Example: a message to a customer: their name tidied, an amount put in, a phone number checked.
- **Strings and templates**: `"…"` and `'…'` on one line; backticks with `${…}`; numbers, text and optionals of them can stand in one, a missing value reads `none`; a struct can't until it has a `toString`, link to built-in-traits. `"Total: " + 3` works too. The usual escapes: `\n`, `\t`, `\"`, `\\`. A list or a map has none either: `${names}` is refused, `${names.join(", ")}` works. Only backticks fill in `${…}`; `\${` writes the sign itself. An unknown escape is an error, so `"\d"` is refused: `"""\d"""`.
- **Text over several lines**: in backticks; the first and last line break and the shared indentation go; the result shown beside it.
- **Characters and slices**: counted in Unicode characters, some emoji are several; `s[0]` panics outside, `s.at(0)` gives `none`; `s[-3..]` for the end; text never changes in place. `text.graphemes()` gives them as a reader sees them.
- **Common functions**: `trim`, `split`, `join`, `includes`, `replaceAll`, `toUpperCase`, in one table with results; link to the String page.
- **Raw text and tagged templates**: `"""…"""` has no escapes and no `${…}`; ``query`…${id}` `` calls `query` with the pieces and the values, for text that must be escaped, such as SQL. The function a tag needs: `fn query(parts: Array<String>, ...values: Array<any(Stringable)>) -> String`; there is one piece more than there are values.
- **Regular expressions**: `/^\d+$/` with `i`, `m`, `s`, checked while compiling; `test`, `find`, `replaceAll` from `/std/regex`, one example. No `g`: `findAll` and `replaceAll` take every match. No lookahead and no `\1`, and so no pattern that runs for ever.
Must warn: in a function whose body begins with `"""…"""`, that is its docstring: write `return` before it.
Leave out: when a slash is a division, the rarer escapes.

### reference/operators · Operators
Answers: which operators are there, and what binds first?
From: 10.2, 10.3
Example: none beyond each section's lines.
- **All of them**: one table by strength, tightest first, with an example of each. Not in it: `++`, `&&`, `? :`; write `and`, `if a: b else: c`. `-x ** 2` and `??` beside `and` or `or` need parentheses. `??` comes last of all, after `>` and `+`: `(discount ?? 0) > 10`; `discount ?? 0 > 10` is refused, and `discount ?? 0 + 1` means `discount ?? (0 + 1)`.
- **Equality compares contents**: structs, lists and maps alike, handles by which one they are. Types that can never be equal are refused: `count == name`. `NaN` isn't equal to itself.
- **Comparisons chain**: `0 <= x < 10`, with `x` worked out once. `in` finds an item in a list, a key in a map, a piece in a text, a number in a range. The opposites are `not in` and `is not`.
- **`and`, `or` and `not`**: take only a `Bool`, and stop once the answer is known: `names.length() > 0`, not `names`.
- **Changing in place**: `+=` and the like for each arithmetic operator; the left side is a `let` or something inside one.
- **Bits**: `&`, `|`, `^`, `~`, `<<`, `>>` on `Int` only; one sentence.
Elsewhere: division → numbers; `?.`, `??`, `!` → optionals; `->` → shared-structs; your own types → operator-functions; `as` → narrowing.

### reference/functions · Functions
Answers: how do I declare a function and call it?
From: 6.1, 4.4
Example: an order's price with shipping: a default, a call by name, a list of discounts.
- **What a function gives back**: the value of its last line; `return` leaves early. The result type may be left out, but a function that calls itself needs it; write it on functions others use. One with nothing to give returns `Unit`. A short one stands on one line after `:`. One that calls itself deeper than 1,000 times may panic: use a loop.
- **Arguments by position or by name**: by position first, then by name in any order: `price(100, count: 3)`; they are worked out in the order written.
- **Defaults**: worked out at each call that leaves the argument out, and may use the parameters before; they come after the others. Only a function may follow them, so that it can be given as a block: `fn attempt(times: Int = 3, work: fn() -> Int)`, called `attempt { … }` or `attempt(5) { … }`; link to trailing-lambdas.
- **Any number of arguments**: `...discounts: Array<Int>` takes the rest as a list; `price(100, ...given)` spreads one. It comes after the parameters with defaults, which single arguments fill first: with `count: Int = 1` before it, `price(100, 5, 10)` gives `count` the 5, `price(100, ...given)` leaves it 1. After a name the list is given by name too: `price(100, count: 3, discounts: given)`.
- **Parameters don't change**: assigning to one is refused, and the caller's value is safe. To change your own copy → parameter-words; to change the caller's → references.
- **Functions inside functions**: a local `fn` is seen after its line, and may use the variables around it; link to closures. It has no type parameters, defaults or `...` list: declare such a one at the top level.
- **Async functions**: `ista async fn` can wait; a call starts at once and gives a future, `await` its value; link to awaiting. The head names what `await` gives, `-> String`, not the future.
Elsewhere: `mut`, `esc` → parameter-words; `using`, `__caller` → context-parameters; patterns as parameters → destructuring; functions without a body → externs; `todo()` → own-messages.

### reference/blocks-and-conditions · Blocks and conditions
Answers: how do I choose between values, and what is a block worth?
From: 10.1, 11.1
Example: a shipping price by weight, and a label for large orders.
- **`if` gives a value**: `const size = if n < 10: "small" elif …: … else: …`; every branch gives one type, and `else` is needed when the value is used. Without `else` the last line must give nothing itself: `if full: items.pop()` is refused, since `pop` gives a value: `_ = items.pop()`. Branches must agree even where nobody uses the value, those of a `match` too. The body of a loop has no such rule. The condition is a `Bool`, never a number or a list.
- **A block's last line is its value**: also of a block in braces inside an expression, whose variables stay inside. One ending in a statement gives `Unit`.
- **On one line**: one statement after the colon; for more, braces: `if urgent: { alert(); save() }`. A `;` right after a one-line body is refused, since it would look like a part of it. Braces around a single expression are refused: `if urgent: alert()`.
- **Leaving early**: `if x is None: return …`, and the rest of the function reads without nesting; that `x` is then no longer optional is told by optionals.
- **Tests the compiler already knows**: a condition whose answer the types settle gets a warning, and the branch that can't run isn't checked.
Elsewhere: `match` → patterns.

### reference/arrays · Arrays
Answers: how do I make, read and change a list?
From: 19.3, 3.1, 3.3, 10.2, src/stdlib/collections, src/stdlib/prelude/prelude.ista
Example: the items of an order: one added, one found, their prices summed, the dearest first.
- **Making and joining**: `[1, 2]`, `[]` that learns its type from use, `[...a, ...b]`. All items have one type; a mixed list has its union written. No `concat`. A spread takes whatever a `for` does: `[...1..=3]`.
- **Reading**: `xs[i]` panics outside, `xs.at(i)` gives `none`; `xs[-1]` is the last; `length()`, `x in xs`, both by content.
- **Changing**: `push`, `pop` (an optional), `xs[0] = v`; only in a `let`. `items[0].price = 5` changes an item where it is.
- **Finding, mapping, sorting**: a table with results: `find`, `filter`, `map`, `some`, `every`, `reduce(0) fn(sum, x): …`, `sort`, `reverse`. `sort` and `reverse` change the list and give nothing; `sort() fn(a, b): b - a` for another order. No `forEach`: use `for`. Text sorts by its characters' codes: `"Zoe"` before `"anna"`.
- **Slices are copies**: `xs[1..3]`, `xs[..-1]`; ends outside are cut; assigning to a slice replaces that part, whatever its length.
Elsewhere: building one from a loop → comprehensions; when a second holder needs `clone` → copies; every function → std/types/array.

### reference/maps · Maps
Answers: how do I keep values by key?
From: 19.3, 3.1, 3.3
Example: the shop's stock: a number for each product.
- **Making one**: `["lamp": 4]`, `[:]` for an empty one with its type written; keys are expressions, so text is quoted; `[...stock, "desk": 2]`, where the later key wins. A spread makes a map only beside an entry: `[...stock]` alone is a list of pairs.
- **Reading**: `m[k]` panics when the key is missing, `m.get(k)` gives an optional, `k in m` tells. `m.get(k) ?? 0` is the usual form. `size()` counts the entries; there is no `length()`.
- **Adding and removing**: `m[k] = v` adds or replaces, `m[k] -= 1`, `m.delete(k)` says whether it was there.
- **Going through one**: `for product, count in stock:` in the order keys were first set; `keys()`, `values()`.
- **What can be a key**: any value, compared by content: a tuple, a struct, an enum. Two maps are equal whatever their order.
- **Grouping**: `Map.groupBy(orders) { it.customer.name }`. There is no comprehension for maps: loop, or group.
Must warn: `get` gives `none` for a missing key and for a stored `none` alike: use `in`.

### reference/ranges · Ranges
Answers: how do I write "from here to there"?
From: 19.3, 3.1, 10.2
Example: pages of ten orders.
- **With and without the end**: `0..3` is 0, 1, 2; `0..=3` has the 3 too. Whole numbers only.
- **Steps, and counting down**: `0..10 by 2`, `10..=1 by -1`; counting down needs the step, since `10..1` is empty; a step of 0 panics.
- **Open ends**: `3..` in a loop goes on until you leave it; a loop over a range without a start panics.
- **As a slice**: `xs[2..5]`, `xs[..3]`, `xs[-2..]`, `xs[.. by -1]` for the reverse.
- **As a test**: `x in 1..=5`, and `case 1..=5:` in a `match`; with a step, only the numbers it lands on are in.

### reference/loops · Loops
Answers: how do I repeat something, and stop?
From: 11.1, 7.1, 8.4
Example: the first order that is too large, then a table of prices.
- **`for` goes through anything with items**: a list, a map with two names, text by character, a range; `for i in 0..xs.length():` for the position. A loop gives no value: to build a list, use a comprehension.
- **`while`**: as long as the condition holds; `while true:` until a `break` or `return`. A function that ends in a `while true:` without `break` needs no value after it.
- **Leaving early**: `break`, `continue`, `return`; `outer: for …` and `break outer` for a loop around it.
- **Changing what you loop over**: a list or a map can't be changed inside a loop over it (5230): `for name in clone(names):` goes through what it was at the start. The loop's variable can't be changed either: `item.price += 1` is refused, so go by position: `for i in 0..items.length(): items[i].price += 1`.
- **Waiting inside a loop**: in durable code each `await` saves, and after a restart the loop goes on in the same turn; for thousands of items, do many between two awaits.
Elsewhere: your own types in a `for` → built-in-traits; over a struct's fields → field-loops.

### reference/comprehensions · Comprehensions
Answers: how do I make a list from another in one line?
From: 10.5
Example: the ids of the unpaid orders.
- **An array from a loop**: `[for order in orders: order.id]`: the loop first, then what each turn gives; over anything `for` takes.
- **Keeping some of the items**: `if` after the loop; with `is` it also takes apart: `[for t in texts if Int.parse(t) is Ok(n): n]`.
- **Inside a larger array**: `["Home", ...[for name in names: …], "Log out"]`.
- **When a loop is better**: more than one statement for each item, or a map as the result.
Elsewhere: over a struct's fields → field-loops.

### reference/modules · Modules and imports
Answers: how do files use each other's code?
From: 13.1, 19.1
Example: `orders.ista` and `prices.ista` in one folder.
- **A file is a module**: `from './prices' import total, tax`; parentheses for several lines; `total as sum`; `import * as prices` for the whole file. Files may import each other. One name imported twice is an error: rename one with `as`.
- **Paths**: a table: `/std/time` the standard library, `./prices` beside this file, `/pkg/shop/prices` from the package's root, `/lib/…` a package you added. No `.ista` at the end. A row for `../billing/tax`, one folder up, never out of the package. Below the table one line with every module of the standard library, linked: `time`, `json`, `log`, `math`, `decimal`, `regex`, `random`, `crypto`, `futures`, `inbox`, `fanout`, `rpc`, `collections`, `runtime`, `reactives`, `testing`; the functions of text, numbers and lists need no import.
- **What others can see**: everything at the top level but names with `_`; a file or folder with `_` stays in its package. A test file also sees the private names of what it imports, and only a test can import a test.
- **What needs no import**: `Result`, `Error`, `panic`, `clone`, `spawn` and the rest of the prelude; and the functions in the file of a value's type, so `t + 5d` works for a `Time` in hand. That holds for a struct or an enum only: a function on an alias such as `Status`, or on an `Array<Order>`, is imported by name, else "has no field or method" (5214). A prelude name can't name your own struct or constant of the file (`struct Error`, `const start`); a variable in a function may have one.
- **Passing names on**: `from '/std/json' export encode`; it doesn't make them usable here. `export now as currentTime` under another name.
Leave out: how clashing `*` imports and prelude overloads resolve, beyond "the compiler asks at the use".

### reference/dates-and-times · Dates, times and durations
Answers: how do I add a week, and what is "nine in the morning" for this person?
From: src/stdlib/time/time.ista, 3.1
Example: a payment due in fourteen days, at nine in the morning in Berlin.
- **Durations**: `500ms`, `30s`, `90m`, `2h`, `5d`, whole numbers only; added, compared, multiplied. The type is `time.Duration`. The units are `ms`, `s`, `m`, `h`, `d`; a week is `7d`, and a month isn't a length of time. `5d` needs no import, only its type's name does.
- **A point in time**: `time.now()`, `now + 14d`, the difference of two; it knows no zone. In durable code `now()` stands still between two awaits.
- **What a clock on the wall shows**: `Zone` and `DateTime`: from a time to a date in a zone and back; adding a day keeps the hour across a clock change, `+ 24h` doesn't. Show both results. The names: `Zone.parse("Europe/Berlin")`, a `Result`; `now.inZone(berlin)` gives a `DateTime`; `Time.of(date, berlin)` goes back; `date.addDays(1)`; `date.weekday()`, 1 for Monday. An hour the clocks skip moves later, one that comes twice is the first; 30 February panics.
- **Reading and writing dates**: `parse` and the text form, with exact texts.
Elsewhere: waiting for one → awaiting; repeating every day → how-to/schedule; every function → std/time.

## Your own data

### reference/structs · Structs
Answers: how do I put values that belong together into one?
From: 5.2
Example: `Item` and `Order`.
- **Declaring and building one**: fields one per line, or in braces with commas; `Order{id: "7", items, total: 40}`, where `items` is short for `items: items`; order doesn't matter, and a missing field is an error. A struct with one field may leave its name out: `UserId{"u-1"}`; one without fields is written bare. An optional field is written too, `email: none`, unless it is declared with a default, `email: String? = none`.
- **Defaults**: `currency = "EUR"` gives the type as well; a default may use the fields before it and is worked out for each value.
- **A changed copy**: `Order{...order, total: 0}`; the spread comes first.
- **Reading and changing fields**: `order.total`; assigned only in a `let`. `==` compares all fields.
- **Private fields**: `_note` can be read, set and named only in its own file; it still counts for `==` and JSON. Two of them make a value that only its own file can build, link to how-to/validate; one isn't enough, since a struct with a single field takes its value without the name: `Email{"nonsense"}`.
- **A struct that holds itself**: only inside an optional or a collection: `next: Node?`, since every value must end.
- **Promising what it can do**: `implements Comparable` has the compiler check it and adds nothing; two sentences, link to traits.
Must warn: `UserId{name}` means a field called `name`; for a variable write `UserId{value: name}`.
Elsewhere: getters → methods; types inside → associated-types; `...S` in a declaration → mapped-types; taking one apart → destructuring.

### reference/methods · Methods
Answers: how do I give a type functions of its own?
From: 6.2, 5.2, 13.1
Example: a cart with `add`, `total` and `empty`.
- **A function whose first parameter is `self`**: declared beside the type, not in it; `cart.total()` and `total(cart)` are one call. There are no classes.
- **A method that changes its value**: `self: &Cart`; the call has no `&`, but `cart` must be a `let`. `newCart().clear()` and `cart?.clear()` are refused, since the change would be lost.
- **Getters**: `fn get isEmpty(self: Cart) -> Bool`, read without parentheses, worked out at each read; only `self`, never async, never assigned. It is no field: `==`, JSON, patterns and changed copies don't see it. A name on a type is a field, a getter or a method, only one of them.
- **Functions of the type itself**: `fn Cart.empty() -> Cart`, called `Cart.empty()`; for a clear way to build one.
- **Methods for types you didn't write**: `fn shout(self: String)` works in its file, and elsewhere once imported by name; those in the file of a struct or an enum come along by themselves; one on an alias or on a list of your type is imported. One the type already has, with the same parameters, can't be declared again: `fn trim(self: String)`.
- **A method isn't a value**: `xs.map(cart.has)` is refused; write `xs.map { cart.has(it) }`.
Elsewhere: calling a value like a function → operator-functions.

### reference/enums · Enums
Answers: how do I say "one of these, each with its own data"?
From: 5.3
Example: `Payment`: `Paid(by: String, amount: Int)`, `Declined(reason: String)`, `Expired`.
- **One of several, each with its own fields**: a variant with fields lists them in parentheses, one without is its name. On one line in braces. Two are equal when variant and fields are. `implements` works as on a struct.
- **Building one**: `Paid("sam", 40)` or by name; `Expired` without parentheses. The type is the enum, never the variant.
- **When the enum's name can be left out**: where a `Payment` is expected, or only one enum has that variant; else `Payment.Expired`. One example with a second enum that has an `Expired`.
- **Defaults and lists in a variant**: `Declined(reason = "no reason given")`, still written `Declined()`; the last field may take the rest.
- **A variant is a function**: `amounts.map(Shape.Circle)`.
Elsewhere: taking apart, and the check for missing cases → patterns; a union in its place → unions.

### reference/patterns · Match and patterns
Answers: how do I choose by what a value is, and take it apart?
From: 11.3, 11.4
Example: the `Payment` of the page before.
- **Every case, checked**: the first that fits runs and gives the value; a missing one is an error that names an example; numbers and text need `case _:` at the end. `case _:` on an enum hides the variants added later. Each case has its own line. `case other:` at the end names what is left, with the type that is left. A case nothing can reach, such as a misspelled `"snet"`, gets a warning.
- **Variants, structs and tuples**: `case Paid(by, amount):` in order, `case Paid(by, ...):` skips the rest, `case Order{total > 100}:`, `case Order{state is Paid(...)}:`, `case (0, _):`. What stands in a struct's braces: `id` names a field, `customer as buyer` names it otherwise, `total == 0` tests it, `customer is Customer{…}` looks inside, `...rest` takes the others; a field not named is ignored. `total: 0` is a syntax error there; in a variant's parentheses `by: "Sam"` is right. A variant with fields is written `Paid(...)`, never bare. Two values at once: `match (first, second):`.
- **Literals, ranges and alternatives**: `case "draft" | "sent":`, `case 1..=5:`; both sides of `|` give the same names. A range's ends are written numbers, never names.
- **Arrays**: `[]`, `[one]`, `[first, ...rest]`, `[..._, last]`: a skipped rest is written `..._`.
- **By type**: `case Int as n:` on a union; `as` names the whole of any pattern.
- **A condition on a case**: `case Paid(by, amount) if amount > 100:`; such a case doesn't count as covering, since the condition may fail.
- **One test with `is`**: `if payment is Paid(by, ...) and by != "": …`; the names can be used where the test holds. `is not` names nothing. They hold in the body and after an `and`, in a `while` too (`while stack.pop() is Int as top:`), never through an `or`.
- **A name binds, it doesn't compare**: a lowercase name in a pattern makes a new variable; to compare with a constant write `case n if n == limit:`. The compiler stops you when a constant has that name.
Elsewhere: what a test does to a variable's type → narrowing; matching on types → type-matches.

### reference/tuples · Tuples
Answers: how do I give back two values without naming a struct?
From: 4.5
Example: the lowest and the highest price of a list.
- **A few values together**: `(1, "x")` of type `(Int, String)`; read with `.0` and `.1`, assigned in a `let`; compared by content.
- **Giving back two results**: `return (low, high)`, always with parentheses, and `const low, high = range(xs)`.
- **When a struct is better**: more than three values, or a position that needs explaining, or a result others use.
- **A tuple of one**: `(x,)` with its comma, met in `calls()` of a test; two sentences.

### reference/destructuring · Taking values apart
Answers: how do I get several names out of one value?
From: 4.5, 6.1, 11.3
Example: a tuple of low and high, then an order.
- **In a declaration**: `const low, high = …`; `const Order{id, total as sum} = order`, leaving out fields you don't need; `struct{…}` for a type without a name; `_` skips a part.
- **The other fields**: `const struct{id, ...rest} = order`; `rest` is a struct of what wasn't named. In a list, `[first, ...rest]` belongs in a `match`, since the list may be empty.
- **In a loop and in a parameter**: `for product, count in stock:`; `fn area((width, height): (Int, Int))`; such a parameter can't be given by name. One that names its type needs no other: `fn total(Order{items, total}) -> Int`. In a lambda: `stock.entries().map fn((product, count)): …`, the inner parentheses being the tuple's.
- **Assigning several at once**: `a, b = (b, a)` reads both first, so it swaps.
- **Only what can't fail**: a variant or a literal is refused here: use `match` or `is`.

### reference/anonymous-structs · Structs without a name
Answers: must every group of fields be a declared struct?
From: 5.2, 4.6
Example: an order's address, a type written in its field.
- **A type written in place**: `address: { street: String, city: String }`, built with `struct{street: …, city: …}`. In a declaration the fields may stand in a block below the name. `struct{…}` takes its type from its place, a declared struct's too.
- **The same fields, the same type**: in any order and any file.
- **A named struct fits one with exactly its fields**: `Point` where `{ x: Int, y: Int }` is asked; never the other way, and never with a field more. "At least these fields" is a shape: link. One with an annotated field fits none.
- **Naming one**: `type Point = { x: Int, y: Int }` can be built as `Point{…}`, but stays the same type as any other with its fields; a `struct` is a type of its own. Use a struct when it means something, has methods or annotations.

### reference/indented-values · Values over several lines
Answers: how do I write a long nested value so it can be read?
From: 3.2
Example: a service's configuration: text, a list of ports, a map of settings, a nested struct.
- **Structs, maps and arrays without brackets**: a table of the three lines that decide: `name: value`, `"key": value`, `- item`; beside each its bracket form. A map's keys are always quoted. One with other keys is written in brackets.
- **Nesting them**: a field's `:` opens the next; an item may be a struct, its fields below the first; `- ...others` spreads. Defaults and `name` alone work as in braces. An item of a named struct begins with it, `- Point:`, its fields deeper below.
- **Where one can start**: after `=`, `return`, a field's `:` or an item's `-`, at the end of the line. A struct's name stands there with a colon, `const api = Service:`; a list or a map has only the `=`, its type on the constant: `const stock: Map<String, Int> =`. As a function's last line it needs `return`: `Item:` alone is read as a loop's label and refused. Not inside brackets, so an argument is written in braces.
Must warn: `- 1` is an item, `-1` a number.
Leave out: how an item's first token is told apart.

## Missing values and failures

### reference/optionals · Values that may be missing
Answers: how do I say "maybe nothing", and use it safely?
From: 10.4, 4.2, 11.3
Example: a `Customer` who may have no email, an order whose customer may be unknown.
- **`T?` and `none`**: `String?` is a `String` or `none`; there is no wrapper, so a `String` goes in as it is. Using one as a `String` is refused. A field of such a type is still written, unless it has a default.
- **Test it, then use it**: `if email is not None: …`; or leave early with `if email is None: return …`, after which it is a `String`.
- **A value in its place**: `email ?? "unknown"`; the right side is worked out only when needed. It binds after `>` and `+`: `(discount ?? 0) + 1`.
- **Reaching inside**: `order?.customer.email`: after `?.` the rest of the chain is skipped when it is missing, and a second `?.` is needed only where a part is optional itself. Lists and calls: `items?.[0]`. A chain reads; to change, test first. A function that may be missing: `button.onClick?.()`.
- **Passing a missing value on**: `email?` gives the text or returns `none` from the function, whose result must be optional.
- **When you are sure**: `email!` panics when it is missing, and gets a warning outside tests. `??`, `?.`, `?` or `!` on something never missing gets a warning too.
- **There is no optional of an optional**: `T??` is `T?`, so `map.get(k)` can't tell a stored `none` from a missing key.
Elsewhere: when a test isn't remembered → narrowing; a failure with a reason → errors.

### reference/errors · Results and panics
Answers: how do I return a failure, handle one, or stop at a bug?
From: 12, 10.4
Example: `parseAmount`, then `pay`, which reads an amount and charges it.
- **A function that can fail returns a `Result`**: `Ok(value)` or `Err(error)`; the error is an `Error` with `message` and `code` unless another type is named. A `Result` nobody uses is an error; `_ = save(x)` ignores one on purpose. An `Error` is made with both fields: `Err(Error{message: "Out of stock", code: "stock"})`, the message for people, the code for programs; `Err("…")` needs `Result<Int, String>`, and the message without it (5100) doesn't say so. One that only succeeds or fails returns `Result<Unit>` and ends with `Ok(())`.
- **Handling one**: one table with when to use each: `match` or `is Ok(x)`, `f()?`, `try { … } catch`, `f()!`. A value in its place is `try { Int.parse(text) } catch { 1 }`: `??` is for a missing value and refuses a `Result`. `f()!` panics with the error's text, and gets a warning outside tests.
- **Passing a failure on**: `?` gives the value or returns the `Err`; the function's error type must take it; an `Err` never becomes a `none` by itself: a `match` of two lines does it. In a lambda, `?` leaves only the lambda. Of awaited work the `await` stands in parentheses, `(await askCard(id, total))?`, since `?` binds first; `await askCard(id, total)?` gets warning 5406.
- **Your own error types**: a struct for each kind of failure and their union, `Result<Receipt, NotFound | Declined>`; `match` then covers each. In one case: `case Err(NotFound{id}): …`.
- **`try` and `catch`**: a block whose `?` or last `Err` goes to the handler, whose value stands in its place; the block ends with `Ok(…)`. No `return` in it, no `await` in the handler. Of awaited work, `await try { … } catch fn(e): …`, `e` may also be `Cancelled`, so `e.message` alone is refused: `match e:` with `case Cancelled:` and `case Error as error:`; link to cleanup.
- **`panic`**: for what should never happen; the language's own panics in one list, with their safe forms. It freezes the instance, link to the concept; no `catch` sees it; `runtime.isolate` gives it as an `Err`. A function that calls itself too deeply is on that list.
- **Where an error came from**: `error.trace` lists the functions running when it was made; a copy keeps it; empty in a release build. To say more on the way up, copy it: `Err(Error{...error, message: "Amount: " + error.message})`.
Leave out: the table of `try`'s rows beyond `Result`, optional and awaited.

## Unions and narrowing

### reference/unions · Unions
Answers: how do I accept one of several types?
From: 4.2, 8.2, 8.5
Example: a contact that is an `Email` or a `Phone`, both structs.
- **One of several types**: `type Contact = Email | Phone`; a member goes in as it is; order and repeats don't matter.
- **Taking one apart**: `match` with `case Email as email:`; a missing member is an error.
- **What all members share**: a field that all have is read without a test; a function all have works when it belongs to a trait, such as `toString`. Neither changes the value.
- **Never invented**: `if first: 1 else: "one"` is an error until the union is written; only `none` makes an optional by itself. One refused example.
- **In generic code**: a type parameter asked to be one of several shapes is told apart by a test on the field they share; one example, link to type-conditions.
- **A union or an enum?**: a small table: members that exist as types already, or cases that belong together and have names.
Leave out: how members merge, factored forms.

### reference/literal-types · Literal types
Answers: how do I say "only these words"?
From: 4.3
Example: `type Status = "draft" | "sent" | "paid"`.
- **A text or number as a type**: whole numbers, text, `true` and `false`; a misspelled one is refused, and `match` over it needs no `case _`.
- **When a literal keeps its exact type**: `const s = "draft"` fits a `Status`, `let s = "draft"` is a `String`: write its type. In a list or a function's worked-out result it takes the general type even in a `const`: `const open: Array<Status> = ["draft", "sent"]`.
- **A status is a text, a text is no status**: turning input into one: the function, whole: `fn statusOf(text: String) -> Status?: if text == "draft" or text == "sent" or text == "paid": text else: none`. A case with alternatives, `case "draft" | "sent": text`, and `text in [...]` leave it a `String` and are refused.
- **A field that tells the members apart**: two structs with `kind: "card"` and `kind: "transfer"`; testing `payment.kind` narrows the whole. An enum is usually shorter.

### reference/narrowing · Narrowing
Answers: why does the compiler know it is an `Int` here and not there?
From: 11.3, 10.2
Example: an order's optional discount, handled step by step.
- **A test changes the type below it**: `is`, `== none`, `== "draft"` and `match`, joined with `and`, `or`, `not`; in the `else` the opposite holds. A stored field counts like a name: after `if customer.email is None: return …`, `customer.email` is a `String`; a tuple's `.0` too.
- **After leaving early**: after an `if` that always leaves, the rest of the block has what is left.
- **A variable forgets when it is assigned**: a `let` narrows until its next assignment; one that a closure assigns never does. And learns: after `found = 5` an `Int?` reads as an `Int`.
- **What can't be narrowed**: what may change between the test and the use: a getter, a read through `->`, an item `xs[i]`, a call, a field of a `&` parameter, `self: &Cart` included (`const note = cart.note`, then test `note`). A test inside a function you call tells its caller nothing: `emails.filter { it is not None }` is still an `Array<String?>`, while `[for email in emails if email is not None: email]` is an `Array<String>`. Name it first: `const owner = desk->owner`, or `is String as owner`. One refused example and its fix.
- **Reading a variant's fields after a test**: `if payment is Declined(...): payment.reason`; read, not changed. Ruling the others out is enough: after `if read is Err(...): return 1`, `read.value` is the `Ok`'s value.
- **Reading a value at a wider type**: `5 as Int?`, for a type a value already fits; it never converts and never narrows.

### reference/type-aliases · Type aliases
Answers: how do I give a type a shorter name?
From: 4.6
Example: `type Prices = Map<String, Int>`.
- **Another name for the same type**: the two mix freely; with parameters: `type Entries<T> = Array<(String, T)>`. A function declared on the alias takes every value of the type; other files import it by name. An alias of a struct can't build it: `Order{…}`, not `Row{…}`.
- **A new type, not a new name**: `struct OrderId { value: String }`, so an order's id can't be passed for a customer's; one refused example.
- **Types that contain themselves**: `type Tree<T> = T | Array<Tree<T>>`; it must pass through a list, a map or a field, and every value must be able to end.
Elsewhere: a type chosen by `match` → type-matches.

### reference/type-inference · How types are worked out
Answers: which types must I write, and where do the others come from?
From: 4.4, 7.1, 8.1, 4.2
Example: a function whose types are all left out but its parameters'.
- **What you write and what is found**: a table: parameters and fields (unless a default gives them) yes; results, variables and the parameters of a lambda no; a function that calls itself needs its result.
- **From how it is used**: `let names = []`, then `names.push("Ada")`: an `Array<String>`; one that is given back, or whose items are used, before anything says what it holds is an error at its `[]`.
- **From where it goes**: `const rate: Float = 2`, `const row: Array<Int | String> = [1, "a"]`, a lambda's parameters from the function it is given to. Text or a number inside a generic value counts as its general type: `const b = Box{value: "draft"}` is a `Box<String>`: write `const b: Box<Status> = …`.
- **When branches differ**: one type must hold all; `none` makes an optional; anything else is an error, since a union is never invented. Written numbers with and without a point are a `Float` together.
- **When the compiler asks**: the message for a type it can't settle, and the one for two that disagree, each with the line to add.
Leave out: the order inference settles in.

## Functions as values

### reference/closures · Functions as values
Answers: how do I pass a function, and what does it remember?
From: 6.4
Example: a cart's items filtered and priced, then a counter that remembers.
- **Writing one in place**: a table: `fn x: x * 2`, `fn(a, b): a + b`, `fn(x): { … }`, `async fn(x): await …`; parameter types are left out where a function type is expected. `return` leaves only the lambda. A lambda put in a constant has nothing to take them from, so there they are written: `const double = fn(x: Int): x * 2`. A row for one value taken apart: `fn((product, count)): …`.
- **What it remembers**: a `const` or parameter is copied, a `let` is shared both ways, a loop's variables are fresh in each turn. A `&` parameter can't be taken along.
- **Passing a named function**: `xs.map(double)`; a method can't, wrap it; an overloaded or generic one takes its type from its place, or is written `parse<Int>`. In a variable it takes all its arguments, by position: names and defaults belong to the declaration. Where a function of fewer parameters is asked, the defaults are filled in: `prices.map(total)`.
- **The type of a function**: `fn(Int) -> Bool`, `ista async fn(Order) -> Unit`; in a parameter and in a field, called `button.onClick()`. A plain function fits where an async one is asked, never the other way. What follows `->` is the result's: `fn() -> Int?` gives an optional, a function that may be missing is `(fn() -> Int)?`. An `async fn` in a type says `ista` or `live`.
- **One that calls itself**: `const fact = fn f(n: Int) -> Int: …`.
Elsewhere: a function sent to another instance → sendable-values; keeping one that was passed (`esc`) → parameter-words; of any parameters → packs.

### reference/trailing-lambdas · Blocks after a call
Answers: what do braces after a call mean?
From: 6.5
Example: `retry(times: 5) { charge(order) }` and `orders.filter { it.total > 100 }`.
- **The last argument as a block**: braces stand for a function given last; `it` is its one value. A block given none or several values has no `it` of its own; inside another block, `it` is then still the outer one's: `orders.map { attempt { it.total } }`. To write such a function: the function parameter last, the options with defaults before it. An inner block can't have a second `it`: name one.
- **With parameters**: `xs.reduce(0) fn(sum, x): sum + x`.
- **One call, later**: `spawn place(order)` is `spawn { place(order) }`: `place` isn't called here, but by `spawn`. The same with `onExit`, `runtime.delegate`, `hold`. A variable is read when it runs.
- **What a block can't do**: no `return`; `?` leaves the block, not your function; `break` can't leave it; `await` makes it async. To leave early, write the form with parameters: in `orders.map fn(order): { … }` a `return` gives that turn's value.
- **A call inside takes braces**: `spawn place(find(id))` is refused, since `find` would seem to run now: write braces, or work it out first. One refused example. A `?`, an `await` and a variant with fields such as `Ok(x)` among the arguments ask for them too.
Leave out: how `{` after a name is parsed, comma messages, the list of operands beyond the last section.

### reference/overloads · Several functions of one name
Answers: how does the compiler choose among functions of one name?
From: 6.3, 5.5
Example: `area` for a circle and for a square.
- **The arguments choose**: their number, types and names; never what the function gives back.
- **The closest one wins**: one table of four: exact over generic, a fixed number over a rest, as it is over converted, narrow over wide (`String` over `String?`).
- **A union needs a function for the whole**: `area(shape)` for `Circle | Square` finds none: `match` first, or use a trait.
- **When two clash**: two that some call could fit equally are an error where they are declared; different parameter names or results don't help. At a call, `x as Int?` or type arguments choose.
- **Another name for a function**: `@AliasFor{"next"} fn advance(…)`: no body, the same types; for renaming without breaking callers.
Leave out: tie-breaking among generic overloads.

### reference/context-parameters · Context parameters
Answers: how do I stop passing one value through every function?
From: 6.1, 19.1
Example: a currency that every function printing a price needs.
- **Asking for something from around you**: `fn price(amount: Int) using { currency: String } -> String`; read by its name, never changed.
- **Providing it**: `Using{currency: "EUR"} { … }`; every call in the block gets it, through as many functions as lie between; the nearest wins.
- **Leaving `using` out**: a function takes on what its calls need; the editor shows it. Write it on functions that other files use, so a new need is reported there. `using {}` says "nothing".
- **When nobody provides it**: an error at the call, or `none` where the field is optional. One refused example.
- **In a function's type**: `fn() using { currency: String } -> String`, for a block that is given something. The function that is given the block provides the value: `fn receipt(line: fn() using { currency: String } -> String) -> String: Using{currency: "EUR"} { line() }`. One that needs a value can't be passed where the type gives none: `xs.map { price(it) }`, not `xs.map(price)`.
- **Who called this function**: `__caller`, for a library that keeps something per caller; `none` through a function value. It stands for the calling function, not for the line: two calls in one function give the same key, and it changes when that function is renamed.
Must warn: `main`, test suites and functions your host starts can't have one, unless its field is optional (a build then doesn't offer the last, without an error at the declaration); what they call must be provided inside.

### reference/transient-variables · One value for nested calls
Answers: how does a recursive function share a table with itself?
From: 7.1
Example: the number of ways to climb a stair, with a table of answers found.
- **Shared by a call and all it calls**: `transient let known: Map<Int, Int> = [:]`: the outermost call makes it, the calls inside it see the same one.
- **When it is made and let go of**: gone when the outermost call ends; the next call starts afresh, and two calls side by side don't share. So it is no cache between calls: that is an `ista const` or a `Shared`.
- **Where it can stand**: first in the function's body; its first value can't use the function's parameters or variables.

## Changing and sharing

### reference/copies · Copies and clone
Answers: when must I write `clone`, and what does it cost?
From: 7.2
Example: a cart before and after an item is added.
- **Two holders and a change need a `clone`**: `let after = before` then `after.push(…)` is refused while `before` is still used; `clone(before)` allows it. The compiler asks, because a copy of a large list should be seen in the code. A parameter's list is still the caller's: `let ys = xs`, then `ys.push(…)`, is refused in a function that was given `xs`: `clone(xs)`, or take it as `mut xs`. Where the compiler misses a copy, `ista test` fails at the line that makes it.
- **`clone` costs nothing until a change**: both share the memory until one changes.
- **Reading one out of another**: `let row = rows[0]` needs it before `row.push(…)`, since `rows` still holds it; and so does putting one value in two places.
- **When it isn't needed**: only a change to a list or a map asks for one: after `let after = cart`, `after.total = 0` is fine and `after.items.push(…)` isn't. Nor where the first name is never used again, nothing changes, or the value is a number, text or a handle. One that serves nothing gets a warning.
Elsewhere: keeping an argument → parameter-words.
Leave out: how holders are counted.

### reference/references · Changing the caller's variable
Answers: how does a function change what I give it?
From: 7.3
Example: `add(&cart, item)`.
- **`&` in the parameter and at the call**: both sides say it; `cart.clear()` is the exception, where `self: &Cart` needs nothing at the call. By name: `add(cart: &cart)`.
- **What can be passed**: a table: a `let`, its field, an item of a list or map, `&*counter`; not a constant, not a slice; the types match exactly, so an `Int` variable isn't a `&Int?`.
- **Not two overlapping places**: `swap(&prices[i], &prices[j])` is refused, since `i` may be `j`; nor may the call change the same thing another way.
- **It ends with the call**: it can't be stored, returned or used in a closure. An async function can't take an item or what a handle leads to: copy it into a `let`, pass that, write it back. A `let` can go to one: calls that run side by side change the same variable, and each sees what the others did.

### reference/parameter-words · Keeping and changing an argument
Answers: what do `mut`, `esc` and `confined` before a parameter say?
From: 6.1, 6.4
Example: `sorted(mut names: …)`, which sorts its own copy, and `addOrder(day: &Array<Order>, esc order: Order)`, which puts the order it gets into the day's list.
- **Opening**: a table of the words: none, `mut`, `esc`: what the function does with it, what the caller notices.
- **`mut`: the function's own copy to change**: the caller never sees the change; it may have to write `clone` if it goes on using the value.
- **`esc`: the function keeps the argument**: it goes into something that lives on: an inbox, a shared struct, a `&` parameter, a closure that does, another function's `esc`; the caller may need a `clone`. Asked only of a value that holds a list, a map, an `any(…)` or a value of a type parameter: an `Order` with its items needs it, an `Item` doesn't. The case everyone meets: `ista fn submit(esc order: Order): orders.send(order)`, error 5180 without it. Giving an argument back isn't keeping it, but for a function: `esc f`.
- **`confined`: it changes nothing else**: before `fn`: a promise to change only its parameters.
- **In a function's type**: `fn(mut Array<Int>)`, `fn(esc Order)` mean the same there. A lambda takes its words from the type it is given to; where that has no `esc`, one that keeps its value writes the copy: `day->value.push(clone(o))`.
- **What the compiler tells you**: a missing `esc` is an error that offers it or a `clone`; one too many a warning; on a number, text or handle either word is an error.

### reference/shared-structs · Shared structs
Answers: how do several parts of a program change one thing?
From: 5.4, 10.2
Example: a counter that two calls raise.
- **Made with `new`, read with `->`**: `new Counter{name: "visits"}`, `visits->count += 1`; `visits.count` is refused, so each place that touches shared data can be seen. Methods are called with a dot. A `const` may hold one that changes. Its field doesn't meet a trait's `fn get`, being read with `->`: declare a getter beside it.
- **Every copy leads to the same fields**: giving it away shares it; `==` asks whether it is the same one.
- **The whole value**: `*visits` is a plain copy of the fields, to compare, match, send or build another from. `*visits = struct{name: "visits", count: 0}` replaces every field at once.
- **One shared value**: `new Shared{value: 0}` needs no struct of your own; `total->value`.
- **It stays in its instance**: it can't be sent or given to the host: send `*visits`. It is saved with the instance, and every copy still leads to one after a restart.
Elsewhere: cleaning up → disposable-types; two that hold each other → weak-references.

## Durable code

### reference/programs · Programs
Answers: what does a program start with, and who starts it?
From: 17.1, 13.2, 17.3
Example: the usual `main` that runs one order.
- **`main` starts a program**: one `live async fn main()` without parameters, in the entry file; `ista run` runs it and prints what it gives. It ends with the process.
- **Running durable work from it**: `await runtime.run("order-17") outcome()`; `ista const placing = place(order)` holds the work and `outcome` awaits it, so a second run waits for the same order. Why it isn't `place` itself: each run would begin another. A panic of the instance panics `runtime.run` too; `rt.call` gives an `Err`.
- **Keeping a runtime open**: `Runtime.open(runtime.hostStore())` carries on everything saved; `rt.call(name) f(x)` calls into an instance and gives a `Result`. The work runs only while the runtime is held.
- **Without `main`**: a host of yours starts functions by name and calls into instances; link to node-host. A store belongs to one of the two: a `main` that opens it, or a host that runs its instances.
- **Several programs in one package**: `programs` in `package.ista`, then `ista run reindex`.
Elsewhere: names, and calling in → instances.

### reference/marks · Marks
Answers: which code may call which, and what do I do when a mark is asked for?
From: 9.1
Example: a plain function, an `ista` one that calls it and hands work over, a `live` one.
- **Who may call whom**: one table of the three: plain calls plain; `ista` calls plain and `ista`; `live` calls plain and `live`. The bridges: `runtime.delegate` one way, a call into an instance the other.
- **What code may hold**: a future, an inbox and a slot belong to durable code, a socket to live code, so a function that touches one needs the mark even if it never waits. A function *value* of either kind can be held by all. One refused example and the word to add. A struct with an inbox in it counts as one: `fn count(desk: Desk)` needs `ista`. A plain `const` of a file can hold none: `ista const`.
- **What takes a mark, and what doesn't**: most functions need none; the mark is written, never guessed; the message names the call or value that asks for it.
- **Async functions without a mark**: `async fn pause()` takes its caller's; it can call only plain code and other such functions, and can't have type parameters. One declared inside another function writes its mark.
- **Lambdas get theirs from where they stand**: a lambda in durable code is durable, so nothing is written on it.
Elsewhere: writing code for both marks, marks in traits → mark-parameters.

### reference/awaiting · Awaiting
Answers: what exactly happens at an `await`?
From: 14, 6.1, src/stdlib/runtime/runtime.ista
Example: a subscription: charge, wait thirty days, remind.
- **`await` waits and saves**: only in an `async fn`; in durable code it saves every time, also when the value is already there; in live code it only waits.
- **Waiting for a time**: `await time.delay(5d)`, `await time.at(due)`; a time that has passed is ready at once; the timer is saved, so a stopped process doesn't lengthen it. The time counts from where the timer is made, not from its `await`.
- **An async call starts at once**: it runs to its own first `await` before you go on; keep it and await it later to have two run side by side. That first `await` doesn't save by itself: your own next `await` saves both.
- **Saving without waiting**: `await runtime.commit()`, after a call that must not be repeated needlessly.
- **What a repeated stretch sees**: after a crash the code since the last save runs again with the same `time.now()` and the same random values; what the host answers may differ. Random values come from `/std/random` (`random.uuid()`), so an id made this way may be sent outside.
- **How large a save can be**: everything still in use is saved; 256 levels of nesting at most; a host may limit size and work, which panics beyond it.
Elsewhere: the idea → awaits-and-commits; outside work → jobs; losing a wait → select.

### reference/instances · Instances
Answers: how do I start one, find it again and wait for it?
From: 17.1, 7.1, src/stdlib/runtime/runtime.ista
Example: one instance for each order, and a day's report that spawns one for each shop.
- **Named by a key**: `rt.call("order-17") paid(40)`: the instance of that name, made if there is none; several calls can be in it at once, sharing its memory. No `/` in a name. An `Err` when the instance panics. A frozen one answers each call with that `Err`. Letting go of what `rt.call` gives stops nothing. `runtime.id()` is the instance's own name, for a service that must report back to it.
- **Started from durable code**: `spawn place(order)`: exists once your code is saved, never started twice by a repeat, goes on after you return. What it is given is copied and must be sendable. Its name is its parent's with a number, `order-17/1`, which is why yours has no `/`.
- **Waiting for its end**: `await child.result()` is a `Result`, whose `Err` is a panic; an `Instance` can be sent, so others can wait too.
- **A panic as an error**: `runtime.isolate { … }` spawns, waits and ends it for you.
- **A constant each instance has for itself**: `ista const payments = Inbox.create<Int>()`: made when first read, kept for the instance's life, the same in every call into it; it can't `await`. It holds inboxes, and work to begin only once. Only `ista` code reads it, whatever it holds.
Must warn: every `rt.call` starts the function it is given; after a restart, opening the store is enough.
Elsewhere: which build runs it → concepts/versions.

### reference/sendable-values · What can leave an instance
Answers: why can't this value go to another instance?
From: 7.4, 6.4, 8.4
Example: an order sent to a spawned instance, then an inbox that is refused.
- **Plain data can, handles can't**: a table: numbers, text, structs, enums, lists of these, `Instance`; not futures, inboxes, slots, shared structs, plain functions, `any(…)` that doesn't say `Sendable`. It goes as a copy. The compiler works it out: nothing to declare.
- **Functions that can be sent**: one that takes along only sendable constants; a `let` can't go, since it would be shared: copy it to a `const` first. In a type: `sendable fn() -> Int`. One refused example.
- **In generic code**: `T: Sendable`.
- **Values that need no cleanup**: `Inert`, wider than sendable: also a `Shared<Int>`. A library asks for an `inert fn` where it keeps a callback, so that nothing holds itself for ever; link to weak-references.

### reference/externs · Externs
Answers: how do I declare what my host provides?
From: 17.2, 17.3
Example: a card service, a support address, a folder.
- **A function the host provides**: `extern fn findOrder(id: String) -> Order?`: no body; any code calls it; its answer is checked against the type. A failure you want to handle is a `Result`.
- **One that takes time**: `extern live async fn charge(…) -> Result<Receipt>`: a promise in JavaScript; durable code calls it as a job. There is no `extern ista fn`.
- **A value the host sets**: `extern supportEmail: String`; an instance reads it once and keeps it. In JavaScript a function without arguments: `"/pkg/orders.supportEmail": () => "help@shop.example"`.
- **A type only the host understands**: `extern sendable struct Folder`, given and taken by externs, opaque here. A table of `sendable`, `shared`, `live` and none: compared how, sendable or not, used for what.
- **How the host names it**: the key: file, name, parameter types: `/pkg/orders.charge(String, Int)`; three examples, one with a type of your own; `ista build --interface` lists all.
- **When a host function goes wrong**: a table of three, the only one on this: a function called directly gives a wrong answer: the instance freezes; it throws: the host's own call fails, nothing is saved, nothing is frozen; a job's promise rejects or gives a wrong answer: the same, and the job runs again the next time the host runs the instance. So a failure that is an answer, such as a declined card, comes back as an `Err`. `ista run` ends at the last two.
Elsewhere: what crosses → json-values; a host type that needs cleanup → disposable-types; the JavaScript side → how-to/node-host.

### reference/json-values · Values as JSON
Answers: what does my value look like outside, and how do I change that?
From: 17.4, src/stdlib/json/json.ista
Example: an order and its exact JSON text.
- **How each type is written**: one table: numbers (an `Int` is exact at any size), text, optionals as `null`, structs, an enum with `"_type"`, lists and tuples, maps, times and durations, `Unit`. Keys come out in alphabetical order. A `Float` that is `NaN` or infinite becomes `null`. A map is an object, so a key of your own type needs `toString`, and `parse` to be read.
- **Another name, or not at all**: `@JsonName{"user_id"}`, `@JsonSkip` with a default, `@JsonBigInt` for a large number as text, above a field; the three in one struct with its text.
- **What a missing field becomes**: its default, or `none`; else an error that names the place, `$.items[2].total`. An extra field is ignored. A `null` isn't missing.
- **A form of your own**: `toJson` and `fromJson` beside the type, both or neither; for a type written as text, `json.encodeText` and `decodeText` with its `toString` and `parse`. One example, an order number.
- **What has no JSON**: functions, futures, inboxes, shared structs, unions other than optionals and literals; use an enum for a union. The compiler says so.
Elsewhere: parsing in practice → how-to/json.

### reference/jobs · Outside work from durable code
Answers: how does durable code use a service that takes time?
From: 14, 17.2, 12
Example: charging a card for an order, in `askCard`.
- **Hand it over, then wait**: `await runtime.delegate charge(order.id, order.total)`: live work, its result saved. Arguments must be sendable; the result crosses as JSON. The function around it takes the plain values, `ista async fn askCard(id: String, total: Int) -> Result<String>: await runtime.delegate charge(id, total)`: the job remembers all it names, so `delegate charge(order.id, …)` of an order with a list is refused without `esc order` (5180); link to parameter-words.
- **It starts after the save**: so code that a crash undoes sends nothing; but the job may run more than once, until its result is saved. It has no key of its own: give it an id, such as the order's.
- **Letting go cancels it**: a job that lost a `select` is withdrawn if it hasn't begun, and told to stop if it has. In a host of your own no timer of the instance goes off while its job runs, so a `select` can't cut a slow job short: give the request its limit in the host's function.
- **When it fails**: an `Err` is a value like any other; one whose promise rejects runs again; the table is in externs.
- **Or call directly?**: a table of `extern fn` against a job: how long it takes, when it runs, who knows a repeat (a direct call brings a key, a job doesn't), whether it can be called off.
Must warn: never for a wait that a person ends: that is an inbox.
Elsewhere: keys → how-to/idempotent-calls; trying again → how-to/retry.

### reference/futures · Futures
Answers: how do I start several things and collect their results?
From: 15.2, 6.1, src/stdlib/futures/futures.ista
Example: three suppliers asked for a price at once.
- **A value that arrives later**: calling an async function gives one, and so do `time.delay`, `receive()` and a job. Keep it, do something else, await it; await it twice and the value is the same.
- **All of them, or the first**: a table: what it waits for, what it gives, what happens to the rest: `futures.all` (every `Ok`, or the first `Err`), `allSettled` (every value, whatever it is), `any` (the first `Ok`, or every `Err`), `race` (the first to arrive), `quorum` (a number of `Ok`s), `timeout` (the value, or `none` once the time is up).
- **It must be used**: a bare `ask(supplier)` is an error, because letting go stops the call. One refused example. Keep it, hold it, or `spawn` it to outlive you. On a function's last line a forgotten `await` is reported at the caller instead, which gets a future where it expected a value.
- **`Future<T, Ista>`**: how a message reads: the value, and the kind of code that may hold it; written only in fields and parameters.
Elsewhere: waiting for the first of different things → select; your own kind of future → awaitables.

### reference/inboxes · Inboxes
Answers: how does code hand messages to code that waits?
From: 15.3, src/stdlib/inbox/inbox.ista
Example: votes on a proposal: `vote` sends from outside, `decide` counts.
- **Send never waits, receive does**: `Inbox.create<Vote>()`, `box.send(v)`, `await box.receive()`; any number can wait in it.
- **Each message goes to one receiver, in order**: the oldest first; of several receivers, the one waiting longest. A receive that loses a `select` takes nothing. For a message everyone gets, `/std/fanout`; for one that is answered, `/std/rpc`: a sentence and a link each.
- **A message you can take back**: `const asked = desk.sendRevertible(q)`: it leaves the inbox when you let go of it unread; once read, it is final.
- **Looking without taking**: `pending()`.
- **How long an inbox lives**: as long as something holds it, saved with its instance; an `ista const` keeps one for the instance's life. It can't be sent: another instance or the host calls a function that sends.
Elsewhere: from outside → how-to/deliver-events.

### reference/slots · Slots
Answers: how do I hand over exactly one value?
From: 15.1
Example: one seat at a counter that two calls want.
- **Room for one value**: a table: `put` waits until it is empty, `take` until it is full and empties it, `read` until it is full and leaves it. Made with `Slot.create<Int>()`. Each gives a future, so `await slot.put(name)`; without the `await` it is an error.
- **Who gets it**: in the order they came. A `put` into an empty slot happens at once, a `take` only when awaited.
- **A slot or an inbox?**: a slot makes the sender wait and holds one; an inbox never does. Most programs want an inbox; a slot suits a single answer, or a turn that one at a time may have.

### reference/select · select
Finished. Covers:
- **What a case can wait for**
- **The first to happen wins**
- **Losing cases are cancelled**
- **Every case gives a value**
- **Checking without waiting**

## Cleaning up

### reference/disposal · Holding and letting go
Answers: what is cleaned up, when, and who keeps it alive?
From: 16, 7.1
Example: an order whose reminder stops when the function returns.
- **What gets cleaned up**: one table: value, what letting go does: a running call, a job, a timer, a revertible message, an inbox, `onExit`, your own. Plain values need nothing.
- **Who holds a value**: variables to their block's end, fields, items, closures, messages not yet read; returning or storing it keeps it. A value nobody named goes at the end of its line.
- **When it happens**: when the last holder lets go: at the block's end, newest first; when an instance finishes, all it still holds. A panic lets go of nothing. Assigning lets go of what was held: `reminder = remind(id)` stops the old one.
- **Letting go early**: `drop reminder`; it can't be used after that. For something others may reach too, keep it in a `Shared` and set that to `none`. For this variable only: what a list holds too goes on. It takes a variable of the function, not a plain parameter.
- **Values you must use**: a future, a `Result` and what holds one; a bare one is error 5025. `_ = save(x)` ignores a `Result`, but not something that needs cleanup.
Elsewhere: code of your own at the end → cleanup.

### reference/cleanup · Your own cleanup
Answers: how do I run something when a function ends, however it ends?
From: 16, 12, src/stdlib/lifetimes/lifetimes.ista
Example: a seat reserved, and released unless it was paid for.
- **At the end of a block**: `const release = onExit { … }`: at the normal end, a `return`, a `?` or when the call is cancelled. It reads variables as they are then, so a flag `paid` decides. The last made runs first. It must be kept in a name.
- **When a call is cancelled**: `await try { … } catch fn(e): …` gets `Cancelled`; the call an instance started with is never cancelled, only ended with it.
- **Keeping many things until later**: `const hold = holder()`, then `hold remind(person)` in a loop; `hold start { … }` for a block that waits, `hold onExit …` for cleanup; all go when `hold` does. It can be returned or stored, as a `Holder<Ista>`, and what it keeps goes on as long.
- **What cleanup can't do**: `await`; and it doesn't run after a panic, since the instance may be retried.

### reference/disposable-types · A resource of your own
Answers: how do I give my own type a cleanup?
From: 16, 5.4, 17.2
Example: a lease on a table of the shop, released when nothing holds it.
- **`dispose` beside a shared struct**: `fn dispose(self: Lease): …` in the type's file; it is called when the last holder lets go, never by you. A plain struct can't have one: its copies have no single end. A type that holds an inbox needs the mark: `ista fn dispose(self: Seat)`.
- **What `dispose` may do**: read `self->…`, call an extern with it, send a message; not wait, not keep `self` or pass it to your own functions.
- **A host type the host must be told about**: `extern shared struct Upload` with `extern fn dispose(self: Upload)`; the host is told when the program is done with it.

### reference/weak-references · Watching without holding
Answers: how do I refer to something without keeping it alive?
From: 16, 15.3
Example: a list of listeners, some of which have gone.
- **`WeakRef` and `deref()`**: `WeakRef(inbox)` doesn't keep it; `deref()` gives it or `none`: `client.deref()?.send(…)`. For anything with a cleanup of its own: an inbox, a call, a shared struct that has a `dispose`; never sent to another instance. To keep something about each value, `WeakMap` from `/std/collections`.
- **Knowing when it is gone**: `disposed()` is a future, a case of a `select`.
- **Parents and children**: a parent that holds its child and a child that holds its parent would never end, so where one of them holds something that needs cleanup, such as an inbox, the compiler refuses it; the child keeps a `WeakRef` to what it needs of the parent, here its inbox: `struct Guest { name: String, news: WeakRef<Inbox<String>> }` beside a `Room` with `news` and `guests`. To the parent itself only if that has a `dispose`. One refused example and its fix.

## Testing and packages

### reference/testing · Tests
Answers: how do I write a test, and run it?
From: 18, src/stdlib/testing/testing.ista
Example: `total` of an order, in `orders.test.ista`.
- **A test file and a suite**: `….test.ista`, a function with `@Suite{"orders"}` that gives a list of `test(title, …)`; `group` for a heading. The suite only lists them; each test runs alone, with its own memory and store. It is an `ista fn` as soon as a test in it uses `withClock` or another durable setup (5609), and a body that waits an `async fn`: `ista fn orders() -> Array<Test>: [test("reminds", withClock, async fn(clock): …)]`.
- **Checking**: a table: `assert(condition, message)`, `assertEq(actual, expected)` which shows both, `await expectPanic(…)`; `value!` is right in a test. A panic in the test, or in an instance it started, fails it. Two values without JSON, such as unions, are compared by `assert(a == b)`. What `expectPanic` runs is an instance of its own, so it can't use a `let` of the test. A test passes when its function returns; an instance still waiting then is dropped. An instance's panic doesn't fail the test when something waits for its `result()`.
- **Setting something up**: a setup runs the test in its middle: `withClock` is one; your own as an `ista async fn withShop(body: …)`; the test gets what it passes; `setups(a, b)` joins several. The setup whole: `ista async fn withShop(body: ista async fn(Shop)): …; await body(Shop{…})`. Several give a tuple: `async fn((shop, clock)): …`.
- **Many cases from a list**: `...[for total in [10, 500]: test(…)]`.
- **Skipping, focusing, known failures**: `skip`, `only`, `failing(reason, …)`, which fails once it passes. Each takes a group too.
- **Running them**: `ista test`, files or folders to run fewer, `--filter`, `--timeout` (5 seconds for a stuck test); the output's four signs and the exit code. Random values are the same each run. `--filter` looks in the whole title, `orders › reminds`. An error in any file stops all.
Elsewhere: replacing the outside → mocks; durable work → testing-instances.

### reference/mocks · Standing in for the outside
Answers: how do I replace a function in a test?
From: 18, src/stdlib/testing/testing.ista
Example: a charge replaced, and its calls looked at.
- **Replacing a function**: `const charges = mock(charge, fn(id, total): Ok("r-1"))`, for as long as `charges` is held, in the test and the instances it starts; any named function, private ones too. A second mock wins until it goes. It takes every parameter, defaults too. One that does nothing gives `()`: `mock(sendEmail, fn(to, text): ())`. A private one is imported by its name. Of several with one name the written types choose: `mock(area, fn(c: Circle): 1)`. To keep an argument, keep `clone(xs)`.
- **What it was called with**: `charges.calls()`, a list of tuples; for one parameter `("7",)`.
- **A clock you move**: `withClock` gives a clock that stands still; `clock.advance(3d)` sets off what is due, in order; `FakeClock{start: …}` for a certain day. It begins at 1970-01-01. Without it, a test's time is real.
- **A host's values and queues**: `handle<Folder>()` makes a value of a host type; `FakeQueue` stands for a host's queues, one sentence.
- **Everything not replaced panics**: an extern without a mock panics, so no test reaches the real world. An extern value can't be replaced: read it in a function and replace that. No job runs in a test: replace the function that hands it over.
Elsewhere: in practice → how-to/mock, how-to/test-time.

### reference/testing-instances · Testing an instance
Answers: how do I watch durable work from a test?
From: 18
Example: `place(order)`: waiting, then paid.
- **Start it, and wait until it waits**: `const run = spawn place(order)`, `await run.idle()`: goes on once everything in it waits or it is finished. Before it, nothing has happened yet. `idle`, `reaches`, `waitingAt` and `state` are imported from `/std/testing`, else "has no field or method 'idle'" (5214); `result()` needs none.
- **Naming a place**: `@Waypoint{"payment"}` above a line that waits; `await run.reaches("payment")`, `run.waitingAt()`. Operators see the same name. A line without one is named by its place in the code, `/pkg/orders:29:3`.
- **Its end and its state**: `await run.result()`; `run.state()`: `Running`, `Waiting`, `Panicked`, `Finished`, `Terminated`, a word for each.
- **Crashing at every step**: `spawnCrashingEveryAwait(…)` runs every step, throws it away and runs it again; a call that comes twice shows in `calls()`.
Elsewhere: in practice → how-to/test-crashes.

### reference/packages · Packages
Answers: how do I describe my package, and use another?
From: 13.2, src/stdlib/package/package.ista
Example: a `package.ista` with one dependency.
- **The manifest**: the example, then a table of its fields: name (its Git address), version, `ista` range, license, `programs`, `links`. It is an ordinary file, checked like one. The package is the nearest folder, here or above, with one.
- **Adding another package**: `ista add /lib/router github.com/owner/router`, then `from '/lib/router/client' import open`; or a folder: `Source.Path(dir: "../shared")`. What it writes: `Source.Git(url: "github.com/owner/router", ref: "v1.4.2")`, `ref` a tag, a branch or a commit; without `#ref` it picks the newest release. No version ranges: you get what is written until `ista update`. Only packages your own manifest links can be imported.
- **It is kept in your repository**: `vendor/` and `package-lock.ista`, both committed; a build downloads nothing and refuses to run when they don't match. A file edited in `vendor/` is noticed by `ista verify` only: run it in CI.
- **Updating and checking**: the commands in a table: `add`, `remove`, `update`, `vendor`, `verify`.
- **What a package can't do**: it is source only: no scripts at install, no access but through externs that your host must give. `ista add` lists the externs of what it fetches, and refuses a package without a license file.

### reference/package-copies · Two copies of one package
Answers: what if two packages need different versions of a third?
From: 13.2
Example: a router and a form library that both use `forms`.
- **Each package gets what it asked for**: so two versions can stand side by side, and their types are different types: a value of one doesn't fit the other. How the message looks.
- **Sharing one copy**: `ista add` and `update` share where versions are compatible and say so; written `Source.Symlink(path: "/lib/forms")`. Compatible: the same first number, or below 1.0 the same first two; the highest stays.
- **Overriding a link of a dependency**: `"/lib/router:/lib/forms": Source.Git(…)`; only your own package can, for a link that exists.
- **Names stay when versions change**: a running instance knows a package by its path, so updating is safe and moving it to another path isn't. Sharing moves a copy too; `ista add` prints its new path.

## Generic code

### reference/generics · Generic functions and types
Answers: how do I write code once for every type, and what may it do with one?
From: 8.1
Example: `Page<T>`: one page of results of anything, and `firstPage`, which cuts it from a list.
- **A type left open**: first the function written for `Order`, then the same for `Customer`; `fn firstPage<T>(items: Array<T>, size: Int) -> Page<T>` is both. A union in its place would lose which one it was.
- **The type is found at the call**: from the arguments, or from where the result goes; written when neither says it: `read<Int>("42")`. Several arguments for one `T` must agree; a union is never invented for them. Only `none` joins by itself: `pair(1, none)` gives an `Array<Int?>`, `pair(1, "a")` is refused. Write all type arguments or none.
- **Structs, enums and aliases take them too**: `struct Page<T> { items: Array<T>, next: String? }`; a type parameter's name is PascalCase. A function on one names the parameter again: `fn count<T>(self: Page<T>) -> Int`, called `page.count()`; one for `Page<Int>` alone: `fn sum(self: Page<Int>) -> Int`; one of the type itself: `fn Page.empty<T>() -> Page<T>`, called `Page.empty<String>()`.
- **What the body may do**: keep, pass on, put in a list, compare with `==`. `item.total` or `a < b` is refused, since not every type has it; a condition allows it, `T: Comparable`, one line, link to the next page. Show the refusal and the fix.
- **A default type**: `Result<T, E = Error>`, so `Result<Int>` is enough; trailing ones only.
- **Checked once, compiled for each type**: a mistake in the body shows at the declaration, never at somebody's call; calls cost nothing extra.
Must warn: each type parameter must be used; one that nothing can tell is an error.
Leave out: `<` read as a comparison, the order inference settles in, endless instantiation.

### reference/type-conditions · Conditions on a type
Answers: how do I say what a type must be, and what do `:`, `extends`, `within`, `in` and `exactly` each ask?
From: 8.5, 8.1
Example: the dearest of some items, whatever they are; then `Status`, and `Point` beside a `Point3` with one field more.
- **After the colon**: one table with what each lets the body do: a trait (`T: Comparable`: its functions), a type (`T: Status`: use it as a `Status`), fields in braces (`T: { total: Int }`: read them). Braces here ask for at least these fields; as the type of a parameter, `p: { x: Int }`, they mean exactly these.
- **What the colon stands for**: it is short for one of two words, chosen by what follows. Before a trait or fields it is `extends`: the type *has* these. Before a type it is `within`: each of its values *is* one of these. `T: Comparable` is `T extends Comparable`, `T: Status` is `T within Status`; both spellings are accepted, `ista fmt` writes the colon, and the wrong word is an error that says so (`T extends Status`).
- **Four questions about a type**: the page's main table, a row for each word, with what it asks, a type that passes, one that doesn't: `T extends Point` (has `Point`'s fields: `Point3` passes), `T within Status` (some of its values: `"draft"`, `"draft" | "sent"`, `Status`), `S in Status` (one member: `"draft"`, not `"draft" | "sent"`), `exactly Status` (that type and no other). Below it where each may stand: `extends`, `within` and `in` on a type parameter; `exactly` only on a shape's field or in a type `match`.
- **When you must write the word**: `T: Point` means "a `Point`", which only `Point` is, and gets a warning; any struct with its fields is `T extends Point`. `in` and `exactly` have no short form.
- **More than one**: `T: Comparable & Stringable` for both, `|` for either; between conditions with a word, `and` and `or`: `S in Status and Stringable`, `T: None or extends Point`. With `|` or `or` the body reads what all of them have, and tests first for the rest.
- **What a caller sees**: the message for a type that doesn't fit, whole, and what to add to the type.
- **Why not a plain parameter?**: `fn pick<T: Status>(a: T, b: T) -> T` gives back the caller's exact type, a plain `Status` parameter a `Status`. Where only the value matters, use the plain one.
- **A condition between two parameters**: `<U, T: U>`: every `T` is a `U`; one example that widens a list's item.
Elsewhere: `in` in practice → member-parameters; `exactly` in practice → shapes; the same words in a type `match` → type-matches.
Leave out: `_`, limits on alternatives, how nested conditions are read.

### reference/traits · Traits
Answers: how do I ask for what a type can do, and how does a type offer it?
From: 8.2, 13.1
Example: `Priced`: a `Ticket` and a `Room`, and a total over a list of either.
- **A list of functions a type must have**: `trait Priced: fn price(self: Self) -> Int`; no bodies, no fields, no defaults. Shared code is an ordinary generic function.
- **Meeting one is having the functions**: nothing to declare; `struct Ticket implements Priced` has it checked at the type. A function that takes more or gives something narrower also fits. A list can meet one when its items do: `fn price<T: Priced>(self: Array<T>) -> Int`, in the trait's file. More parameters are fine when they have defaults.
- **Reading a value**: `fn get name(self: Self) -> String`, met by a field or a getter; generic code reads it, never writes it.
- **Functions without a value**: `fn Self.zero() -> Self`, called `T.zero()` in generic code; example: a sum that starts at zero.
- **Traits with parameters, and `Self`**: `trait Source<T>`; `Self` is the type that meets it.
- **One trait built on others**: `trait Ordered extends Comparable & Stringable:`; meeting it is meeting each.
- **Where the functions must stand**: in the type's file or the trait's, so a type means the same everywhere. So you can give your trait to `String`, but not somebody's trait to somebody's type: pass a function there. The warning you get when it stands elsewhere.
- **Unions meet a trait when every member does**: `x.toString()` on an `Int | String`. The trait must be in view: import `Priced` beside the union, though a call on a single `Ticket` needs no import; without it, "has no field or method" (5214). Not for a trait `any` can't take: link to any-types.

### reference/any-types · Values of different types together
Answers: how do I keep an `Email` and an `Sms` in one list?
From: 8.3, 11.3
Example: `Notifier`, and everyone to be told of an order.
- **`any(Notifier)`**: a value of any type that meets the trait; it goes in by itself; `Array<any(Notifier)>`; two traits with `&`, an optional as `any(Notifier)?`. A list of `Email`s fits an `Array<any(Notifier)>`. Fields can be asked for too, to be read: `any({ name: String })`.
- **Generic or `any`?**: a table: one type for each call, known and given back, static functions work; or many types in one list, decided while it runs.
- **Calling and reading through it**: the trait's functions and getters, nothing else; a getter can't be written. `==` works: the same type and equal values.
- **Finding out what is inside**: `match` with `case Email as email:`, always ending in `case _:`, since types are never all known. A generic type can't be tested for. `if x is any(Priced) as p:` asks whether it meets another trait.
- **Which traits can't be used so**: those whose functions name `Self` anywhere but as their first parameter: a second one (`Comparable`), a result (`fn copy(self: Self) -> Self`), a type inside it (`Self.Data?`), or no value at all (`Default`), since the type is known only while it runs. The message (5150), and the way out: a second trait whose functions name plain types.
- **Sending one, and JSON**: `any(Notifier & Sendable)` to send it; it is never read from JSON.

### reference/associated-types · Types a trait asks for
Answers: how does a type name another type that belongs to it?
From: 5.2, 8.2, 8.1
Example: a form field and the data it gives: `TextField` gives a `String`, `NumberField` an `Int`.
- **A type inside a struct**: `type Data = Int` among its fields, read `NumberField.Data`; with a parameter, `Field<Int>.Data`.
- **A trait that asks for one**: `trait FormField: type Data` and `fn read(self: Self) -> Self.Data?`; generic code says `fn valueOf<F: FormField>(field: F) -> F.Data?`. Such a trait can't stand in `any(…)`, so there is no `Array<any(FormField)>`: link to any-types.
- **With a condition**: `type Data: Stringable`, so the body can print it.
- **A parameter or a type inside?**: a parameter when the user of the type chooses it, a type inside when the type itself does. A type has only one of each name.
- **Give the type argument yourself**: `fn f<T>(x: Field<T>.Data)` can't find `T` from the argument: `f<Int>(5)`.

### reference/operator-functions · Operators for your own types
Answers: how do I make `+`, `<` or `x[k]` work for my type?
From: 10.2, 6.2, 8.4
Example: `Money { amount: Decimal, currency: String }`.
- **`+` is a function**: `fn op_add(left: Money, right: Money) -> Money` in the type's file. One table: operator, function, trait. `==` works already and can't be changed, nor can `and`, `or`, `=`; no new operators. `+=` comes with it.
- **Ordering**: `op_compare` gives a negative number, zero or a positive one, and with it `<`, `<=`, `>`, `>=` and `sort()`.
- **Mixed types**: `op_multiply(left: Money, times: Int)` for `money * 3`; `3 * money` is another function.
- **Reading and writing by key**: `op_index(self, key)`, `op_setIndex(self: &…, key, value)`. An item read so is a copy: `grid[0].push(1)` is refused: change a `clone` and assign it back. With a `default` function too, a map literal builds the type: `const shelf: Stock = ["lamp": 4]`.
- **Calling a value**: `op_call`: a struct used like a function, still no function value. It takes a block: `Panel{title: "Leave"} { … }`.
- **In generic code**: `T: Addable` for `a + b`; the sum of a list.
Leave out: which operators can't be overloaded, beyond one sentence.

### reference/built-in-traits · Traits the language uses
Answers: how do I make my type print, loop or convert?
From: 8.4, 8.2
Example: a `Playlist` of songs.
- **The traits and what they switch on**: one table: trait, function to declare, what you get. The functions stand in the type's file.
- **As text**: `toString` gives `${playlist}`, `String(x)` and `"…" + x`; it is the one place a type says how it is written.
- **In a `for` loop**: `iterate` gives a function that hands out one item at a time, `Next(item)` or `Done`; usually another's: `self.songs.iterate()`. One written out, counting down.
- **From another type**: `fn Celsius.from(value: Fahrenheit)` for `Celsius(f)`, when it can't fail; `T.parse(text) -> Result<T>` when it can, with `Error.unparsed` for the message.
- **An empty one**: `T.default()`, for generic code and skipped JSON fields.
- **Membership**: `includes` gives `x in playlist`.
- **Derived for you**: `Sendable`, `Inert`, `Encodable`, `Decodable` from what a type holds; a sentence with links to sendable-values and json-values.
Elsewhere: operators → operator-functions; JSON → json-values; `dispose` → disposable-types; `await` → awaitables.

### reference/variance · When one generic type fits another
Answers: why does an `Array<Int>` fit an `Array<Int?>`, and an inbox not?
From: 8.1, 8.3
Example: a list, a printer that takes values, and an inbox, each of `Int` where `Int?` is asked.
- **What only gives values fits a wider one**: every `Int` read from the list is an `Int?`, so `Array<Int>` fits `Array<Int?>`; also structs that hold a `T`.
- **What only takes values goes the other way**: a printer that takes any `Int?` can stand where one for `Int` is asked.
- **What does both must match exactly**: were an `Inbox<Int>` an `Inbox<Int?>`, someone could send a `none` that the receiver never expected; told step by step.
- **Handles always match exactly**: `Slot`, `Inbox`, `Shared`, `Future`, and a map's keys; what to do: make it with the wider type.
- **Functions and traits follow the same rule**: `fn(Int?) -> Int` fits `fn(Int) -> Int?`; `any(Source<Int>)` fits `any(Source<Int?>)`.
- **Saying it**: the compiler works it out; `struct Feed<gives T> { next: fn() -> T }`, or `takes T`, has it checked, for a type others rely on; a trait takes neither word.

### reference/member-parameters · A type that is one of a few
Answers: how do I write code for one member of a union, known at each call?
From: 8.1
Example: `Status`, and an entry of a report for one status.
- **`S in Status`**: exactly one of its members; side by side with `S: Status`, which may be several: both take `"draft"` and keep it; `S: Status` also takes a plain `Status`, and then `S` is the whole union, while `S in Status` refuses it, so the body can count on one.
- **Its value is its name**: where the members are literals, `S` is also that value in the body: `label<"draft">()` needs no argument. Not with `S: Status`: the compiler asks for `in` (5890).
- **A union has to be narrowed first**: passing a `Status` is refused; in `case "draft" as s:` it fits.
- **In a struct**: `struct Entry<S in Status> { state: S, count: Int }`, so an `Entry<"paid">` can't be mistaken for another.

## Structs of any shape

### reference/shapes · Shapes
Answers: how do I write code for any struct that has certain fields?
From: 8.6, 8.5
Example: a total over anything with a `price`: a `Lamp` and a `Room`.
- **The fields a struct must have**: `fn total<S: { price: Int }>(items: Array<S>) -> Int`; more fields are welcome; the caller's own type is kept. A shape is a condition, never the type of a variable: the message for `p: HasPrice`. `nick: String?` still asks for the field. A getter doesn't count: ask for it with a trait.
- **Naming one**: `shape HasPrice { price: Int }`, `shape LineItem extends HasPrice { quantity: Int }`, `next: Self?` for the struct itself.
- **Writing a field needs `exactly`**: `price: exactly Int`: without it the field may hold something narrower, such as only `5`, so writing is refused. One refused example and its fix. A changed copy needs it too, and is written with `struct`: `fn raised<S: { price: exactly Int }>(item: S) -> S: struct{...item, price: item.price + 1}` keeps all other fields.
- **A condition on every other field**: `[_]: Stringable`: what a loop over all fields needs; link to field-loops.
- **Fields inside fields**: `address: { city: String }` in a shape; a trait as a field's condition: `id: Stringable`.
- **A shape, a trait or a struct type?**: one table: one known struct, its functions, its stored fields. Only structs meet a shape, never an enum, a union or a shared struct: for those a trait with a `get`.

### reference/field-keys · Field names as values
Answers: how do I pass "which field"?
From: 5.2, 8.1, 10.2
Example: orders sorted by a column the user picks.
- **`keyof(S)`: the names as a type**: `keyof(Order)` is `"id" | "items" | "total"`; a name that isn't one is refused.
- **`s[key]`: reading and writing the field it names**: with one known key it can be written too; with one of several, the value read is the union of their types.
- **`S[K]`: the field's type**: `fn get<S: {}, K in keyof(S)>(row: S, key: K) -> S[K]`, so `get(order, "total")` is an `Int`.
- **Several fields at once**: `K: keyof(S)` for some of them, where `K in keyof(S)` is one: `pick(row, "id", "total")`; what it gives back is told by mapped-types.
- **All names but some**: `keyof(S) - "id"`.
- **The type of a value**: `typeof(settings)` for a constant or function of a file.

### reference/mapped-types · Struct types from other structs
Answers: how do I get "the same fields, but …" without writing them again?
From: 5.2, 10.5, 19.1
Example: a `Settings` struct and the half-filled form for it.
- **A field for each field**: `type Draft<S: {}> = { [F in keyof(S)]: S[F]? }`; read it aloud once: for each name `F`, a field of that name with that type, made optional.
- **Some of the fields**: `Pick<Order, "id" | "total">`, `Omit<Order, "items">`, both without an import.
- **Extra fields beside them**: `{ id: String, [F in keyof(S)]: S[F] }`; over names of your own: `{ [K in "low" | "high"]: Int }`.
- **Building one**: `struct{for name, value in ...settings: [name]: value}`: a struct from a loop; field-loops has the loop. Fields of your own come first: `struct{extra: 1, for name, value in …}`. From the type alone: `fn empty<S: { [_]: Default }>() -> S: struct{for K in keyof(S): [K]: S[K].default()}`.
- **A struct that takes in another's fields**: `struct Saved<S: {}> { id: String, ...S }`, built with all the fields side by side.
Elsewhere: changing each field's type by what it is → type-matches.

### reference/field-loops · Loops over fields
Answers: how do I do something for every field of any struct?
From: 11.2, 10.5, 5.5
Example: a report of what changed between two orders.
- **Each field with its name**: `for name, value in ...order:`, once for each field, in alphabetical order; the `...` tells it from a loop over items. `other[name]` is the same field of another. `result[name] = value` writes it, where `result` is a `let` of the same type.
- **Each turn has its own type**: the body is checked for each field by itself, so `value` is an `Int` in one turn and a `String` in the next, and `match value: case Int as n:` picks code for that field alone.
- **Without a value**: `for K in keyof(S):`; `K` is the name, `S[K]` the type, whose static functions can be called: `S[K].default()`; `annotation<Label, S, K>()` reads what is attached.
- **In generic code**: `S: { [_]: Stringable }` says what every field can do, since the fields aren't known.
- **An array from the fields**: ``[for name, value in ...order: `${name}: ${value}`]``; no `if` in it.
- **Leaving and waiting**: `break`, `continue` and `await` work as in any loop; for a shared struct, `...*x`.

## Types from types

### reference/type-matches · Types chosen by a match
Answers: how do I say "for an array its item, else the type itself"?
From: 4.6, 5.5
Example: the data a form field gives, for a field, a list and a group of fields.
- **A `match` on a type**: `type ItemOf<T> = match T:` with `case Array<infer I>: I` and `case _: T`; the first case that fits gives the type. A case takes any condition, with the same words and the same short form as a type parameter: `case Comparable:`, `case extends Point:`, `case in Status:`, `case { id: Int }:`, `case String:` (short for `within String`). It stands only as the whole of an alias or of a type inside a struct.
- **Naming a part**: `infer I` in a list, a struct's field (`case { id: infer K }:`), a function's result, or its parameters as a tuple (`case fn(...infer A) -> infer R: A`).
- **A union goes through one member at a time**: so `ItemOf<Array<Int> | String>` is `Int | String`; a member that no case takes drops out, which filters a union: `case String: T`.
- **Matching a union whole**: put it in a tuple: `match (T,):` with `case (exactly Status,):`, the one place `exactly` is needed here. A tuple also matches two types at once: `match (A, B):`.
- **Types that go deep**: an alias that uses itself: the data of a form whose fields may be forms; it must end.
- **What generic code can do with one**: inside a function it is unknown until the type is; it can't be worked out from an argument: give the type. A value of it can go where all its cases' types can go; making one there is refused.
- **A better message for no match**: `@OnEmpty{"wants a list, given {T}"}`.

### reference/packs · Functions of any parameters
Answers: how do I wrap a function without knowing its parameters?
From: 8.1, 6.4
Example: `counted(f)`, a function that counts its calls and passes them on.
- **`...A` stands for a list of types**: `fn counted<...A, R>(esc f: fn(...A) -> R) -> fn(...A) -> R`; for `area(width, height)` it is `(Int, Int)`.
- **Taking them and handing them on**: `fn(...args: A) -> R: { …; f(...args) }`; `args` is a tuple that can be kept, compared and spread into the same list. Parameters of your own come before: `fn timed<...A, R>(label: String, f: fn(...A) -> R, ...args: A) -> R: f(...args)`.
- **Keeping the function's mark**: `Fn<A, R, M, S>` read part by part: parameters, result, mark, whether it can be sent; so a wrapper of a live function stays live. `fn(Int, String) -> Bool` is short for `Fn<(Int, String), Bool>`; the long form is written only to name the mark or whether it can be sent.
- **What can't be done with one**: no reading its parts, no condition on it, one for each function and last; types can't have one.

### reference/type-operators · The algebra of types
Answers: which ways are there to make a type out of others, and what does `Int - 0` mean?
From: 4.2, 4.3, 5.2, 4.6, 8.3
Example: `divide(a: Int, by: Int - 0)`, which can't be given a zero.
- **Every way to make a type**: a table to come back to, a row each with an example, how to say it aloud and its page: `A | B`, `T?`, `"draft"`, `A & B`, `A - B`, `any(X & Y)`, `keyof(S)`, `S["id"]`, `typeof(x)`, `{ [F in keyof(S)]: … }`, `match T: …`. Below it one line on what binds first: `?`, then `-`, `&`, `|`.
- **All but some values**: `Int - 0`, `Status - "paid"`, `T - None`. Subtraction as with sets: `Status - "paid"` is `"draft" | "sent"`. What is taken away is something a test can see: a literal, a type's name, `None`.
- **Proving it**: an `Int` doesn't fit an `Int - 0`, one refused call; after `if by != 0:` it does, since the test took the zero away. So the check stands once, at the caller, and `divide` needs none.
- **Both at once**: `A & B`: a value that is an `A` and also a `B`: `T & any(Stringable)`, a `T` that can also be printed. With sets: `Status & ("paid" | "late")` is `"paid"`. Parts can be read, not changed; one with no values, `Int & String`, is an error.
- **Where you meet them without writing them**: a test makes them, so they stand in messages and in what an editor shows; two messages read aloud.
Elsewhere: `&` and `|` between conditions → type-conditions; unions → unions.
Leave out: exact pairing rules, how a union's members merge.

## For library authors

### reference/mark-parameters · Code for either mark
Answers: how does one function serve durable and live code?
From: 9.2, 9.3, 9.1
Example: `twice`, which runs work it is given two times, then `each` over a list.
- **An async function without a mark already does**: `async fn pause()`; it needs no more unless it has type parameters or takes a function.
- **A mark as a parameter**: `K async fn twice<K in Persistence, T>(work: Fn<(), Future<T, K>, K>) -> T`: `K` is `Ista` or `Live`, found at the call. For a function that doesn't wait, `M fn each<T, M: Persistence = Never>(…)`, where `M` may also be none. Each head explained word by word once.
- **In a trait**: a function of a trait has a mark like any other, and a plain function meets it too; `async fn fetch(self: Self)` asks for one that serves both; `type Mode in Persistence` with `Self.Mode fn` lets each type choose.
- **What generic code may hold**: it may hold any `T`, and the caller answers for it; a type a trait asks for is plain unless it says `type Data: DataKind<Live>`.
Must warn: a function that gives `K` nothing to go by needs it written.

### reference/awaitables · Something of your own to wait for
Answers: how do I make `await` work on my own type?
From: 15.2, 19.1
Example: a barrier that opens once three have arrived.
- **`onAwait` makes a type awaitable**: `ista fn onAwait(self: Barrier, done: Resolver<Unit, Ista>)` starts the wait and returns; the shortest one hands `done` to a future: `self.arrivals.receive().onAwait(done)`. It then works in `await` and `select`.
- **A resolver answers a wait**: `done.resolve(value)` once, a second time panics; `tryResolve` says whether it was first. One let go of without an answer panics the code that waits.
- **Cancelled waits**: `done.onCancel { … }`, when another case won or the waiter went.
- **Racing safely**: `Resolver.at(done, n)` races several and gives which one; a callback from `Resolver.of { … }` runs a moment later, when another case may have won, so it can lose a message it was given.
Leave out: the order of several that resolve together, who holds a resolver.

### reference/annotations · Annotations
Answers: how do I attach information to a field or a function, and read it?
From: 5.5, 5.1
Example: `@Column{"customer_name"}` on the fields of a row, and the list of columns made from it.
- **A value attached to a declaration**: a struct value with `@`, on the line above or before it; its fields are literals, constants, variants, structs and lists of these. They can't call a function: name a constant that does.
- **The ones the language has**: a table: annotation, stands on, what it does, its page.
- **Your own**: any struct; on fields, functions, structs, enums and constants, each once; not on a field of a struct without a name. A host can read them from a built program.
- **Reading one**: `annotation<Column, S, K>()?.name ?? K` for each field in a loop, `annotation<Table, S>()` for the type; `none` where there is none; worked out while compiling.
- **The name of a type**: `annotation<TypeName, S>()`, given for every struct and enum.

### reference/own-messages · Compiler messages of your own
Answers: how does my library explain a mistake in its own words?
From: 5.5
Example: a trait `Row` for things a table can show.
- **A trait that isn't met**: `@OnUnmet{message: "{Self} can't be shown in a table: …"}`; `{Self}` is the type, `{T}` a parameter, `{{` a brace. The message before and after. A `note:` adds a second line, for what to declare.
- **A result left unused**: `@MustUse{"…"}` on a struct or enum makes ignoring it an error.
- **A function to stay away from**: `@Warn{"Use 'charge'."}` warns wherever it is used; `@BlocksRelease` beside it makes a release build refuse.
- **Code not written yet**: `todo()` stands for any body: it warns, panics when run, and a release build refuses it.
Elsewhere: `@OnEmpty` → type-matches.

### reference/glossary · Glossary
Answers: what does this word mean here?
From: "Which page explains a term" above
- **Running**, **Values**, **Types and code**: the terms of that table, in alphabetical order within each, each in one sentence of at most twenty words with a link to its page. No example. It says the same as the page, in the page's words, and adds no term of its own.

# How-to · `how-to/`

A how-to answers one question of someone at work. It opens with when it comes up and the whole short answer, code first.
Then come the sections named here, each for a case the reader may have. It explains no feature: it links to the page that does.
The hosting and production pages, and `deliver-events`, all use one program, the shop in `website/programs/shop`.

## Waiting

### how-to/deliver-events · Deliver an event to running work
Answers: a payment arrived, a manager clicked: how does the one instance waiting for it hear?
Example: the shop's payment.
- **Opening**: an inbox in the instance, a small function that fills it, and your host calling that function by the instance's name. The two `::program` parts, `paid` and `place`.
- **Find the right instance**: its name comes from what the event carries, here the order's number; the route in `server.mjs`; the key of the function called.
- **Try it**: the `curl` commands and their output, the same payment sent twice, and an order that isn't there.
- **Ignore the same event sent twice**: remember its id in the instance; services do report twice.
- **Answer the sender after the save**: when `host.call` returns, the event is kept; a frozen instance keeps nothing, and its answer says so.
- **Give the caller something back**: a function's result is the call's answer.
Must warn: don't wait for an event with a job that takes days; while a job runs, the instance's timers and calls wait.
Elsewhere: what an inbox is → inboxes; building the host → node-host.

### how-to/deadlines · Set a deadline
Answers: how do I stop waiting after a while?
Example: an answer wanted within two days.
- **Opening**: `select` with the wait and `time.delay`; the loser is withdrawn, so nothing is left to cancel. In a host of your own a job isn't cut short this way: its limit belongs in the host's function.
- **One deadline over several waits**: make the timer before the loop. The mistake, a timer made in each turn that never ends the loop, stands beside it.
- **Until a time of day**: `time.at`; one that has passed is ready at once.
- **Extending a deadline**: a `let` holding the timer, assigned anew when more time is given.
Elsewhere: how `select` decides → select; days and zones → dates-and-times; testing it → test-time.

### how-to/reminders · Send reminders
Answers: how do I nudge someone until they act?
Example: a request a manager must answer.
- **Opening**: a loop that waits a day and reminds, started without `await` and kept in a constant; it stops when the function returns.
- **Less and less often**: a list of pauses.
- **At nine in the morning**: the next day at nine in the person's zone, right across a clock change.
- **Ask somebody else after three days**: a `select` ends the first reminders and starts others; the same answer still counts, whoever gives it.
Must warn: the constant is needed, since a call nobody keeps is refused.

### how-to/schedule · Run something on a schedule
Answers: how do I run something every morning, Monday or month?
Example: a report at seven.
- **Opening**: a loop that works out the next time, waits for it and spawns the report; what it does when the process was down at seven.
- **Every hour, day, week, month or year**: the table of next times; count from the planned time, never from now.
- **Days and clock changes**: why `+ 24h` isn't tomorrow; 29 February.
- **After a long stop**: every missed run in a row, or only the newest: both programs.
- **Start it only once**: a named instance and an `ista const`.
- **Or let your host start each run**: better for work that runs for years, since each run has the newest code; the date in its name.

## Outside calls

### how-to/call-an-api · Call an API or an AI model
Answers: how do I make a request that survives a restart?
Example: a weather service, then a model that sorts tickets.
- **Opening**: the extern, and the small `ista` function that hands it over as a job.
- **Make the request in your host**: `fetch` with a time limit; the secret stays there; an `Err` for what can fail; give back the fields the type names.
- **Try it**: a `main`, and `ista run --host`.
- **Ask a model for typed answers**: ask for JSON, `json.parse<Ticket>`, and retry both a busy model and a wrong shape; a saved answer is never paid for twice.
- **Show an answer as it comes**: collect it in the host, and let the host show the pieces.
Must warn: a request can be sent twice after a crash; one that pays needs a key.
Elsewhere: why a job → jobs; keys → idempotent-calls; several at once → parallel.

### how-to/retry · Retry a failing call
Answers: how do I try again, and when do I stop?
Example: a card charge.
- **Opening**: `futures.retry(times: 5, backoff: 30s)`; the exact times it tries; the waits are saved.
- **Only try again what can pass**: an `Err` is retried; a declined card comes as an `Ok` of an enum, so it ends the retries; a promise that rejects never reaches the program.
- **For days**: a loop over your own pauses.
- **When every try has failed**: return it, ask a person, or panic, and when each is right.
Must warn: a try that timed out may have worked, so every try has the same key.

### how-to/idempotent-calls · Make a call safe to repeat
Answers: a crash can send a call twice: how do I make the second one harmless?
Example: a charge and an invoice.
- **Opening**: which calls repeat, in two sentences, and the answer: a key the other side knows a repeat by.
- **For a job, pass an id of your own**: in Ista and in the host's request header.
- **For a direct call, use the key you are given**: `effect`; keep it with the function's name and arguments, and why those too.
- **Choosing a key**: the table of good ones, and two bad ones; a second payment on purpose needs a new key.
- **A service that takes no key**: look first, set instead of add, or remember it yourself, each with what can still go wrong.
Elsewhere: seeing the repeats → test-crashes.

### how-to/parallel · Run work in parallel
Answers: how do I start several things and gather them?
Example: asking suppliers for a price.
- **Opening**: a comprehension that starts every call, and `futures.all`; an `Err` stops the rest.
- **Different things at once**: keep each call, then await each. The slow version, one after the other, stands beside it.
- **Not all of them**: the table of functions by what you want; the cheapest of those that answered.
- **A few at a time**: workers sharing one inbox.
- **In instances of their own**: `spawn` for long, independent work; a panic stays in one.

### how-to/cancel · Cancel work
Answers: how do I stop something that is running, and undo what it did?
Example: an order that is packed until someone cancels.
- **Opening**: let go of a call and it stops; no token to pass.
- **Stop one early**: `drop` lets go of the variable that holds the call: it stops at the `await` it is in, its own calls and timers with it.
- **Undo what was done**: `onExit`, always or only if it didn't go well.
- **When someone outside asks**: an inbox for cancellations beside the work in a `select`.
- **A job on its way**: one not started never runs, a running one is told through `onCancel`; what the service did is done.
Must warn: `onExit` can't wait, and a panic doesn't run it.

## Data

### how-to/json · Read and write JSON
Answers: how do I turn text into my types and back?
Example: an order with lines.
- **Opening**: `json.parse<Order>(text)` and `json.stringify`; the struct is the schema; the place an `Err` names.
- **Fields with other names**: the three annotations in one struct.
- **Several shapes**: an enum and its `_type`; exact texts for two values.
- **JSON whose shapes somebody else chose**: read `Json` and match on it. One is written as plain values: `const reply: Json = ["id": "17", "tags": ["new", none]]`. When read, a whole number is an `Int`, `3.0` too, so a price needs both cases.
- **Numbers, unknown fields and order**: exact integers, ignored extras, sorted keys.
Elsewhere: what each type becomes, forms of your own → json-values.

### how-to/validate · Refuse bad input
Answers: how do I check what a person typed, and say what to change?
Example: a leave request's email and number of days.
- **Opening**: turn input into a struct once, at the edge; an `Err` whose message says what to enter.
- **Every problem at once**: a map from field to message.
- **A value that can't be wrong**: a struct of at least two fields, one of them private and without a default, `struct Email { _text: String, _checked: Unit }`, made by `Email.parse`, and a getter to read it. A single private field isn't enough: anyone could write `Email{"nonsense"}`. It guards against mistakes, not intent: a changed copy and `json.parse` still make one (see reference/structs).
- **What is already checked for you**: types of what your host passes in; check only what a type can't say.
Must say: bad input is no bug, so never a `panic`.

### how-to/money · Calculate with money
Answers: how do I add, tax and split amounts exactly?
Example: an invoice.
- **Opening**: `Decimal`, with the invoice's exact figures; `Float` doesn't mix with it.
- **Round once, where a rule says so**: to the cent; ties away from zero or to even. Only dividing rounds by itself, to 34 digits, and it panics for a zero.
- **Split without losing a cent**: the remainder to the first ones.
- **Keep the currency with the amount**: a struct.
- **From text, to text, as JSON**: `Decimal.parse` takes a point, no comma and no currency sign; `toFixed(2)` always shows two digits where `toString()` drops zeros at the end; JSON is text, so no reader rounds it. An `Int` of cents is as exact, where a service wants one.

## Testing

### how-to/test-time · Test work that takes days
Answers: how do I test a two-week deadline in a moment?
Example: the shop's unpaid order.
- **Opening**: the program part and its test.
- **Start, wait, move, look**: the four steps, and why each `idle()` is needed; test just before the deadline too.
- **Many days in a row**: one step for each day.
- **Begin on a certain day**: `FakeClock{start: …}`.
Elsewhere: every function of a test → testing, mocks, testing-instances.

### how-to/mock · Replace an outside call in a test
Answers: how do I test without the real service?
Example: a printed receipt, then a rate, then a silent manager.
- **Opening**: `mock` a function by name, keep what it gives, look at `calls()`.
- **A call made through a job**: replace the function around it; a test runs no jobs, and the message says so.
- **Different answers over time**: a counter in the replacement.
- **An answer that never comes**: a slot nobody fills.
- **The same replacements in many tests**: a setup, and replacing one of them again.

### how-to/test-crashes · Test that a crash changes nothing
Answers: how do I know a restart in the middle does no harm?
Example: the shop's invoice, asked for twice.
- **Opening**: `spawnCrashingEveryAwait` and what the test shows.
- **Reading what it shows**: a direct call twice, an outcome that changed, two calls that belong together, each with what to do.
- **Run the tests you have this way**: use `spawnCrashingEveryAwait` where a test has `spawn`; the rest of the test stays as it is.
- **What stays the same by itself**: time, random values and logs: a repeated step gets the same time and draws, and its log lines are kept once, so no test needs to check them.
- **Jobs aren't covered**: a test runs no jobs, so check with `mock` that the function handing one over gets the same id each time.

## Hosting

### how-to/node-host · Write a host in Node.js
Answers: how do I run this in my own server? The one long how-to, up to 1,000 words; its steps are numbered.
Example: the shop, whole.
- **Set up a folder**: the commands; what each of the files to come is for, in a list.
- **The program**: which functions the host gives and which it calls; no `main`.
- **Build it**: `ista build --out`, a file name with the version in it, and why: old builds stay beside the new one.
- **A place for saves**: `store.mjs`, whole; a file-based database is enough for one process, and any other can take its place, link to own-store.
- **The functions the program asks for**: keys, `effect` for a direct call, the order's id for a job; all must be there.
- **Running the instances**: `host.mjs` whole, then what each piece does: activate, take turns, plan the next wake, try again, resume at start.
- **A web server**: `server.mjs`; put your sign-in before it.
- **Run it**: four steps with their outputs: place an order, stop the server, start it, pay: the order goes on.
- **When a function of yours fails**: the table, and what to catch.
Must warn: one process for each store; while a job runs its instance does nothing else.

### how-to/own-store · Keep instances in your database
Answers: how do I save to PostgreSQL, or run on several servers?
Example: the shop's store.
- **Opening**: a store is seven functions, in a table; the runtime never looks further.
- **Over SQLite**: the part, and why a batch is one transaction.
- **Over a network**: read before, write after, a store in memory between; the PostgreSQL code.
- **Several servers**: the lock, the table with the time to wake, who looks for what is due.
- **Delete what is done**: how to tell, and what to keep.
Must warn: the saved text belongs to a version of the package.

### how-to/limit-code · Limit what code can do
Answers: may I run code that a customer or a model wrote?
Example: a customer's rules.
- **Opening**: the three limits: what it reaches, how long a step runs, how much it saves; none is set until you do.
- **What it can reach**: read the interface before running it; guard by the calling instance; narrow functions.
- **How long a step runs**: `fuel`, what costs, how to choose a number; waiting is free.
- **How much it saves**: `snapshotBytes`.
- **Memory within a step**: a worker with a limit.
- **More for one run**: a budget for one activation or retry.
Must warn: it is the language's boundary, not the operating system's.

## In the browser

### how-to/browser · Run a program in the browser
Answers: how do I put a program into a page?
Example: a tea timer.
- **Opening**: a built program is a JavaScript module; the page is its host. The timer's code.
- **Set it up**: the packages, Vite's one setting, the build; what fails without them.
- **The page's part**: `page.html`, `page.mjs`; a click as a call that answers later, and why `onCancel` matters.
- **What ends with the page**: live code and durable code in memory; keeping a form with a store over `localStorage`; work that matters stays on the server.
- **Another bundler**: the same two settings under its own names; what the messages say without them.

### how-to/reactive-state · Keep values up to date on a page
Answers: how do totals, messages and buttons follow what a person types? A library, `/std/reactives`, not a part of the language.
Example: a cart whose total follows its count.
- **Opening**: a state is set, a computed follows; the cart. A computed that nobody reads never runs, and one runs again only when something it read has changed.
- **Reading is a call**: `count()`; what reading in a computed does.
- **A setup runs once, a computed again and again**: states are made in the setup, read in a computed; reading one in the setup is refused, with the message and the fix; states are made in the same order each time, never in an `if`.
- **One state for one fact**: a list and its filtered form are one state and one computed; storing both means keeping them equal by hand.
- **One field of a form**: a state may hold a struct; `form.field("email")` is the state of one field, to give to an input.
- **Drawing it**: the page is told what changed, as far as the library goes; the tutorial shows a whole one.
Elsewhere: every function → std/reactives; `using` → context-parameters.

## In production

### how-to/observe · Log, and see where work waits
Answers: what is this instance doing, and what did it do?
Example: an approval.
- **Opening**: `log.info` with fields and a named waiting place, in one function.
- **Logs**: same message, changing fields; one line of JSON; when a record goes out, and what a repeat or a panic does to it.
- **Where an instance stands**: `runtime.inspect` and its answer, read field by field.
- **A status for your users**: the program says it in their words.

### how-to/deploy · Deploy a new version
Answers: how do I put new code out while old work runs?
Example: the shop's second build.
- **Opening**: build under a new name, keep the old file, restart; who runs what.
- **Serve both versions**: keep the functions the old one calls, and what they mean; call only what an instance's build has.
- **Remove an old build**: count its instances; what happens if you remove it too early, with the message.
- **A bug in the old version**: leave, end and start again, or ask to stop.
- **Work that never ends**: give it an end; the host starts the next.
- **A smaller build**: `--release`, and why not on a server.
Must warn: names sort as text.

### how-to/fix-frozen · Repair a frozen instance
Answers: something froze: what now?
Example: the shop's globe, on no shelf.
- **Opening**: a frozen instance lost nothing; look, fix the cause, retry, or end it.
- **Make one freeze**: the commands, and the message in the server's log.
- **Look at it**: message, trace, where a retry begins; calls to it are refused meanwhile.
- **Fix the cause and retry**: the commands; the last step runs again from its save, with the call that began it, so nothing is sent again; `time.now()` gives the time that step first had; if the cause is still there, it freezes again.
- **Or end it**: its cleanup runs; what you must do yourself.
- **When the program is wrong**: a retry meets the bug again; deploy, end, start again.
- **Be told**: `report.frozen`.
Must warn: a deadline that passed meanwhile goes off right after a retry.

### how-to/share-code · Share code between packages
Answers: two programs need the same code: how?
Example: `prices`, used by a till.
- **Opening**: a folder with a `package.ista` is a package, linked by its path or its Git address.
- **Make the package**: `ista init` in its folder, a name, and the functions others may use; a `_` keeps the rest private.
- **Use it from a folder beside it**: the link, `ista vendor`, the import.
- **Use it from Git**: a tag, `ista add`, what to commit; choosing, moving and checking a version.
- **Functions it needs from the host**: their keys, and why to take a function as a parameter instead.
- **Before others use it**: a short list. A license file beside `package.ista` is on it.
Elsewhere: the manifest and lockfile → packages; two versions → package-copies.

# Tools · `tools/`

Pages to look things up in: tables first, few sentences, no word limit. The facts of each current page are kept, all of them;
what is listed here is where each stands.

### tools/cli · The ista command
Answers: what can the command do, and with which options?
From: the current page, src/cli
- **Opening**: the table of commands; it runs anywhere inside a package; the exit codes 0, 1 and 2, so each command fits a CI script.
- **init**: writes `package.ista`, named after the Git remote; refuses when there is one.
- **check**: every problem in the package or the files named; nothing runs; warnings alone end with 0.
- **fmt**: one format, no settings; `--check` lists what would change; how to keep one file as it is.
- **test**: files or folders, `--filter`, `--timeout`; no test found counts as a failure.
- **run**: a program's name or a file; `--store`, `--host`; where the outcome and the log go; when it ends with 1; for development only.
- **build**: a table of all its options; how `--start` names a function; that no `main` is needed.
- **What a build's interface holds**: `starts`, `externs`, `types`, `packages`, `constants`, a line each, with what a host reads it for.
- **Packages**: `add`, `remove`, `update`, `vendor`, `verify` in a table; they use the machine's `git`.
- **lsp**: one sentence, link to Editors.
- **In CI**: `verify`, `fmt --check`, `check`, `test`, in this order.

### tools/compiler-errors · Reading compiler errors
Answers: what is this message telling me?
From: the current page, src/foundation/diagnostics
- **Opening**: one message, read part by part: place, code, sentence, marks; an error stops the program, a warning doesn't. Fix the first one and check again, since one mistake can cause several.
- **A future that goes nowhere** (5025): nothing holds the call, so it would stop at once: `await` it, or keep it.
- **A case left out** (5400): the message names an example of what is missing; add the case.
- **A misspelled name** (4000): the spelling first, then a missing import.
- **A value that may be missing** (5001): `??`, or test first.
- **Durable code called from plain code** (5606): the caller needs the mark too.
- **A copy you didn't ask for** (5230): write `clone` if you want the copy.
- **A call inside a call made later** (2140): work it out first, or use braces.
- **What the numbers mean**: the table of thousands.
Each named error is one refused example of at most six lines, one sentence why, and what to write.

### tools/editors · Editors
Answers: how do I see errors and types while I type?
From: the current page, src/editor
- **Opening**: what an editor shows with the language server, in one sentence.
- **VS Code**: installing the extension from the source, for now; it takes the project's own `ista`; a folder not trusted gets colours only.
- **Neovim**: the settings, whole, with the version they need.
- **Helix**: the settings, whole.
- **Any other editor**: `npx ista lsp --stdio`, files ending in `.ista`, and the table of requests it answers.
- **When nothing shows**: the server didn't start: run `ista check` in a terminal; or the editor opened a folder outside the package.

### tools/runtime-api · JavaScript API: running programs
Answers: what does each function and option of the host's side do?
From: the current page's references
- **Opening**: the table of modules, and what "a built program" is.
- **createRuntime**: the call; a table of its options, one of its functions: `deploy`, `programOf`, `inspect`, `retry`, `terminate`.
- **A deployed program**: `activate` with a table of its options and one of what it gives, and its two warnings (timers wait for jobs; never two activations of one instance at once); `start`; `outcomeText`; which functions a host can start and how they are named.
- **States**: a table: `ready`, `waiting`, `finished`, `panicked`, `terminated`, and what each also has.
- **Your functions**: how values arrive and go back; the last argument, about the call, in a table; those that answer later: `resolver()`, `resolve`, `tryResolve`, `onCancel`, with a button as the example. What a function gets is frozen: copy it before changing it. A value given twice, unchanged, is the same object (`===`) while the instance is in memory, so a page can skip drawing it.
- **ista/live**: `start` of a built program with nothing kept; its options and its three outcomes.
- **ista/store**: the seven functions by name, and `memoryStore()`; what each does is in own-store.
- **ista/clock**: `realTime`, and `ManualClock` for tests.
- **ista/json**: `encodeJson`, `decodeJson`, for whole numbers larger than JavaScript's.
- **Refusals**: a request that can't be done rejects with a `Refusal`, nothing has run; the table of reasons.

### tools/tooling-api · JavaScript API: building tools
Answers: how do I format, check, colour or describe Ista code from JavaScript?
From: the current page, src/documentation, src/formatter
- **Opening**: two modules, for editors, build scripts and sites with Ista code; one sentence.
- **ista/formatter**: `formatText` gives the text as `ista fmt` writes it, or `undefined` for one with syntax errors; `formatTextWithin` within a width.
- **Check examples in Markdown**: `checkDocument` in a loop that prints what is wrong; the table of fence words; what an example sees of those before it; the setup file; the table of functions.
- **Color code**: `highlight` gives spans with a kind; what is counted, and that a word is a keyword only where it is one.
- **Describe a module**: `describeModule`, `describeStd`, and what each entry has; for a page of a package's functions.
