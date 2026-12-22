A small office app pays people back what they spent. `expenses.ista` holds its table and roles. Write
`claims.ista`, exporting three async functions of durable (`ista`) code:

- `expensesPage(viewer: Viewer)`, a page's process. It shows `viewer` the page below; someone without the role
  `Staff` sees nothing at all.
- `sendClaim(viewer: Viewer, claim: Claim) -> Result<RowId, String>`, which adds a claim to the table as
  `viewer`'s, waiting, and starts `settleClaim` for it as a process of its own, without waiting for it. It
  gives the row's id. A blank `what` is refused with `Say what it was for.`, and an amount below 1 with
  `The amount must be 1 EUR or more.`; then nothing is added or started.
- `settleClaim(id: RowId, name: String, claim: Claim)`, which asks everyone with the role `Approvers`, in their
  to-do list, by a view titled `<name> spent <euros> EUR`. It shows `what` and has the buttons `Pay` and
  `Refuse`. The first answer sets the row's status, `Paid` or `Refused`.

The page has:

- the inputs `What for` (one line of text) and `Amount` (a number), and a button `Send`, which sends the
  claim. A claim sent shows in the list;
- a table of `viewer`'s own claims, the newest first: what for, `<euros> EUR`, and `Waiting`, `Paid` or `Refused`;
- the line `Paid so far: <n> EUR`, adding up those paid.
