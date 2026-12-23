A help desk keeps tickets. `tickets.ista` holds their types. Write `rules.ista`, the rules alone, with no
input or output, exporting:

- `act(ticket: &Ticket, by: String, action: Action, on: String) -> Result<Status, String>`, which does `action`
  to the ticket and gives its new status, or refuses it with a reason and changes nothing. `by` is who acts,
  `on` the date. Each action done adds an `Event` to the ticket's `history`, last, with the note as given
  here:
  - `Assign(to)` works on any ticket but a closed one: it sets the assignee and makes the ticket `Active`.
    Its note is `to <to>`. A closed one is refused: `The ticket is closed.`
  - `Close(answer)` closes an `Active` ticket, its note the answer without spaces around. It is refused with
    `Only an active ticket can be closed.` otherwise, and with `An answer is needed.` when the answer is
    blank.
  - `Reopen` makes a closed ticket `Open` again, with no assignee; its note is `reopened`. Any other ticket is
    refused: `The ticket isn't closed.`
- `find(tickets: Array<Ticket>, query: Query) -> Found`, a page of the tickets matching a query:
  - `search` matches a ticket whose `title` or `from` holds it, whatever the case and the spaces around it; a
    blank one matches all;
  - `status`, when given, matches that status alone;
  - `order` sorts by urgency (`Urgent` first, then `Normal`, then `Low`) or by `opened`, newest first. Tickets
    alike keep the order they came in;
  - `page` counts from 1, a page holding `pageSize` (5) tickets; a page past the end is the last one, and one
    below 1 the first;
  - `Found` tells the page's `rows`, the `total` of every match, the number of that `page`, and how many `pages`
    there are, 1 at least.
