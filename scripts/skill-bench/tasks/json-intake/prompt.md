A shop receives orders as JSON text. Write `orders.ista`, exporting:

- the types `Order` (`id: String`, `customer: String`, `lines: Array<Line>`, `coupon: String?`) and `Line`
  (`sku: String`, `quantity: Int`, `cents: Int`, the price of one);
- the enum `Refusal`: `Malformed(message: String)`, `Empty`, `BadLine(index: Int, why: String)` and
  `UnknownCoupon(code: String)`;
- `readOrder(text: String) -> Result<Order, Refusal>`, which decodes the text and checks the order;
- `totalCents(order: Order) -> Int`, what the order costs;
- `importAll(texts: Array<String>) -> Imported`, where `Imported` holds `orders: Array<Order>`, those read,
  and `refused: Array<(Int, Refusal)>`, the position of each text refused and why, both in order.

The rules of `readOrder`, the first broken one being the answer:

1. Text that isn't JSON of an `Order` is `Malformed`, with the decoding error's message. `coupon` may be left
   out or `null`. An amount written as text (`"2"`) is malformed.
2. An order with no lines is `Empty`.
3. The first line with a `quantity` below 1 is `BadLine(index, "quantity")`; one with negative `cents` is
   `BadLine(index, "price")`. `index` counts from 0. Of one line, the quantity is checked first.
4. The coupons are `TEN` and `HALF`, in any case and with spaces around: ` ten ` is `TEN`. Another is
   `UnknownCoupon` with the code as it was sent. An order read holds the coupon as `TEN` or `HALF`.

`totalCents` adds up the lines, then takes off 10 % for `TEN` or 50 % for `HALF`, rounding the total down to a
whole cent.
