A buyer asks several shops for their price of an item. `shops.ista` gives `quoteOf(shop, item)`, which asks one
shop. Write `best-quote.ista`, exporting:

`bestQuote(item: String, shops: Array<String>, wanted: Int) -> Best`, an async function of durable (`ista`) code:

1. it asks every shop at once, never one after another;
2. a shop that fails (`Err`) is asked again, one minute after its failure, at most 3 times in all; then it is
   given up. Other shops don't wait for it;
3. the first quote of `wanted` cents or less wins at once;
4. when every shop has answered or was given up, the lowest quote wins; of equal ones, that of the shop listed
   first;
5. 10 minutes after the start it stops waiting: the lowest quote so far wins;
6. with no quote, or no shops, it gives `Best.NoQuote`.

Once it has its answer, nothing it started goes on: no shop is asked again, and an ask still waiting is
cancelled.
