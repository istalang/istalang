This app handles requests to buy something: a buyer asks, a manager decides, and the finance page lists every
request. Managers now need to put a request on hold: neither approved nor refused, but coming back to them
later. Change the app so that:

1. The manager's view has a third button, `Hold`, beside the others. Pressing it puts the request on hold for
   3 days, with the comment as typed: the status is the new `OnHold(comment: String)`.
2. While it is on hold, the buyer's view shows `On hold` and the comment, and can still be withdrawn with
   `Withdraw`. No manager is asked meanwhile.
3. When the 3 days have passed, the request waits again: the buyer sees `Waiting`, and the managers are asked
   as at first. It can be put on hold again.
4. The table `purchases` always holds the status as it is now, on hold included.
5. On the finance page, a request on hold shows `On hold`, and the line of totals counts them:
   `<n> waiting, <n> on hold, <n> decided`.

Everything else stays as it is. Give every file you change, whole.
