Write `bag.ista`: a generic bag, a value that holds items and how many of each it has. It exports:

- `struct Bag<T>`, and `bagOf(items)`, the bag of an array's items, for any item type;
- methods of a bag:
  - `add(item, count)`, which changes the bag it is called on; `count` is 1 by default. Adding a count
    below 1 changes nothing;
  - `count(item) -> Int`, 0 for an item it doesn't hold, and `size() -> Int`, all counts together;
  - `items() -> Array<(T, Int)>`, each distinct item once with its count, in the order first added;
  - `map(f)`, the bag of `f(item)` for each item, keeping counts: items `f` maps to equal values are counted
    together;
  - `keep(f)`, the bag of the items for which `f(item, count)` is true;
- operators: `a + b` is the bag of both's items; `bag[item]` is `count(item)`; `for (item, count) in bag`
  goes over `items()`, and `item in bag` tells whether the bag holds the item;
- a trait `Priced` that asks for `price(self: Self) -> Int`, and `total(bag) -> Int`, for a bag of any type
  meeting `Priced`: the price of everything in it. A type meets it by having the function: the test's own
  struct does.

A bag is a plain value: changing a copy of one leaves the other as it was.
