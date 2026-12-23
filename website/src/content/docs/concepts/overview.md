---
title: The parts of a running program
description: Three parts carry work that waits for days. Your application is the host, each piece of work is an instance, and a store keeps what is saved.
references:
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/14-persistence/00-persistence.md
  - src/runtime/store.ts
next:
  - concepts/durable-and-live
  - concepts/awaits-and-commits
---

Work that waits for days can't depend on one process, because processes are stopped, updated and restarted. So three parts share it: your application, the running piece of work, and a place where that work is kept.

Take a leave request. Sam asks for some days off, and Dana answers, perhaps days later:

```ista
ista const answers = Inbox.create<Bool>()
ista fn answer(yes: Bool): answers.send(yes)

ista async fn leave(days: Int):
  askDana(days)
  const approved = await answers.receive()
  tellSam(if approved: "Enjoy your days off." else: "Not this time.")
```

The word `ista` marks code that is saved while it waits, [durable code](/concepts/durable-and-live/). `leave` asks Dana and then waits at the `await`. Dana's answer comes in through `answer`, which puts it in the inbox `answers`, a queue of messages that `leave` reads from. The three parts below make this work.

## Your application is the host

A program doesn't run by itself. An application of yours runs it, such as a Node.js server or a web page, and is called its **host**. The host does three things:

- It starts programs, and calls functions in them, such as `answer` when Dana clicks a button.
- It provides the functions that reach the outside. Here these are `askDana` and `tellSam`, which might send emails. [A program and its host](/concepts/host/) shows how.
- It keeps what the program saves.

You don't need to write a host to begin. The command `ista run` is one, made for development.

## An instance is one piece of work

An **instance** is one running piece of durable work, with its own memory and its own name. Sam's request is one instance, named `leave-17` for example. A colleague's request is another, running the same program with other values in its variables.

A thousand open requests are a thousand instances. That costs little, because an instance that waits needs no memory and no processor time. Only its saved state remains.

## The store keeps what waits

The **store** is where the host keeps what is saved. At every `await` in durable code, the instance's variables and its place in the code go there. The instance can then leave memory, and the host loads it again when what it waits for has happened.

You write the store over a database you already have. For development, `ista run --store saved` uses a folder named `saved`.

[Awaits and commits](/concepts/awaits-and-commits/) tells what a save holds, and what a crash between two saves repeats.

## What happens between asking and answering

The diagram follows Sam's request from the question to the answer:

```mermaid
sequenceDiagram
  participant B as Browsers
  participant H as Host
  participant I as leave-17
  participant S as Store
  B->>H: Sam asks
  H->>I: start
  I->>S: save at the await
  Note over B,S: days pass
  B->>H: Dana answers
  S->>I: load
  H->>I: call answer
  I->>H: tell Sam
```

The process that loads `leave-17` may be another one than the process that started it, on another machine too. The program can't tell the difference: its variables have their values, and it goes on after the `await`.
