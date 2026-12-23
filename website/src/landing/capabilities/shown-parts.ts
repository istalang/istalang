/** The parts of the two programs their demonstrations act out, with the words that hold them to the code. */

/** The cases of `outcome`'s `select`. */
export const lanes = [
  { waits: 'verdicts.receive()', outcome: '"answered by cfo"' },
  { waits: 'cancels.receive()', outcome: '"cancelled: changed my mind"' },
  { waits: 'deadline', outcome: '"expired"' },
] as const;

/** What the program must say for the lanes to be its cases. */
export const raced = lanes.map(({ waits }) => `case ${waits}`);

/** In the order they go, the last made first, each with the words of the program that make it. */
export const holdings = [
  { kind: 'timer', name: 'time.delay(5d)', end: 'cancelled', made: 'case time.delay(5d)' },
  { kind: 'call', name: 'remindDaily(id)', end: 'stopped', made: 'hold remindDaily(id)' },
  { kind: 'message', name: 'to finance, unread', end: 'taken back', made: 'sendRevertible(id)' },
  { kind: 'message', name: 'to legal, unread', end: 'taken back', made: 'sendRevertible(id)' },
  {
    kind: 'onExit',
    name: 'log("approval closed")',
    end: 'ran',
    made: 'onExit log("approval closed")',
  },
] as const;

/** What the program must say for `approve` to hold these. */
export const held = holdings.map(({ made }) => made);
