---
title: Keep instances in your own database
description: A store is seven small functions that read and write by name. Write them over your database, and save each batch in one transaction.
references:
  - src/runtime/store.ts
  - website/programs/shop/store.mjs
  - website/programs/shop/remote.mjs
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - website/src/content/docs/concepts/versions.md
  - src/runtime/host/entries/activation.ts
  - src/definition/formats/format.ts
---

The runtime keeps nothing itself. You give it a store, an object with these functions:

| Function | Does |
| --- | --- |
| `readSnapshot(name)` | the saved text of an instance, or `undefined` |
| `writeSnapshots(changed)` | writes each text of a `Map` under its name, over the old one |
| `instances()` | the names of all of them |
| `readDefinition(hash)`, `writeDefinition(hash, bytes)` | a program's bytes by their hash. Only used for programs that weren't built to a module |
| `readLegend(hash)`, `writeLegend(hash, text)` | what a program's saved instances mean, by the program's hash. A newer program needs it to [take over an instance](/concepts/versions/#when-the-old-code-is-gone) whose own program is gone |

It never looks inside your database, and you never need to look inside the text.

## Over SQLite

::program{file="shop/store.mjs" part="store"}

```js
const store = sqliteStore(new DatabaseSync('shop.db'));
const runtime = createRuntime({ store, … });
```

**Write a batch as one transaction.** One activation can change an instance and start others. Either all of that is saved, or none. If half of it were, an instance could wait for one that doesn't exist.

`istalang/store` has `memoryStore()`, for tests.

## Over a network

The functions above answer at once, without a promise. A database across a network can't do that. So read before the activation and write after it, with a store in memory in between:

::program{file="shop/remote.mjs" part="remote"}

The program may ask about an instance that wasn't read yet, such as one it started last week. Then that one is read, and the activation runs again from the start. Nothing of the first try was saved, so this is like a crash: calls to the outside can repeat, [which they must allow anyway](/how-to/idempotent-calls/).

This store keeps no legends, so an instance whose build is gone is refused with `unknownDefinition`. Put the build back, and it goes on.

A new runtime for each activation is cheap, since the program is already compiled. Nothing stays in memory, so this also suits a serverless function.

With PostgreSQL and the `postgres` package, `rows` is a transaction:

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

The transaction stays open while the activation runs its jobs. Keep jobs short, or set a limit with the activation's [`signal`](/tools/runtime-api/#activate).

## Several servers

Two activations of one instance at the same time would each save over the other. The runtime doesn't check this. The lock in the example above does: the second waits until the first has saved. Different instances still run at the same time.

The servers also share the work of waking. The table says when:

```sql
create table instances (
  name  text primary key,
  saved text not null,
  wake  bigint            -- milliseconds, or null while nothing is due
);
create index on instances (wake);
```

Every second or so, each server looks for names whose `wake` has passed, and calls `activateFrom` for them without a `call`. If two servers find the same one, the lock makes the second wait, and it finds nothing left to do.

- **An instance that another one spawned** is in `changed` as well, with a time of its own.
- **An instance that waits for another one's end** is looked at every minute. That is simpler than telling it, and can't be missed when the two run on different servers.

## Delete what is done

The runtime never deletes. An instance that is called by name stays, since somebody may call it again. When your work is over, delete its row: nothing refers to it but instances that wait for its end. Keep the legends: they are small, one for each program you deployed.

`inspect` tells you what is over: the state is `finished` or `terminated`, or nothing is left in `waitingAt`.

:::caution[Watch out]
The text belongs to the version of `istalang` that can read it. An update may change it. The release notes will say so.
:::

## See also

- [Write a host in Node.js](/how-to/node-host/), which uses this store.
- [JavaScript API](/tools/runtime-api/#istalangstore).
