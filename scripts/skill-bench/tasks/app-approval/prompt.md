An office app lends equipment. `stock.ista` holds what there is, `loan.ista` the types of a loan and who may
decide. Write `borrow.ista`, exporting:

`borrow(viewer: Viewer, loan: Loan) -> LoanStatus`, an async function of durable (`ista`) code: one loan, from
asking to its end.

1. `viewer`, who asks, follows it: a view among what they follow, titled `Loan of <item>`, shows
   `<quantity> × <item>`, the status, and buttons.
2. Meanwhile everyone with the role `Keepers` is asked, in their to-do list, by a view titled
   `<name> asks for <quantity> × <item>`, `<name>` being the viewer's. It has an input `Comment` (several lines)
   and the buttons `Lend` and `Refuse`. The first answer decides. Keepers who haven't answered are reminded after
   2 days, then every day.
3. While waiting, the follower's view shows `Waiting` and a button `Withdraw`, which ends the asking: the
   status is `Withdrawn`.
4. When a keeper lends, the item's row in the table `stock` has `left` lowered by the quantity, unless
   fewer are left: then nothing changes, and the status is `Refused` with the comment
   `Only <left> left`. An item with no row has none left.
5. Once decided, the follower's view shows `Lent` or `Refused` with the keeper's comment, or `Withdrawn`, and a
   button `Done` in place of `Withdraw`. When they press it, the view goes away and the function gives the status.
