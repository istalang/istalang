---
title: Log, and see where work waits
description: How to follow an instance from outside, with log records that can be searched, a name for each place where it waits, and a status that its users understand.
references:
  - src/stdlib/log/log.ista
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/14-persistence/00-persistence.md
  - src/runtime/instance-state.ts
  - src/cli/log-lines.ts
next:
  - how-to/fix-frozen
  - std/log
  - how-to/test-crashes
---

An approval that nobody has answered for three days looks like one that is stuck. Two things tell them apart: a log of what happened, and a name for the place where the instance waits. This approval has both:

```ista title="requests.ista"
from '/std/inbox' import Inbox
from '/std/log' import * as log
from '/std/time' import * as time

ista const answers = Inbox.create<Bool>()
ista fn answer(approved: Bool): answers.send(approved)

ista async fn approve(id: String, euros: Int) -> Bool:
  log.info("approval asked", struct{id, euros})
  @Waypoint{"Dana's answer"}
  const approved = await select:
    case answers.receive() as yes: yes
    case time.delay(5d): false
  log.info("approval given", struct{id, approved})
  approved
```

- **`log.info`** writes a record: a message, and fields in a struct without a name.
- **`@Waypoint{"…"}`** names the wait on the line below it.

## Logs

[`log`](/std/log/) has `debug`, `info`, `warn` and `error`, and the fields can be left out. Keep the message the same each time and put what changes into the fields, so that you can search for either.

Under `ista run`, each record is one line of JSON on the error stream:

```json
{"fields":{"euros":900,"id":"7"},"instance":"request-7","level":"info","message":"approval asked","time":"2026-12-23T15:10:01.607Z"}
```

`instance` names the instance that wrote it, so a filter on it tells the story of one request. In a host of your own, each activation gives you [its records as `logs`](/tools/runtime-api/). They aren't kept in the store, so pass them on at once to where your other logs go.

A record of durable code goes out only when the instance is saved. This has two effects:

- **After a crash,** code that runs again logs once, not twice.
- **After a panic,** the records since the last save are missing. The panic's own message says what happened.

Live code has no saves, so its records go out at once.

## Where an instance stands

Your host can ask at any time, because this reads the last save and runs nothing:

```js
runtime.inspect('request-7');
```

For the approval above it gives:

```js
{
  state: { kind: 'waiting', until: 1798470602878n, watching: [] },
  waitingAt: [{ waypoint: "Dana's answer", location: '/pkg/requests:11:20' }],
}
```

- **`kind`** is `waiting` for a healthy instance. A frozen one has `panicked` here, with [its message and place](/how-to/fix-frozen/).
- **`until`** is when its next timer is due, in milliseconds since 1970. Without a timer it is `undefined`.
- **`watching`** names the instances whose end it waits for.
- **`waitingAt`** has an entry for each async call that waits, so a function that awaits another adds one of its own. `location` is the file, line and column. `waypoint` is `undefined` where you gave no name.

A name stays the same when the lines move, so it is what to show or to search for. [Tests](/reference/testing-instances/) can wait for it too.

## A status for your users

A waypoint is for you. For Sam, who asked, the program says where things stand in words that Sam knows:

```ista
extern fn setStatus(id: String, status: String)

ista async fn request(id: String, euros: Int):
  setStatus(id, "waiting for Dana")
  const approved = await approve(id, euros)
  setStatus(id, if approved: "approved" else: "declined")
```

The host writes the status to a table, and your pages read that table. After a crash the same status may be written twice, which does no harm.
