---
title: Log, and see where an instance waits
description: Write records with std log. Name the places where your workflow waits, and your host can tell you which one an instance is at.
references:
  - src/stdlib/log/log.ista
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/14-persistence/00-persistence.md
  - src/runtime/instance-state.ts
  - src/cli/log-lines.ts
---

```ista
from '/std/log' import * as log

ista async fn approve(id: String, euros: Int) -> Bool:
  log.info("approval asked", struct{id, euros})
  @Waypoint{"manager's answer"}
  const approved = await answers.receive()
  log.info("approval given", struct{id, approved})
  approved
```

## Logs

`log.debug`, `info`, `warn` and `error` take a message and, if you like, fields. Put what changes into the fields and keep the message the same, so you can search for either.

Under `ista run` each record is a line of JSON on the error stream:

```json
{"fields":{"euros":900,"id":"r-1"},"instance":"main","level":"info","message":"approval asked","time":"2026-12-22T14:15:02.936Z"}
```

`instance` is the name of the workflow that wrote it, so a filter on it tells one workflow's story.

In your own host, [an activation gives you its records](/tools/runtime-api/#activate), and you send them where your other logs go.

:::note
A record goes out when the instance is saved. Code that runs again after a crash logs once, and a stretch that panicked logs nothing: its panic says what happened.
:::

## Where does it stand?

`@Waypoint{"…"}` names the statement after it. Your host asks for an instance, and gets every place it waits at:

```js
runtime.inspect('request-7');
```

```js
{
  state: { kind: 'waiting', until: 1799160926578n, watching: [] },
  waitingAt: [{ waypoint: "manager's answer", location: '/pkg/requests:6:20' }],
}
```

- **`until`** is when its next timer is due, in milliseconds. Without a timer, it is `undefined`.
- **`watching`** names the instances whose end it waits for.
- **`waitingAt`** has one entry for each branch that waits. A wait without a waypoint has only its line.

Asking reads the last save and runs nothing, so you can do it whenever you like.

## A status for your users

Where the code stands is for you. For people, have the program say it, in words they know:

```ista
extern fn setStatus(id: String, status: String)

ista async fn order(id: String):
  setStatus(id, "waiting for payment")
  await payments.receive()
  setStatus(id, "on its way")
```

The host writes the status to a table, and your pages read that table. Writing it twice does no harm.

## See also

- [Look at a frozen instance](/how-to/fix-frozen/).
- [`/std/log`](/std/log/), and [the crash that logs once](/how-to/test-crashes/).
