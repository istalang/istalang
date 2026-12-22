---
description: every page of the human docs, with the question each answers — read before writing or reviewing a docs page
owner: tech-lead
status: active
applies_to: website
last_verified: 2026-12-22
last_updated: 2026-12-22
tags: [docs, outline]
---

# Docs outline

Each page answers one question. Learn pages are read in order; look-up pages are landed on from search.
Every page opens with its answer, then shows code. A rule that surprises gets a "watch out" note where
it bites.

# Learn (P4a)

## Start
- **What Istalang is:** is this for my problem, and what does it replace?
- **Install:** how do I get `ista` and my editor working?
- **Quickstart:** can I see a program sleep, be killed, and carry on?
- **A tour of the language:** what does everyday code look like, on one page?

## Tutorials
- **An approval workflow:** how do I wait days for a person, with reminders and a deadline?
- **A leave-request app:** how do I build pages, forms and a process people use? Grows into `examples/hosted-app`'s `leave`.
- **A payment that undoes itself:** how do I undo finished steps when a later one fails?
- **An agent that waits for people:** how do I call slow tools and pause for a review?

## Concepts
- **Awaits and commits:** what is saved, when, and what runs again after a crash?
- **Durable and live code:** what do `ista` and `live` mean, and which do I write?
- **Values and handles:** when is something copied, and when is it shared?
- **Lifetimes:** when is a timer, a request or a message cleaned up?
- **Errors and panics:** what do I return, and what freezes an instance?
- **The host:** how does a program reach databases, APIs and people?
- **Instances and versions:** what happens to running work when I deploy?
- **Types without ceremony:** how do unions, structural traits and inference fit together?
- **Reactive views:** how do states, computed values and contexts work in an app's screens?

## Coming from
- **Python**, **TypeScript**, **Kotlin**, **Rust**, **Temporal and Step Functions:** what is the same, what differs, and what will trip me?

# Look up (P4b)

## How-to
- Time out and set deadlines
- Send reminders until something happens
- Retry a failing call
- Run work in parallel and gather it
- Cancel work and clean up
- Make an external call safe to repeat
- Write a host in Node.js
- Read and write JSON
- Validate input
- Test a workflow that takes days
- Test that a crash changes nothing
- Schedule recurring work
- Split code into packages and share them
- Use Istalang with a coding agent (the skill, `llms.txt`)

## By example
One short page per feature, a program first and three to five lines under it: variables, strings and
templates, numbers, optionals, structs, enums and `match`, unions, arrays and maps, comprehensions,
indented values, functions and overloads, lambdas and trailing lambdas, references, shared structs,
generics, traits, operators, `Result` and `?`, `select`, `spawn`, slots and inboxes, `hold` and `drop`, contexts,
annotations, tests.

## Language reference
Complete for a developer, with nothing about how the toolchain does it:
- Files, names and keywords
- Literals and numbers
- Indented values and brackets
- Built-in types and conversions
- Unions, optionals and literal types
- Structs and anonymous structs
- Enums
- Shared structs and references
- Variables and destructuring
- Functions, parameters and overloads
- Lambdas and trailing lambdas
- Context parameters
- Generics
- Traits and `any`
- Type conditions and shapes
- Computed types and field loops
- Marks: `ista`, `live`, `sendable`, `inert`
- Operators and precedence
- Conditionals and loops
- Patterns
- Errors and panics
- Awaiting, committing and determinism
- Futures, slots, inboxes and `select`
- Lifetimes and disposal
- Annotations
- Modules and imports
- Packages
- Programs, externs and values at the boundary
- Testing

## Standard library
One generated page per public module, plus the prelude (built in P3; P4b adds each page's opening and one example).

## Tools
- The `ista` command
- Editors
- The JavaScript API (`istalang/runtime`, `istalang/live`)
- Compiler errors: how to read one, and the most common ones
