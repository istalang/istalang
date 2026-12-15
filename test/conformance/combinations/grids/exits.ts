/**
 * A value of each kind, held each way, read where control leaves a block, a loop or a function
 * (docs/work/language-coverage/design.md §4): temporaries and holders released at `break`,
 * `continue`, a `return` out of a loop, a match arm's tail and a function's end escaped as ownership
 * timing bugs (research/bug-history.md, P1). Every cell reads its value as made just before the exit,
 * value semantics (§7.2) saying nothing between changes it.
 *
 * - Kinds and holders are ../holding.ts's; a destructuring binds the value beside a discarded `_`.
 * - A wait before the exit puts a suspension between holding and leaving, as an `await` in a loop does.
 * - Every cell runs in ista code, waits being ista's, and its value is a `String`.
 */

import { type GeneratedRun, indented, type RunBody } from '../generated.ts';
import type { Grid, Row } from '../grids.ts';
import { holderHelpers, holders, type Kind, kinds } from '../holding.ts';

/** How a value is held: the lines making it and its holder, and where it reads. */
const holdings = {
  local: (kind: Kind) => ({ lines: [`const held = ${kind.make}`], at: 'held' }),
  field: (kind: Kind) => heldBy(holders.field(kind.make, 'held')),
  element: (kind: Kind) => heldBy(holders.element(kind.make, 'held')),
  mapValue: (kind: Kind) => heldBy(holders.mapValue(kind.make, 'held')),
  capture: (kind: Kind) => heldBy(holders.capture(kind.make, 'held')),
  destructured: (kind: Kind) => ({ lines: [`const held, _ = (${kind.make}, 0)`], at: 'held' }),
} satisfies Record<string, (kind: Kind) => { lines: readonly string[]; at: string }>;

function heldBy({ make, at }: { make: string; at: string }) {
  return { lines: [`const held = ${make}`], at };
}

/** A way control leaves the code holding a value. */
interface Exit {
  /**
   * The cell's body, and a function of its own named after `id` where it needs one, around `held`,
   * the lines holding a value then waiting, and `read`, the read of it just before the exit.
   */
  readonly around: (held: readonly string[], read: string, id: number) => RunBody;
}

const scoped = (id: number) => `scoped${id}`;

const exits = {
  functionEnd: {
    around: (held, read, id) => ({
      body: [`await ${scoped(id)}()`],
      declarations: [`ista async fn ${scoped(id)}() -> String:`, ...indented([...held, read])],
    }),
  },
  break: {
    around: (held, read) => ({
      body: [
        'let out = ""',
        'for i in 0..3:',
        ...indented([...held, 'if i == 1:', ...indented([`out = ${read}`, 'break'])]),
        'out',
      ],
    }),
  },
  continue: {
    around: (held, read) => ({
      body: [
        'let out = ""',
        'for i in 0..3:',
        ...indented([...held, 'if i != 1: continue', `out = ${read}`]),
        'out',
      ],
    }),
  },
  loopReturn: {
    around: (held, read, id) => ({
      body: [`await ${scoped(id)}()`],
      declarations: [
        `ista async fn ${scoped(id)}() -> String:`,
        ...indented([
          'for i in 0..3:',
          ...indented([...held, `if i == 1: return ${read}`]),
          'panic("unreached")',
        ]),
      ],
    }),
  },
  matchArm: {
    around: (held, read) => ({
      body: [
        'match chosen():',
        ...indented(['case 1:', ...indented([...held, read]), 'case _: panic("unreached")']),
      ],
    }),
  },
} satisfies Record<string, Exit>;

const waits = { none: [], await: ['await pauseIsta()'] } satisfies Record<
  string,
  readonly string[]
>;

type Dimension = 'kind' | 'holding' | 'exit' | 'wait';

export const grid: Grid<Dimension> = {
  name: 'exits',
  dimensions: {
    kind: Object.keys(kinds),
    holding: Object.keys(holdings),
    exit: Object.keys(exits),
    wait: Object.keys(waits),
  },
  cell: (row, id) => cellOf(row, id),
};

function cellOf(row: Row<Dimension>, id: number): Omit<GeneratedRun, 'name'> {
  const kind: Kind = kinds[row.kind as keyof typeof kinds];
  const { lines, at } = holdings[row.holding as keyof typeof holdings](kind);
  const exit: Exit = exits[row.exit as keyof typeof exits];
  const held = [...lines, ...waits[row.wait as keyof typeof waits]];
  const { body, declarations = [] } = exit.around(held, `(${kind.read(at)})`, id);
  return {
    declarations: [
      ...holderHelpers,
      ...(kind.declarations ?? []),
      'fn chosen() -> Int: 1',
      ...declarations,
    ],
    body,
    type: 'String',
    mark: 'ista',
    expected: { outcome: JSON.stringify(kind.shows) },
  };
}
