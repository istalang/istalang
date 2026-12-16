# Debts

- A literal receiver whose own call is a link of a chain is still settled alone: `fn a() -> Array<Int>: Bag{label: "n"}.chain([]).put([1])` (`chain<T>(self: Bag<T>, items: Array<T>) -> Bag<T>`) gives 5100 on `Bag`, while `put(chain(Bag{label: "n"}, []), [1])` checks clean. `chains.target` reads the inner call settled; spec §6.2 says a receiver and its plain call choose alike. Outside P2's criteria (literal as direct callee/receiver only); found by QA of p2.
