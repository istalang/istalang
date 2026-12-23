---
title: Dates, times and durations
description: A Duration is a length of time, a Time is a point in time, and a DateTime is what a clock on the wall shows in some zone. How to calculate with each, and how to read and write them.
references:
  - src/stdlib/time/time.ista
  - docs/spec/03-literals-and-values/01-literals.md
next:
  - reference/awaiting
  - how-to/schedule
---

"In fourteen days" and "at nine in the morning" are different questions: the second depends on where you are, and on when the clocks change there. Ista has a type for each.

A payment is due in fourteen days, at nine in the morning in Berlin:

```ista
from '/std/time' import * as time, DateTime, Time, Zone

fn dueDate(ordered: Time) -> Result<Time>:
  const berlin = Zone.parse("Europe/Berlin")?
  const day = ordered.inZone(berlin).addDays(14)
  Ok(Time.of(DateTime{...day, hour: 9, minute: 0, second: 0, millisecond: 0}, berlin))
```

It asks what a clock in Berlin shows, goes fourteen days on, sets the hour to nine, and asks which point in time that is. `Zone.parse` gives a [`Result`](/reference/errors/), since a zone's name may be wrong, and `?` hands such a failure on to the caller.

## Durations

A duration is a whole number with a unit, without a space: `500ms`, `30s`, `90m`, `2h`, `5d`. Write `90m`, since `1.5h` is refused. A week is `7d`. A month isn't a length of time, because months differ.

Durations are added, multiplied and compared: `2h + 30m`, `2 * 1h`, `waited > 5d`. The type is `time.Duration`. Only that name needs an import, never `5d` itself.

## A point in time

`time.now()` gives the current `Time`. It is the same moment everywhere, so it knows no zone.

```ista
fn left(due: Time) -> time.Duration: due - time.now()

fn isLate(sent: Time) -> Bool: time.now() > sent + 14d
```

In durable code, `now()` stands still [between two awaits](/concepts/awaits-and-commits/), so that code which runs again sees the same time.

## What a clock on the wall shows

A `Zone` is a place's rules for its clocks, by name: `Europe/Berlin`. A `DateTime` is a date and a time of day without a zone.

| Written | Gives |
| --- | --- |
| `Zone.parse("Europe/Berlin")` | the zone, in a `Result` |
| `now.inZone(berlin)` | the `DateTime` a clock there shows |
| `Time.of(date, berlin)` | the `Time` at which a clock there shows `date` |
| `date.addDays(1)` | the same time of day, a day later |
| `date.weekday()` | 1 for Monday to 7 for Sunday |

A day isn't always 24 hours. In Berlin the clocks go back an hour in the night to 25 October 2026. From nine in the morning on the 24th:

| Added | The clock in Berlin then shows |
| --- | --- |
| `Time.of(date.addDays(1), berlin)` | `2026-10-25T09:00:00` |
| `start + 24h` | `2026-10-25T08:00:00` |

So use `addDays` for "tomorrow at the same time", and `24h` for a length of time.

- An hour that the clocks skip in spring is moved later: 02:30 on 29 March 2026 becomes 03:30.
- An hour that comes twice in autumn is the first of the two.
- A date that doesn't exist, such as 30 February, panics in `Time.of`.

## Reading and writing dates

Each has a text form, that of the standard ISO 8601. A template or `toString()` writes it, and `parse` reads it and gives a `Result`:

| Type | Its text | `parse` also reads |
| --- | --- | --- |
| `Time` | `2026-10-24T07:00:00.000Z` | another offset: `2026-10-24T09:00:00+02:00` |
| `DateTime` | `2026-10-24T09:00:00` | |
| `Duration` | `PT1H30M`; two days are `PT48H` | days: `P2D` |

A `Time` is written in UTC, which the `Z` stands for. `start.format(berlin)` writes it for a zone: `2026-10-24T09:00:00.000+02:00`.

`Time.parse` refuses a text without `Z` or an offset, since it wouldn't say which moment is meant. `DateTime.parse` refuses a date alone, such as `2026-10-24`.

[Awaiting](/reference/awaiting/) shows how to wait for a time, and [a schedule](/how-to/schedule/) how to repeat something every day. [`/std/time`](/std/time/) has every function.
