---
title: Processes and views
description: Split an app into a durable process that holds the facts and decides, and views that show them and ask. The process checks every answer, since a view can't be trusted.
---

An app that people use has two halves with different lives. A request waits for days and must never be lost. A screen is open for minutes, in a browser you don't control. Write them as two things:

| | The process | A view |
| --- | --- | --- |
| Is | an `ista async fn` | a live function, or a drawing your component library runs |
| Lives | until the work is done | while somebody looks at it |
| Holds | the facts: who asked, what was decided | what isn't sent yet: a half-typed reason, an open tab |
| Does | decides, and calls services | shows, and asks |
| After a restart | carries on | is drawn again |

Both are Istalang, so they share the types and the rules. That is the point of having them in one program.

## The process opens the view

It is tempting to begin with the screens, and let buttons change a table. Then no single place says what happens to a request. Turn it round: the process runs from start to end, and opens a view whenever it needs a person.

```ista
ista async fn leave(request: Request) -> String:
  const answer = await askManager(request)
  if answer.approved: "approved" else: `rejected: ${answer.reason}`
```

To the process, asking a person is one more slow call. `askManager` hands the view over as a job and waits for its result:

```ista
ista async fn askManager(request: Request) -> Answer:
  await runtime.delegate approvalView(request.manager, request)
```

If the server restarts, the job runs again and the view is back. [A form that drives a workflow](/tutorials/interactive-form/) builds exactly this, down to the web page.

## Several people at once

Everything you can do with a wait you can do with a view. The person who asked may change their mind while the manager thinks:

```ista
ista async fn decided(request: Request) -> String:
  await select:
    case askManager(request) as answer:
      if answer.approved: "approved" else: "rejected"
    case cancelled(request): "cancelled"
    case time.delay(5d): "expired"
```

When one of them answers, the other's view is withdrawn. There is no button left on a screen for a question that is already settled.

## Showing what changes

A view gets the facts as arguments. When they change, the process opens it again with the new ones. Keep the old view in a variable, and assign over it:

```ista
ista async fn followed(request: Request) -> String:
  let shown = statusView(request.employee, "Waiting for your manager.")
  const answer = await askManager(request)
  shown = statusView(request.employee, "Your manager answered. HR is next.")
  await askHr(request)
```

What only the view cares about, such as which row is open, never goes to the process. It is a [state](/concepts/reactive-state/) of the view.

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
