---
title: Keep instances in your database
description: How a host saves instances to a database of your own, such as SQLite or PostgreSQL, and what it takes to run them on several servers.
references:
  - src/runtime/store.ts
  - website/programs/shop/store.mjs
  - website/programs/shop/remote.mjs
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - src/runtime/host/entries/activation.ts
  - src/definition/formats/format.ts
next:
  - how-to/node-host
  - how-to/deploy
  - tools/runtime-api
---

The runtime saves through a **store**, an object with seven functions that you write over your database. You never need to look into the texts it saves:

| Function | Does |
| --- | --- |
| `readSnapshot(name)` | gives an instance's saved text, or `undefined` |
| `writeSnapshots(changed)` | writes each text of a `Map` under its name, over the old one |
| `instances()` | gives all names |
| `readLegend(hash)`, `writeLegend(hash, text)` | keep a build's legend, which says what its saves mean. A newer build needs it to [take over an instance](/concepts/versions/) whose own build is gone |
| `readDefinition(hash)`, `writeDefinition(hash, bytes)` | keep a compiled program, only for programs not built to a module |

## Over SQLite

This is the store of [the shop's host](/how-to/node-host/):

::program{file="shop/store.mjs" part="store"}

`writeSnapshots` writes its batch as one transaction. One run can change an instance and start others. If half of that were saved, an instance could wait for one that doesn't exist.

The host takes it as an option:

```js
const store = sqliteStore(new DatabaseSync('shop.db'));
const host = new Host({ store, … });
```

For tests, `ista/store` has `memoryStore()`.

## Over a network

The seven functions answer at once, and a database across a network can't. So `activateFrom` reads before the instance runs and writes after it, with a store in memory in between:

::program{file="shop/remote.mjs" part="remote"}

- **It may run twice.** If the program asks about an instance not read yet, that one is read and the run begins again. Its outside calls then repeat, as [after a crash](/how-to/idempotent-calls/).
- **It keeps no legends.** An instance whose build is gone is refused with `unknownDefinition` until you put the build back.
- **It leaves nothing in memory,** so it fits a serverless function too. Its host wakes nothing, since `elsewhere` says that every instance is another's to wake, and a new one is cheap, because the program is already compiled.

With PostgreSQL and the `postgres` package, `rows` works inside a transaction:

```js
const ran = await sql.begin(async (transaction) => {
  await transaction`select pg_advisory_xact_lock(hashtext(${name}))`;
  const rows = {
    read: async (each) => {
      const [row] = await transaction`select saved from instances where name = ${each}`;
      return row?.saved;
    },
    write: async (changed) => {
      for (const { name, saved, wake = null } of changed) {
        await transaction`
          insert into instances (name, saved, wake) values (${name}, ${saved}, ${wake})
          on conflict (name) do update set saved = excluded.saved, wake = excluded.wake`;
      }
    },
  };
  return activateFrom(rows, name, { programs, externs, call });
});
```

The transaction stays open while jobs run, so keep them short, or cut them off with the activation's [`signal`](/tools/runtime-api/).

## Several servers

Two servers running one instance at once would save over each other, and the runtime doesn't check. The first line of the transaction locks the name, so the second server waits until the first has saved. Different instances still run side by side.

The table tells every server when an instance is due:

```sql
create table instances (
  name  text primary key,
  saved text not null,
  wake  bigint            -- milliseconds, or null while nothing is due
);
create index on instances (wake);
```

Every second or so, each server looks for names whose `wake` has passed, and calls `activateFrom` for them without a `call`. If two find the same name, the second finds nothing left to do.

- **An instance that another one started** is written too, with its own `wake`.
- **One that waits for another's end** is looked at every minute.

## Delete what is done

The runtime never deletes, so rows of finished work are yours to remove. `runtime.inspect(name)` gives the state `finished` or `terminated` for it. An instance called by name stays `waiting`, with an empty `waitingAt`, because it can always be called again.

Keep a row while another instance waits for its end, or while a late request may come: a repeated order would start afresh. Keep the legends too: they are small, one for each build.

:::caution[Watch out]
The saved text belongs to the version of the `ista` package that can read it. An update may change it, and its release notes will say so.
:::
