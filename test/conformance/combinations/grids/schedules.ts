/**
 * An async call holding a disposable, started each way, holding it each way, in each kind of code,
 * and ended each way (docs/work/language-coverage/design.md §4): awaited, let go of, losing a
 * `select` or winning one. Async × cancellation × disposal escaped as runtime bugs
 * (research/bug-history.md, P3); §16 makes each ending's effect exact, since disposal is
 * deterministic and synchronous: a value is disposed when its last holder's block ends, and a call
 * disposed stops where it waits, releasing its variables (§16, "What disposing does"). So every cell
 * reads its disposable's disposals before the ending, none, and after it, exactly one.
 *
 * - The disposable counts its disposals in a `Shared` cell its run reads (§19.1).
 * - A losing `select` case is disposed when the `select` ends (§15.4), so its call's disposable is.
 * - The call's value says which case won, and that the callee saw its disposable undisposed.
 */

import { capitalized, type GeneratedRun, indented } from '../generated.ts';
import type { Grid, Row } from '../grids.ts';
import { type EventMark, holderHelpers } from '../holding.ts';

/** What every cell declares: the counted disposable, and calls a `select` races against. */
const declarations = [
  'shared struct Tracked { log: Shared<Int> }',
  'fn dispose(self: Tracked): self->log->value += 1',
  'ista async fn quickIsta() -> String: "q"',
  'live async fn quickLive() -> String: "q"',
  'ista async fn slowIsta() -> String:',
  '  await pauseIsta()',
  '  await pauseIsta()',
  '  "s"',
  'live async fn slowLive() -> String:',
  '  await pauseLive()',
  '  await pauseLive()',
  '  "s"',
];

type Mark = Exclude<EventMark, 'simple'>;

/** How the callee holds its disposable: its parameters' tail, its lines, and the check it ends with. */
const holdings = {
  parameter: { parameter: ', held: Tracked', lines: [], at: 'held' },
  local: { parameter: '', lines: ['const held = new Tracked{log}'], at: 'held' },
  captured: {
    parameter: '',
    lines: ['const kept = new Tracked{log}', 'const held = fn(): kept'],
    at: 'held()',
  },
  field: {
    parameter: '',
    lines: ['const holder = Holding{item: new Tracked{log}}'],
    at: 'holder.item',
  },
} satisfies Record<string, { parameter: string; lines: readonly string[]; at: string }>;

/** How the call starts: its declarations, and its expression, given the callee's arguments. */
const shapes = {
  direct: { start: (callee: string, args: string) => `${callee}(${args})` },
  nested: { start: (callee: string, args: string) => `outer${capitalized(callee)}(${args})` },
  generic: { start: (callee: string, args: string) => `${callee}(${args})` },
  closure: { start: (callee: string, args: string) => `(fn(): ${callee}(${args}))()` },
} satisfies Record<string, { start: (callee: string, args: string) => string }>;

/** The lines ending a started call, `call`, and what the run's value then is. */
const endings = {
  awaited: (call: string) => [
    `const run = ${call}`,
    'const before = log->value',
    'const won = await run',
  ],
  dropped: (call: string) => [
    `const run = ${call}`,
    'const before = log->value',
    'drop run',
    'const won = "dropped"',
  ],
  selectLoser: (call: string, mark: Mark) => [
    'const before = log->value',
    'const won = await select:',
    ...indented([`case quick${capitalized(mark)}() as v: v`, `case ${call} as v: v`]),
  ],
  selectWinner: (call: string, mark: Mark) => [
    'const before = log->value',
    'const won = await select:',
    ...indented([`case ${call} as v: v`, `case slow${capitalized(mark)}() as v: v`]),
  ],
} satisfies Record<string, (call: string, mark: Mark) => readonly string[]>;

/** The value each ending gives before the disposals: which case won, or the callee's own. */
const winners = {
  awaited: 'held',
  dropped: 'dropped',
  selectLoser: 'q',
  selectWinner: 'held',
} satisfies Record<keyof typeof endings, string>;

type Dimension = 'shape' | 'holding' | 'ending' | 'mark';

export const grid: Grid<Dimension> = {
  name: 'schedules',
  dimensions: {
    shape: Object.keys(shapes),
    holding: Object.keys(holdings),
    ending: Object.keys(endings),
    mark: ['ista', 'live'],
  },
  cell: (row, id) => cellOf(row, id),
};

function cellOf(row: Row<Dimension>, id: number): Omit<GeneratedRun, 'name'> {
  const mark = row.mark as Mark;
  const head = `${mark} async fn`;
  const holding = holdings[row.holding as keyof typeof holdings];
  const shape = row.shape as keyof typeof shapes;
  const callee = `holds${id}`;
  const generic = shape === 'generic';
  const parameters = `log: Shared<Int>${generic ? ', tag: U' : ''}${holding.parameter}`;
  const args = `log${generic ? ', 0' : ''}${holding.parameter === '' ? '' : ', new Tracked{log}'}`;
  const calleeDeclaration = [
    `${head} ${callee}${generic ? '<U>' : ''}(${parameters}) -> String:`,
    ...indented([
      ...holding.lines,
      `await pause${capitalized(mark)}()`,
      `if ${holding.at}->log->value == 0: "held" else: "disposed early"`,
    ]),
  ];
  const outer =
    shape === 'nested'
      ? [
          `${head} outer${capitalized(callee)}(log: Shared<Int>${holding.parameter}) -> String:`,
          `  await ${callee}(log${holding.parameter === '' ? '' : ', held'})`,
        ]
      : [];
  const ending = endings[row.ending as keyof typeof endings];
  const call = shapes[shape].start(callee, args);
  return {
    declarations: [...holderHelpers, ...declarations, ...calleeDeclaration, ...outer],
    body: [
      'const log = new Shared<Int>{value: 0}',
      ...ending(call, mark),
      '`${won}:${before},${log->value}`',
    ],
    type: 'String',
    mark,
    expected: {
      outcome: JSON.stringify(`${winners[row.ending as keyof typeof endings]}:0,1`),
    },
  };
}

/** A call winning a `select` keeps the disposable it was given until its caller returns (B900). */
const keptByWinner = { bug: 'B900', observed: { outcome: '"held:0,0"' } };

export const knownBugs = {
  'schedules · direct · parameter · selectWinner · ista': keptByWinner,
  'schedules · generic · parameter · selectWinner · live': keptByWinner,
  'schedules · nested · parameter · selectWinner · ista': keptByWinner,
};
