---
title: Send reminders
description: Write the reminders as a loop of their own and keep it beside the wait. It stops when the wait is over.
references:
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/15-concurrency/03-inboxes.md
  - src/stdlib/time/time.ista
---

```ista
ista const answers = Inbox.create<String>()

ista async fn remindDaily(person: String, id: String):
  while true:
    await time.delay(1d)
    remind(person, id)

ista async fn answerWithReminders(person: String, id: String) -> String:
  const reminding = remindDaily(person, id)   # runs beside us
  await answers.receive()
```

Calling `remindDaily` without `await` starts it. It runs for as long as something holds it, here the constant `reminding`. When the answer comes, `answerWithReminders` returns, `reminding` goes, and the loop is stopped in the middle of its wait.

The answer comes into an inbox: [Deliver an event](/how-to/deliver-events/) shows who puts it there.

:::caution[Watch out]
Don't leave the constant out. A call that is neither awaited nor kept [is an error](/concepts/lifetimes/#you-cant-lose-one-by-accident), since it would stop at once.
:::

## Remind less and less

Any schedule you can write as a list works:

```ista
ista async fn remindTwice(person: String, id: String):
  for pause in [1d, 3d]:
    await time.delay(pause)
    remind(person, id)
```

When the list is used up, the function ends and nobody is bothered any more.

## Remind at nine in the morning

`delay` counts from now, so a request sent at midnight reminds at midnight. To remind at a time of day, from tomorrow on, work out the next one each time:

```ista
ista async fn remindMornings(person: String, id: String, zone: time.Zone):
  const today = time.now().inZone(zone)
  let day = time.DateTime{
    year: today.year
    month: today.month
    day: today.day
    hour: 9
  }
  while true:
    day = day.addDays(1)
    await time.at(time.Time.of(day, zone))
    remind(person, id)
```

`addDays` counts calendar days, so nine stays nine when the clocks change.

## Ask somebody else after a while

Make the reminder and the change of person two branches of one `select`:

```ista
ista async fn answerOrEscalate(person: String, boss: String, id: String) -> String:
  const answer = answers.receive()
  const reminding = remindDaily(person, id)
  await select:
    case answer as given: return given
    case time.delay(3d): ()
  drop reminding
  const pressing = remindDaily(boss, id)
  await answer
```

`answer` is one wait, made before the `select` and used after it. Whoever answers first, answers.

## See also

- [Set a deadline](/how-to/deadlines/), to give up in the end.
- [Lifetimes and cleanup](/concepts/lifetimes/), for why the loop stops.
