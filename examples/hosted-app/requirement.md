A browser projection of the same build. It would keep the full program's tables and identity, so snapshots still resume, but strip the bodies of everything the browser never runs. A simple rule fits this design:
- kept: the view instance's reach, minus live code (the loop, the kit and the views);
- stripped: live code, because only the server's copy runs queries, plus every ista function the view instance can't reach, which is the case logic and actions.

The query function is captured by query(...), so the browser bundle sees that it exists, but not its body. The runtime would accept a snapshot under a projection of the program it names.

---

P24 and ensure state/computed created/read in the correct scopes
