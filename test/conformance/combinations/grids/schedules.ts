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
 * - The callee holds it as a parameter or in each holder of ../holding.ts but a reassigned one,
 *   whose first value is disposed as it is reassigned, a disposal no ending makes.
 * - A shape starts the call: directly, through an outer async function, as a generic callee, or
 *   from a closure, each owning how it declares the callee and calls it.
 * - A losing `select` case is disposed when the `select` ends (§15.4), so its call's disposable is.
 * - The call's value says which case won, and that the callee saw its disposable undisposed.
 */

import { capitalized, type GeneratedRun, indented, type Mark } from '../generated.ts';
import type { Grid, Row } from '../grids.ts';
import { type Held, holderHelpers, holders } from '../holding.ts';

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

interface Parameter {
  readonly name: string;
  readonly type: string;
}

/** How the callee holds its disposable: the parameters and arguments that adds, and its lines. */
interface Holding extends Held {
  readonly parameters: readonly Parameter[];
  readonly args: readonly string[];
}

const tracked = 'new Tracked{log}';

const holdings: Readonly<Record<string, Holding>> = {
  parameter: {
    parameters: [{ name: 'held', type: 'Tracked' }],
    args: [tracked],
    lines: [],
    at: 'held',
  },
  ...Object.fromEntries(
    Object.entries(holders)
      .filter(([name]) => name !== 'reassigned')
      .map(([name, holder]) => [name, { parameters: [], args: [], ...holder(tracked, 'held') }]),
  ),
};

/** The callee a cell starts: its head, parameters, the arguments its call passes, and its body. */
interface Callee {
  readonly name: string;
  readonly head: string;
  readonly parameters: readonly Parameter[];
  readonly args: readonly string[];
  readonly body: readonly string[];
}

/** A call started: its expression, and what it declares, the callee among it. */
interface Started {
  readonly call: string;
  readonly declarations: readonly string[];
}

const declared = ({ head, name, parameters, body }: Callee, typeParameters = '') => [
  `${head} ${name}${typeParameters}(${parameters.map((each) => `${each.name}: ${each.type}`).join(', ')}) -> String:`,
  ...indented(body),
];

const called = (name: string, args: readonly string[]) => `${name}(${args.join(', ')})`;

const shapes = {
  direct: (callee) => ({ call: called(callee.name, callee.args), declarations: declared(callee) }),
  nested: (callee) => {
    const outer: Callee = {
      ...callee,
      name: `outer${capitalized(callee.name)}`,
      body: [
        `await ${called(
          callee.name,
          callee.parameters.map(({ name }) => name),
        )}`,
      ],
    };
    return {
      call: called(outer.name, callee.args),
      declarations: [...declared(callee), ...declared(outer)],
    };
  },
  generic: (callee) => ({
    call: called(callee.name, ['0', ...callee.args]),
    declarations: declared(
      { ...callee, parameters: [{ name: 'tag', type: 'U' }, ...callee.parameters] },
      '<U>',
    ),
  }),
  closure: (callee) => ({
    call: `(fn(): ${called(callee.name, callee.args)})()`,
    declarations: declared(callee),
  }),
} satisfies Record<string, (callee: Callee) => Started>;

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
  const holding = holdings[row.holding] as Holding;
  const { call, declarations: started } = shapes[row.shape as keyof typeof shapes]({
    name: `holds${id}`,
    head: `${mark} async fn`,
    parameters: [{ name: 'log', type: 'Shared<Int>' }, ...holding.parameters],
    args: ['log', ...holding.args],
    body: [
      ...holding.lines,
      `await pause${capitalized(mark)}()`,
      `if ${holding.at}->log->value == 0: "held" else: "disposed early"`,
    ],
  });
  const ending = endings[row.ending as keyof typeof endings];
  return {
    declarations: [...holderHelpers, ...declarations, ...started],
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
  'schedules · generic · parameter · selectWinner · ista': keptByWinner,
  'schedules · direct · parameter · selectWinner · live': keptByWinner,
  'schedules · nested · parameter · selectWinner · ista': keptByWinner,
};
