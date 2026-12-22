---
description: every page of the human docs, with the question each answers and the spec sections it covers — read before writing or reviewing a docs page
owner: tech-lead
status: active
applies_to: website
last_verified: 2026-12-22
last_updated: 2026-12-22
tags: [docs, outline]
---

# Docs outline

- **One page, one subject.** Its slug is given here, and its title says what the page is about.
- **Every page opens with its answer,** then shows code. A rule that surprises gets a "watch out" note where it bites.
- **Every reference page opens with a short program** using its subject, then gives the rules. This is the
  "teaching by example" the docs promise: there is no second page per subject.
- **The docs stand alone.** They never name, link to or quote the repository's `examples/`. Ideas those apps
  rest on (a process with views, reactive state, roles) are taught with small programs written for the page.
- **"Context parameters"** always means values a function takes with `using`; a named running program is an "instance with a name".

# Learn (P5a)

## Start: `start/`

| Slug | Page | Question |
| --- | --- | --- |
| `what-is-istalang` | What Istalang is | Is this for my problem, and what does it replace? |
| `why-istalang` | Why Istalang | Why a language, and not a library in the one I know? The reasons and limits of `design.md § Why Istalang`, each with a short program. |
| `install` | Install | How do I get `ista` and my editor working? |
| `coding-agents` | Set up your coding agent | How do I give my agent the skill and `llms.txt`? |
| `quickstart` | Quickstart | Can I see a program sleep, be killed, and carry on? |
| `tour` | A tour of the language | What does everyday code look like, on one page? |

## Tutorials: `tutorials/`

| Slug | Page | Question |
| --- | --- | --- |
| `approval` | An approval workflow | How do I wait days for a person, with reminders and a deadline? |
| `payment` | A payment that undoes itself | How do I undo finished steps when a later one fails? |
| `agent` | An AI agent that waits for people | How do I call slow tools and pause for a review? |
| `interactive-form` | A form that drives a workflow | How do a durable process and the screen people see work together? A tiny view on `/std/reactives` and a tiny host, both written on the page. |

## Concepts: `concepts/`

| Slug | Page | Question |
| --- | --- | --- |
| `awaits-and-commits` | Awaits and commits | What is saved, when, and what runs again after a crash? |
| `durable-and-live` | Durable and live code | What do `ista` and `live` mean, and which do I write? |
| `values-and-handles` | Values and handles | When is something copied, and when is it shared? |
| `lifetimes` | Lifetimes and cleanup | When is a timer, a request or a message cleaned up? |
| `errors-and-panics` | Errors and panics | What do I return, and what freezes an instance? |
| `instances-and-messages` | Instances and messages | How do running programs find, call and message each other? |
| `host` | The host | How does a program reach databases, APIs and people? |
| `versions` | Versions and deploys | What happens to running work when I deploy? |
| `types` | How types fit together | How do unions, structural traits and inference work as one? |
| `processes-and-views` | Processes and views | How do I split an app into a durable process and the screens people see, and who checks who may do what? |
| `reactive-state` | Reactive state | How do states and computed values keep a screen current? |

## Coming from: `coming-from/`

`python`, `typescript`, `kotlin`, `rust`, `workflow-engines` (Temporal, Restate, Step Functions). Each asks: what is
the same, what differs, and what will trip me?

# Look up: reference (P5b): `reference/`

Each page answers "what exactly can I write, and what does it do?" for its subject. The spec column is the
coverage check: every section of chapters 2 to 19 appears.

| Slug | Page | Spec |
| --- | --- | --- |
| `files-and-names` | Files, names, comments and docstrings | 2.1, 2.2, 2.3, 5.1 |
| `literals` | Literals and numbers | 3.1, 3.4 |
| `indented-values` | Indented values and brackets | 3.2, 3.3 |
| `built-in-types` | Built-in types and conversions: what they are, linking to their functions under `std/` | 4.1, 19.3 |
| `unions-and-optionals` | Unions, optionals and literal types | 4.2, 4.3, 10.4 |
| `type-aliases` | Written types and aliases | 4.4, 4.6 |
| `structs-and-tuples` | Structs, anonymous structs and tuples | 4.5, 5.2 |
| `enums` | Enums | 5.3 |
| `shared-structs` | Shared structs | 5.4, 7.2 |
| `variables-and-constants` | Variables, constants and destructuring | 5.1, 7.1 |
| `references` | References | 7.3 |
| `functions` | Functions and parameters | 6.1 |
| `context-parameters` | Context parameters | 6.1 |
| `methods` | Methods, static functions and callable structs | 6.2 |
| `overloads` | Overloads and function aliases | 6.3, 5.5 |
| `closures` | Function types, closures and lambdas | 6.4 |
| `trailing-lambdas` | Trailing lambdas | 6.5 |
| `generics` | Generics | 8.1 |
| `traits` | Traits and `any` | 8.2, 8.3 |
| `built-in-traits` | Built-in traits | 8.4 |
| `type-conditions` | Type conditions and shapes | 8.5, 8.6 |
| `computed-types` | Computed types and field loops | 4.6, 8.1, 11.2 |
| `marks` | Marks: `ista`, `live`, `sendable`, `inert` | 7.4, 9.1, 9.2, 9.3 |
| `operators` | Operators and precedence | 10.2, 10.3 |
| `blocks-and-loops` | Blocks, conditionals and loops | 10.1, 11.1 |
| `comprehensions` | Comprehensions | 10.5 |
| `patterns` | Patterns and exhaustiveness | 11.3, 11.4 |
| `errors` | `Result`, `?` and `panic` | 12 |
| `awaiting` | Awaiting, committing, jobs and limits | 14 |
| `futures` | Futures and resolvers | 15.2 |
| `slots-and-inboxes` | Slots and inboxes | 15.1, 15.3 |
| `select` | `select` | 15.4 |
| `disposal` | Holding and disposal | 16 |
| `annotations` | Annotations | 5.5 |
| `modules` | Modules and imports | 13.1 |
| `packages` | Packages | 13.2 |
| `programs` | Programs and instances | 17.1 |
| `externs` | Externs, their keys, and values at the boundary | 17.2, 17.3 (keys), 17.4 |
| `testing` | Testing | 18 |
| `glossary` | Glossary: instance, segment, commit, mark, handle, waypoint, host… | all |

The rest of 17.3 (the host interface) is on the tools and hosting pages below. Chapters 1, 20 and 21 hold no rules.

## Standard library: `std/` (generated, P4)

Readers look up the type they hold, so built-in types come first, each gathering its functions from whichever
module declares them; then a page per public module. All text comes from the sources'
docstrings and comments (P1b). Each function is shown once, on its type's page if it has one; its module's page links there.

- **Types:** String, Array, Map, Range, Int and Float, Optional, Result and Error, Future, Slot, `Shared` and `WeakRef`, Instance.
- **Modules** (19.1, 19.2): prelude, collections, crypto, decimal, fanout, futures, inbox, json, lifetimes, log, math,
  package, random, reactives, regex, rpc, runtime, strings, testing, time.

# Look up: how-to and tools (P5c)

## How-to: `how-to/`

| Slug | Question |
| --- | --- |
| `deadlines` | How do I stop waiting after a fixed time? |
| `reminders` | How do I nudge someone until they act? |
| `deliver-events` | How do I send an answer or event to a running workflow? |
| `retry` | How do I retry a failing call, and give up? |
| `parallel` | How do I run work in parallel and gather it? |
| `cancel` | How do I cancel work and clean up? |
| `idempotent-calls` | How do I make an external call safe to repeat? |
| `schedule` | How do I run something every day or year? |
| `call-an-api` | How do I call an HTTP API or an AI model? |
| `json` | How do I read and write JSON? |
| `validate` | How do I refuse bad input with a useful error? |
| `money` | How do I calculate with money? |
| `node-host` | How do I write a host in Node.js? |
| `browser` | How do I run a program in the browser? |
| `own-store` | How do I keep instances in my own database? |
| `limit-code` | How do I run code I don't fully trust: what it can reach, and how long and how large it may get? |
| `deploy` | How do I deploy a new version while old instances run? |
| `fix-frozen` | How do I inspect, retry or end a frozen instance? |
| `observe` | How do I log, and see where an instance waits? |
| `test-time` | How do I test a workflow that takes days? |
| `mock` | How do I replace an external call in a test? |
| `test-crashes` | How do I test that a crash changes nothing? |
| `share-code` | How do I split code into packages and share them? |

## Tools: `tools/`

| Slug | Page | Covers |
| --- | --- | --- |
| `cli` | The `ista` command | init, check, test, run, build, fmt, lsp, add, remove, update, vendor, verify |
| `editors` | Editors | `ista lsp` in any editor, and the VS Code extension |
| `runtime-api` | JavaScript API: running programs | `istalang/runtime`, `live`, `store`, `clock`, `stdlib`, `json`, `refusal` (17.3) |
| `tooling-api` | JavaScript API: building tools | `istalang/formatter`, `istalang/documentation` |
| `compiler-errors` | Compiler errors | How to read one, and the most common ones |
