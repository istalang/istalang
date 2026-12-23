---
title: Processes and views
description: Split an app into a durable process that holds the facts and decides, and views that show them and ask. The process checks every answer, since a view can't be trusted.
references:
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - skills/istalang/references/apps.md
  - website/src/content/docs/tutorials/interactive-form.md
  - website/src/content/docs/how-to/deliver-events.md
---

An app that people use has two halves. A request waits for days, decides, and must never be lost. A screen changes with every key, in a browser you don't control. Write them as two things:

| | The process | A view |
| --- | --- | --- |
| Is | one `ista async fn` per request | a function that draws, or a small loop around one |
| Holds | the facts: who asked, what was decided | what isn't sent yet: a half-typed reason, an open tab |
| Does | decides, and calls services | shows, and asks |
| Ends | when the work is done | when the process no longer needs it |

Both are Istalang, so they share the types and the rules. That is the point of having them in one program.

## The process opens the view

It is tempting to begin with the screens, and let buttons change a table. Then no single place says what happens to a request. Turn it round: the process runs from start to end, and shows a view whenever it needs a person.

```ista
ista async fn leave(request: Request) -> String:
  const answer = await askManager(request)
  if answer.approved: "approved" else: `rejected: ${answer.reason}`
```

`askManager` draws the question, and waits at an inbox:

```ista
ista const answers = Inbox.create<Answer>()

ista fn answered(answer: Answer): answers.send(answer)

ista async fn askManager(request: Request) -> Answer:
  show(request.manager, View.Question(request))
  await answers.receive()
```

`show` is your host's: it keeps what it was given and draws it in that person's browser. When they press a button, the host [calls `answered`](/how-to/deliver-events/) in this request's instance.

The wait is saved, so it can last for weeks. [A form that drives a workflow](/tutorials/interactive-form/) builds exactly this, down to the web page.

## Several people at once

The person who asked may change their mind while the manager thinks. Give that its own inbox, and wait for whichever comes first:

```ista
ista async fn decided(request: Request) -> String:
  const outcome = await select:
    case askManager(request) as answer:
      if answer.approved: "approved" else: "rejected"
    case cancels.receive(): "cancelled"
    case time.delay(5d): "expired"
  show(request.manager, View.Nothing)
  outcome
```

What loses is let go of. The last `show` takes the question off the manager's screen, so there is no button left for something already settled.

## Showing what changes

A view gets the facts as arguments. When they change, the process shows it again with the new ones:

```ista
ista async fn followed(request: Request) -> String:
  show(request.employee, View.Status("Waiting for your manager."))
  const answer = await askManager(request)
  show(request.employee, View.Status("Your manager answered. HR is next."))
  await askHr(request)
```

What only the view cares about, such as which row is open, never goes into the process's decisions. It is a [state](/concepts/reactive-state/) of the view.

## Who may do what

A view runs in a browser, and anyone can send your server anything. Hiding a button stops an honest user, not a request made by hand. So these three rules decide who may act:

1. **The host says who it was.** It knows from the login. The program never takes a name from what the browser sent.
2. **The process checks whether they may.** It checks when the answer arrives, not when the view was opened. In between, the person may have changed jobs.
3. **The view uses the same check** to decide what to show.

```ista
fn mayDecide(person: Person, request: Request) -> Bool:
  "manager" in person.roles and person.id != request.employee

ista async fn decision(request: Request) -> Answer:
  while true:
    const answer = await askManager(request)
    if mayDecide(personOf(answer.by), request): return answer
    log.warn("refused an answer", struct{request: request.id, by: answer.by})
```

`mayDecide` is an ordinary function, so a test can go through every case. An answer from someone who may not give it changes nothing, and the process asks again.

:::caution[Watch out]
`answer.by` comes from your host, which adds it to what the browser sent. If you let the view send it, anyone can be anyone.
:::

## Where each thing goes

| You have | Put it in |
| --- | --- |
| a fact others rely on | the process, or a table it writes |
| a rule | a plain `fn`, used by both |
| text being typed, a filter, an open panel | the view's state |
| a list over many requests | a view that asks your database through the host |
| "what happens next" | the process, and only there |

## See also

- [A form that drives a workflow](/tutorials/interactive-form/), step by step.
- [Reactive state](/concepts/reactive-state/), for the inside of a view.
- [Instances and messages](/concepts/instances-and-messages/), when a view and a process talk more than once.
