---
title: Run something on a schedule
description: Write a loop that waits until the next time. One instance with a fixed name runs it, and it survives restarts.
references:
  - src/stdlib/time/time.ista
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/14-persistence/00-persistence.md
  - website/src/content/docs/concepts/versions.md
---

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

`time.at` waits for a moment, and the wait is saved. If the process is down at seven, the report goes out as soon as it is back.

Each report is an [instance of its own](/concepts/instances-and-messages/), so a slow or failed one doesn't hold up the next morning.

## Pick the right step

| Every | The next time |
| --- | --- |
| ten minutes | `next = next + 10m` |
| day, at a time of day | `day.addDays(1)`, then `Time.of` |
| Monday | `day.addDays(8 - day.weekday())` |
| first of the month | the next month, with `day: 1` |
| year | `DateTime{...day, year: day.year + 1}` |

Count from the time that was planned, not from `time.now()`. Otherwise each turn starts a little later than the one before.

:::caution[Watch out]
`time.now() + 24h` isn't "tomorrow at the same time". On two days of the year it is an hour off. `addDays` counts calendar days.
:::

```ista
fn nextMonth(day: time.DateTime) -> time.DateTime:
  if day.month == 12:
    time.DateTime{...day, year: day.year + 1, month: 1, day: 1}
  else:
    time.DateTime{...day, month: day.month + 1, day: 1}
```

29 February exists only every four years, and `Time.of` panics on a date that doesn't. For something yearly, pick a day that is always there.

## After a long stop

If the process was down for three days, the loop above sends three reports in a row, since each planned time has passed. To send only the newest, look at the clock after each wait:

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

## Start it once

Give the instance a name and start it only if it isn't there. The first `ista const` that reads it starts it, and later runs find it running:

```ista
ista const mornings = everyMorning(time.utc())

ista async fn watched(): await mornings

live async fn main():
  await runtime.run("mornings") watched()
```

## Or let your host do it

An instance stays on [the version of the code it started with](/concepts/versions/), so a loop that never ends doesn't get your fixes. For work that runs for years, let something outside start each run, such as your host's timer or a cron job that calls it. Each run is then short and always on the current version. Give it a name with the date in it, such as `report-2026-12-22`, and starting it twice does no harm.

## See also

- [`/std/time`](/std/time/), for zones and calendar days.
- [Deploy a new version](/how-to/deploy/).
