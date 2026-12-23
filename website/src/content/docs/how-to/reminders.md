---
title: Send reminders
description: How durable code reminds somebody every day, less and less often or each morning at nine, until they answer, and how it turns to somebody else after three days.
references:
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/15-concurrency/03-inboxes.md
  - src/stdlib/time/time.ista
next:
  - how-to/deadlines
  - how-to/schedule
  - concepts/lifetimes
---

Dana has to answer a request and forgets it. Write the reminders as a loop of their own, and let it run beside the wait for the answer:

```ista
ista const answers = Inbox.create<Bool>()
ista fn answer(yes: Bool): answers.send(yes)

ista async fn remindDaily(person: String, id: String):
  while true:
    await time.delay(1d)
    sendEmail(person, `Request ${id} is waiting for you.`)

ista async fn approved(manager: String, id: String) -> Bool:
  const reminding = remindDaily(manager, id)      # runs beside the next line
  await answers.receive()
```

Calling `remindDaily` without `await` starts it, and the constant `reminding` keeps it running. When the answer comes, `approved` returns and lets go of the constant, which stops the loop in the middle of its wait. Your host calls `answer`, as in [Deliver an event](/how-to/deliver-events/).

:::caution[Watch out]
The constant is needed, although nothing reads it. A call that is neither awaited nor kept would stop at once, so the compiler [refuses it](/concepts/lifetimes/).
:::

After a crash, a reminder can be sent a second time. [Make a call safe to repeat](/how-to/idempotent-calls/) shows how the host leaves out the repeat.

## Less and less often

A list holds the pauses, here one day, then three, then a week:

```ista
ista async fn remindThrice(person: String, id: String):
  for pause in [1d, 3d, 7d]:
    await time.delay(pause)
    sendEmail(person, `Request ${id} is waiting for you.`)
```

After the last one the function ends and nobody is reminded any more, while `approved` goes on waiting. Call it there in place of `remindDaily`.

## At nine in the morning

`time.delay(1d)` counts from now, so a request made at midnight reminds at midnight. This loop works out the next day at nine where the person lives:

```ista
ista async fn remindMornings(person: String, id: String, zone: time.Zone):
  const today = time.now().inZone(zone)
  let next = time.DateTime{year: today.year, month: today.month, day: today.day, hour: 9}
  while true:
    next = next.addDays(1)
    await time.at(time.Time.of(next, zone))
    sendEmail(person, `Request ${id} is waiting for you.`)
```

- `inZone` gives the date and time a clock there shows, and `Time.of` turns such a date back into a point in time.
- `addDays` counts calendar days. Nine therefore stays nine when the clocks change, where `24h` would be an hour off.

The zone comes from `time.Zone.parse("Europe/Berlin")`, which gives a `Result` because the name may be wrong. [Dates, times and durations](/reference/dates-and-times/) has more.

## Ask somebody else after three days

When Dana stays silent, the reminders go to another person:

```ista
ista async fn approvedBySomebody(manager: String, deputy: String, id: String) -> Bool:
  let reminding = remindDaily(manager, id)
  await select:
    case answers.receive() as yes: return yes
    case time.delay(3d): reminding = remindDaily(deputy, id)
  await answers.receive()
```

After three days the `select` runs its second case. The assignment lets go of the first loop, so Dana's reminders stop after the second and the deputy's begin.

Both waits read the same inbox, so an answer counts whoever gives it, Dana included. The first wait took nothing when it lost, so no answer can be lost between the two. To end the waiting as well, [set a deadline](/how-to/deadlines/).
