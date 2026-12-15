/**
 * A value of each kind, held in each position, by code of each mark, across each event
 * (docs/work/language-coverage/design.md §4): the run-level grid where holds, releases and copies
 * escaped most (research/bug-history.md, P1 and P3). Every cell reads its value back after the
 * event and must find it as made, value semantics (§7.2) saying no event in between changes it.
 *
 * - A kind (../kinds.ts) makes its value and reads it as text, so every cell gives a `String`.
 * - A position puts the value where it is held while the event runs, and says how to reach it;
 *   a parameter or a returned value holds it in a function of its own, where the event runs too.
 * - A mark is the head of the function holding it (§9.1): unmarked code can't wait, so the events
 *   awaiting need ista or live code, and only ista code commits.
 * - An event starts a second holder and lets it go (a cancelled call, a disposed keeper), waits,
 *   commits, or panics, which ends the run with its message instead.
 */

import type { GeneratedRun } from '../generated.ts';
import type { Grid, Row } from '../grids.ts';
import { holderHelpers, type Kind, kinds } from '../kinds.ts';

/** Where a value is held: its setup and how to reach it, around `around`, the event's lines. */
interface Position {
  readonly holding: (
    kind: Kind,
    around: Holding,
  ) => { readonly body: readonly string[]; readonly declarations?: readonly string[] };
}

/** What a position holds its value around: the event's lines at a place, and the code's head. */
interface Holding {
  readonly event: (place: string) => readonly string[];
  /** `name` made the cell's own, unique among the grid's cells. */
  readonly named: (name: string) => string;
  /** The head of a function of the cell's mark, named `name`, made the cell's own. */
  readonly head: (name: string) => string;
  /** How code of the cell's mark calls an async function of it: `await `, or nothing. */
  readonly awaiting: string;
}

/** A body holding the value at `place` once `setup` ran: the event, then the read. */
const around = (setup: readonly string[], place: string, kind: Kind, { event }: Holding) => [
  ...setup,
  ...event(place),
  kind.read(place),
];

const positions = {
  local: {
    holding: (kind, at) => ({ body: around([`const held = ${kind.make}`], 'held', kind, at) }),
  },
  reassigned: {
    holding: (kind, at) => ({
      body: around([`let held = ${kind.make}`, `held = ${kind.make}`], 'held', kind, at),
    }),
  },
  field: {
    holding: (kind, at) => ({
      body: around([`const holder = Holding{item: ${kind.make}}`], 'holder.item', kind, at),
    }),
  },
  element: {
    holding: (kind, at) => ({
      body: around([`const items = [${kind.make}]`], 'items[0]', kind, at),
    }),
  },
  mapValue: {
    holding: (kind, at) => ({
      body: around([`const byKey = ["k": ${kind.make}]`], 'byKey["k"]', kind, at),
    }),
  },
  captured: {
    holding: (kind, at) => ({
      body: around(
        [`const held = ${kind.make}`, 'const reader = fn(): held'],
        'reader()',
        kind,
        at,
      ),
    }),
  },
  parameter: {
    holding: (kind, at) => ({
      body: [`${at.awaiting}${at.named('takes')}(${kind.make})`],
      declarations: [
        `${at.head('takes')}(given: ${kind.type}) -> String:`,
        ...indented(around([], 'given', kind, at)),
      ],
    }),
  },
  returned: {
    holding: (kind, at) => ({
      body: [`const held = ${at.awaiting}${at.named('gives')}()`, kind.read('held')],
      declarations: [
        `${at.head('gives')}() -> ${kind.type}:`,
        ...indented([`const made = ${kind.make}`, ...at.event('made'), 'made']),
      ],
    }),
  },
} satisfies Record<string, Position>;

const heads = { simple: 'fn', ista: 'ista async fn', live: 'live async fn' } as const;

type MarkName = keyof typeof heads;

/** The lines of each event at `place`, in code of `mark`. */
const events = {
  none: () => [],
  await: (_, mark) => [`await pause${capitalized(mark)}()`],
  commit: () => ['await runtime.commit()'],
  cancel: (place, mark) => [`const pending = kept${capitalized(mark)}(${place})`, 'drop pending'],
  dispose: (place) => [`released(${place})`],
  panic: () => ['panic("boom")'],
} satisfies Record<string, (place: string, mark: MarkName) => readonly string[]>;

type Dimension = 'kind' | 'position' | 'mark' | 'event';

export const grid: Grid<Dimension> = {
  name: 'holders',
  dimensions: {
    kind: Object.keys(kinds),
    position: Object.keys(positions),
    mark: Object.keys(heads),
    event: Object.keys(events),
  },
  constraints: [
    // Unmarked code can't wait (§9.1), and only ista code commits (§14).
    {
      requires: ['mark', 'event'],
      holds: ({ mark, event }) =>
        mark === 'simple'
          ? !['await', 'commit', 'cancel'].includes(event)
          : event !== 'commit' || mark === 'ista',
    },
  ],
  cell: (row, id) => cellOf(row, id),
};

/** The run of `row`: its position's body, in a function of its mark when unmarked. */
function cellOf(row: Row<Dimension>, id: number): Omit<GeneratedRun, 'name'> {
  const kind: Kind = kinds[row.kind as keyof typeof kinds];
  const mark = row.mark as MarkName;
  const event = events[row.event as keyof typeof events];
  const named = (name: string) => `${name}${id}`;
  const holding: Holding = {
    event: (place) => event(place, mark),
    named,
    head: (name) => `${heads[mark]} ${named(name)}`,
    awaiting: mark === 'simple' ? '' : 'await ',
  };
  const position: Position = positions[row.position as keyof typeof positions];
  const { body, declarations = [] } = position.holding(kind, holding);
  // An ista or live body is the run's own; an unmarked one runs in an unmarked function it calls.
  const simple = mark === 'simple' ? [`fn ${named('simply')}() -> String:`, ...indented(body)] : [];
  return {
    declarations: [...holderHelpers, ...(kind.declarations ?? []), ...declarations, ...simple],
    body: mark === 'simple' ? [`${named('simply')}()`] : body,
    type: 'String',
    mark: mark === 'live' ? 'live' : 'ista',
    expected: row.event === 'panic' ? { panic: 'boom' } : { outcome: JSON.stringify(kind.shows) },
  };
}

function indented(lines: readonly string[]): readonly string[] {
  return lines.map((line) => `  ${line}`);
}

function capitalized(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}
