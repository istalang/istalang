An invoice is paid only after someone approves it. `invoices.ista` holds the types and what the host
provides. Write `approval.ista`, exporting:

`approveInvoice(invoice: Invoice) -> Outcome`, an async function of durable (`ista`) code. It:

1. waits for the decision on the invoice, which comes into the inbox `decisions`, for at most 5 days from its
   start;
2. while it waits, reminds the approver (`remind(invoice.approver, …)`) every day: the first reminder
   one day after the start, then one each day. None is sent on day 5, when the deadline passes. The text
   is `Invoice <id>: <n> days left`, with `n` the whole days left until the deadline (4, 3, 2, 1);
3. on `Approved`, pays with `pay(invoice.id, invoice.amount)` and gives `Outcome.Paid` with the receipt,
   or `Outcome.Failed` with the error's message when paying fails;
4. on `Rejected`, gives `Outcome.Rejected` with the reason, and pays nothing;
5. gives `Outcome.Expired` when the deadline passes first.
