---
title: Run something on a schedule
description: 'How to run something every morning, Monday or month: a loop that waits for the next planned time, what it does after a long stop, and when your host should start each run instead.'
references:
  - src/stdlib/time/time.ista
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/14-persistence/00-persistence.md
next:
  - how-to/reminders
  - std/time
  - how-to/deploy
---

A report has to go out every morning at seven. A loop works out the next time, waits for it, and starts the report:

```ista
fn sevenOn(day: time.DateTime) -> time.DateTime:
  time.DateTime{year: day.year, month: day.month, day: day.day, hour: 7}

ista async fn everyMorning(zone: time.Zone):
  let next = sevenOn(time.now().inZone(zone))
  while true:
    next = next.addDays(1)
    await time.at(time.Time.of(next, zone))
    const date = next.toString()
    spawn sendReport(date)
```

- `next` is what a clock in `zone` shows, beginning with tomorrow at seven. `Time.of` turns it into the point in time that `time.at` waits for.
- [`spawn`](/reference/instances/) runs each report in an instance of its own, so a slow or broken one doesn't hold up the next morning.

The wait is saved. If the process is down at seven, the report goes out as soon as it is back.

## Every hour, day, week, month or year

Only the line that works out `next` changes:

| Every | The next time |
| --- | --- |
| hour | `next = next + 1h`, where `next` is a `Time` and needs no `Time.of` |
| day | `next = next.addDays(1)` |
| Monday | `next = next.addDays(8 - next.weekday())` |
| first of the month | `next = nextMonth(next)`, below |
| year | `next = time.DateTime{...next, year: next.year + 1}` |

`weekday()` gives 1 for Monday to 7 for Sunday. A month has no fixed length, so its next first day is put together by hand:

```ista
fn nextMonth(day: time.DateTime) -> time.DateTime:
  if day.month == 12: time.DateTime{...day, year: day.year + 1, month: 1, day: 1}
  else: time.DateTime{...day, month: day.month + 1, day: 1}
```

Each line counts from the planned time, never from `time.now()`. The loop always wakes a moment late, and counting from now would add up those moments.

## Days and clock changes

`time.now() + 24h` isn't "tomorrow at the same time". Where clocks change, a day in spring has 23 hours and one in autumn 25, so the report would come an hour off. `addDays` counts calendar days, and seven stays seven.

A date that doesn't exist makes `Time.of` panic. 29 February is missing in most years, and the 31st in five months, so plan for a day that is always there.

## After a long stop

If the process was down for three days, `everyMorning` sends three reports in a row, because each planned time has passed and is ready at once. That is right when every day needs its report.

To send only the newest, look at the clock after each wait:

```ista
# The last seven o'clock that has passed.
fn lastMorning(zone: time.Zone) -> time.DateTime:
  const today = sevenOn(time.now().inZone(zone))
  if time.Time.of(today, zone) > time.now(): today.addDays(-1) else: today

ista async fn everyMorningOnce(zone: time.Zone):
  while true:
    await time.at(time.Time.of(lastMorning(zone).addDays(1), zone))
    const date = lastMorning(zone).toString()
    spawn sendReport(date)
```

After the stop, the loop wakes once. `lastMorning` then gives today's date, and the days between are skipped.

## Start it only once

Two loops would send every report twice. An instance with a fixed name and an `ista const`, made once in that instance, keep it to one:

```ista
ista const mornings = everyMorning(time.utc())
ista async fn watched(): await mornings

live async fn main():
  await runtime.run("mornings") watched()
```

The first start of the program makes `mornings`, which begins the loop. Every later start finds it there and waits for the same one.

## Or let your host start each run

An instance stays on [the build it started with](/concepts/versions/), so a loop that runs for years never gets your fixes. For such work, let a timer in your host or a cron job start each report as a new instance. Each run is then short and has the newest code.

Put the date in its name, such as `report-2026-12-22`, and have the host [start it only if there is none of that name](/how-to/node-host/). Starting it twice then does no harm.
