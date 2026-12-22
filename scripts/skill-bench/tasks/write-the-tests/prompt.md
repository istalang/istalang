`waitlist.ista` is a finished module. Write its tests: `waitlist.test.ista`, a test module with one suite or
more, run by `ista test`. Don't change the module.

The tests must pass on the module as it is, and fail on a module that breaks any of these rules:

1. `join` adds a person at the end and gives their place, counting from 1. It refuses someone already listed
   and a fourth person, leaving the list as it was.
2. `leave` takes a person off and says whether they were listed; the others keep their order.
3. `offer` offers a free seat to the people of a list in order, telling each (`tell`) when their turn comes, and
   gives the first who accepts, or none when nobody does. Who refuses is passed over at once.
4. Each has 2 hours to reply; then the next one's turn comes.

They run with no host, so replace what it would do (`tell`), reply as it would (`replied`), and use a fake clock,
so no test waits for real time.
