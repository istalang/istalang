---
title: A resource of your own
description: A type of your own can have a cleanup, a function named dispose that runs when nothing holds the value any more. It is for what must be given back, such as a lease or an upload.
references:
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/05-declarations/04-shared-structs.md
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
---

`onExit` gives back what one function took. When the thing is passed around and stored, no single function knows when it is over. A type with a `dispose` knows it itself. This lease on a table of the shop frees the table once nobody holds the lease:

```ista
shared struct Lease { table: Int }

fn dispose(self: Lease): freeTable(self->table)

fn leaseTable(table: Int) -> Lease:
  reserveTable(table)
  new Lease{table}

ista async fn lunch(table: Int):
  const lease = leaseTable(table)
  await time.delay(1h)
```

When `lunch` returns, `lease` was the only holder, so `dispose` runs and the table is free. If `lunch` is cancelled during the hour, the same happens. Had `lunch` returned the lease, its caller would hold it, and the table would stay taken.

## `dispose` beside a shared struct

`dispose` is a function with one parameter, `self`, in the file that declares the type. You never call it. It runs when the last holder [lets go](/reference/disposal/), and `drop lease` lets go early.

Only a [shared struct](/reference/shared-structs/) can have one, because all its copies lead to one thing. A plain struct is copied, so there is no single last one to clean up after:

```ista error 5700
struct Ticket { seat: String }
fn dispose(self: Ticket): log.info(self.seat)
```

If the type holds something durable, such as an inbox, its `dispose` needs the [mark](/reference/marks/) as well:

```ista
shared struct Seat { name: String, left: Inbox<String> }

ista fn dispose(self: Seat): self->left.send(self->name)
```

## What `dispose` may do

- It can read the fields, as in `self->table`, and the whole value with `*self`.
- It can send a message, or give `self` to an `extern` function.
- It can't `await`.
- It can't keep `self`, or pass it to a function of yours, since that function could keep it. The value is about to be gone. Pass what the function needs from it, such as `self->name`.

A value is cleaned up before what it holds. So `self->left` is still there when `dispose` of a `Seat` runs.

## A host type the host must be told about

Your host may hold something open for a program, such as an upload that was begun. Declared as an [`extern shared struct`](/reference/externs/) with a `dispose`, it is given back by itself:

```ista
extern shared struct Upload

extern live async fn beginUpload(name: String) -> Upload
extern fn addPart(upload: Upload, text: String)
extern fn dispose(self: Upload)
```

When the program no longer holds the `Upload`, the host's `dispose` function is called with it and can close it. For a connection that only live code holds, the words are `extern live struct` and `extern live fn dispose`.
