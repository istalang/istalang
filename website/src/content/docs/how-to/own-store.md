---
title: Keep instances in your own database
description: A store has five functions that read and write text by name. Write them over your database, and save each batch in one transaction.
---

The runtime keeps nothing itself. You give it a store, an object with these functions:

| Function | Does |
| --- | --- |
| `readSnapshot(name)` | the saved text of an instance, or `undefined` |
| `writeSnapshots(changed)` | writes each text of a `Map` under its name, over the old one |
| `instances()` | the names of all of them |
| `readDefinition(hash)`, `writeDefinition(hash, bytes)` | a program's bytes by their hash. Only used for programs that weren't built to a module |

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
      for (const [each, saved] of changed) {
        await transaction`
          insert into instances (name, saved) values (${each}, ${saved})
          on conflict (name) do update set saved = excluded.saved`;
      }
    },
  };
  return activateFrom(rows, name, { programs, externs, call });
});
```

The transaction stays open while the activation runs its jobs. Keep jobs short, or set a limit with the activation's [`signal`](/tools/runtime-api/#activate).

## Several servers

Two activations of one instance at the same time would each save over the other. The runtime doesn't check this. The lock in the example above does: the second waits until the first has saved. Different instances still run at the same time.

They also need to agree on who wakes what. Keep the time in the table, next to the text:

```sql
create table instances (
  name  text primary key,
  saved text not null,
  wake  timestamptz
);
```

After each activation, set `wake` from `ran.state.until`. Every server then looks for rows whose time has come, and wakes them. If two find the same one, the lock makes the second wait, and it finds nothing left to do.

## Delete what is done

The runtime never deletes. An instance that is called by name stays, since somebody may call it again. When your work is over, delete its row: nothing refers to it but instances that wait for its end.

`inspect` tells you what is over: the state is `finished` or `terminated`, or nothing is left in `waitingAt`.

:::caution[Watch out]
The text belongs to the version of `istalang` that can read it. An update may change it. The release notes will say so.
:::

## See also

- [Write a host in Node.js](/how-to/node-host/), which uses this store.
- [JavaScript API](/tools/runtime-api/#istalangstore).
