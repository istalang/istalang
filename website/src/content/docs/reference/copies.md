---
title: Copies and clone
description: Copying a list or a map costs nothing until one of the copies changes. The word clone marks the places where such a change makes a real copy.
references:
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
next:
  - reference/parameter-words
---

A list given to someone else is still your list: whatever they do with theirs, yours stays the same. To make this cheap, both share one list in memory until one of them changes it. Only then is it copied, and since copying a long list takes time, Ista wants the place to be seen in the code.

This function gives a cart with one item more, and leaves the first cart as it was:

```ista
struct Item { name: String, price: Int }
struct Cart { items: Array<Item>, total: Int = 0 }

fn withItem(before: Cart, item: Item) -> Cart:
  let after = clone(before)
  after.items.push(item)
  after.total += item.price
  after
```

## Two holders and a change need a `clone`

Without the word, the compiler refuses the line that makes the second holder, and points at the change that would copy:

```ista error 5230
fn withGift(before: Array<Item>, gift: Item) -> Array<Item>:
  let after = before
  after.push(gift)
  after
```

`before` is never used again here, but a parameter's list still belongs to the caller too, so there are two holders. There are two ways out:

- `let after = clone(before)`, as above.
- `mut before` in the function's head, which makes the parameter [a copy of the function's own](/reference/parameter-words/). A caller that goes on using its list then writes the `clone`.

Your editor offers to write the `clone` for you. If a copy ever escapes the compiler, `ista test` fails at the line that makes it.

## `clone` costs nothing until a change

`clone(before)` doesn't copy the list. It adds a second holder of the same one, whatever its length. The first change through one of the two makes the copy, and after that each has its own.

## Reading one out of another

A list inside a list is held by the outer one. So changing what you read out of it needs the word as well:

```ista
fn extended(rows: Array<Array<Int>>) -> Array<Int>:
  let row = clone(rows[0])
  row.push(0)
  row
```

`rows[0]` stays as it was. To change it in its place, write `rows[0].push(0)` on a `rows` that is a `let`.

Putting one value in two places makes two holders too:

```ista error 5232
fn twice(batch: &Array<Array<Int>>):
  const row = [1, 2]
  batch.push(row)
  batch.push(row)
```

The second line becomes `batch.push(clone(row))`.

## When it isn't needed

Only a change to a list or a map asks for a `clone`. None is needed in these cases:

- **You set a field of a struct.** After `let after = cart`, `after.total = 0` is fine, because it changes only the small struct. `after.items.push(item)` changes the list inside, so it does need one.
- **The first name is never used again,** and the list was made in this function. Then there is only one holder left.
- **Nothing changes.** Any number of names can read one list.
- **The value is a number, a text or a [handle](/concepts/values-and-handles/).** A number or text never changes in place, and a copy of a handle is meant to lead to the same thing.

A `clone` that serves nothing gets a warning, so each one you read in a program stands for a copy that may happen.
