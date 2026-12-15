/**
 * A value of each kind, held in each position, by code of each mark, across each event
 * (docs/work/language-coverage/design.md §4): the run-level grid where holds, releases and copies
 * escaped most (research/bug-history.md, P1 and P3). Every cell reads its value back after the
 * event and must find it as made, value semantics (§7.2) saying no event in between changes it.
 *
 * - Kinds, holders and events are ../holding.ts's, so every cell gives a `String`.
 * - A position puts the value where it is held while the event runs, and says how to reach it;
 *   a parameter or a returned value holds it in a function of its own, where the event runs too.
 *   A parameter takes each word (§6.1, §7.3): a `mut` one writes its own copy, a `&` one the
 *   caller's variable, and an `esc` one is kept past the call.
 * - A mark is the head of the function holding it (§9.1): unmarked code can't wait, so the events
 *   awaiting need ista or live code, and only ista code commits.
 * - An event starts a second holder and lets it go (a cancelled call, a disposed keeper), waits,
 *   commits, or panics, which ends the run with its message instead.
 */

import { type GeneratedRun, indented, type RunBody } from '../generated.ts';
import type { Grid, Row } from '../grids.ts';
import {
  canRun,
  type EventMark,
  events,
  holderHelpers,
  holders,
  type Kind,
  kinds,
} from '../holding.ts';

/** Where a value is held: its setup and how to reach it, around `around`, the event's lines. */
interface Position {
  readonly holding: (kind: Kind, around: Holding) => RunBody;
  /** What its run gives, where a write it makes shows: the kind's own text otherwise. */
  readonly shows?: (kind: Kind) => string;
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

/** A body holding a kind's value in `holder`, named `name`, around the event. */
const heldBy =
  (holder: (typeof holders)[keyof typeof holders], name: string) => (kind: Kind, at: Holding) => {
    const { make, at: place } = holder(kind.make, name);
    return { body: around([`const ${name} = ${make}`], place, kind, at) };
  };

const positions = {
  local: {
    holding: (kind, at) => ({ body: around([`const held = ${kind.make}`], 'held', kind, at) }),
  },
  reassigned: {
    holding: (kind, at) => ({
      body: around([`let held = ${kind.make}`, `held = ${kind.make}`], 'held', kind, at),
    }),
  },
  field: { holding: heldBy(holders.field, 'holder') },
  element: { holding: heldBy(holders.element, 'items') },
  mapValue: { holding: heldBy(holders.mapValue, 'byKey') },
  captured: {
    holding: (kind, at) => {
      const { make, at: place } = holders.capture('held', 'reader');
      return {
        body: around([`const held = ${kind.make}`, `const reader = ${make}`], place, kind, at),
      };
    },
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
  // §6.1: a `mut` parameter is the callee's own copy, so its write never reaches the caller's.
  mutParameter: {
    holding: (kind, at) => ({
      body: [
        `let held: ${kind.type} = ${kind.make}`,
        `const inner = ${at.awaiting}${at.named('changes')}(held)`,
        `inner + "|" + (${kind.read('held')})`,
      ],
      declarations: [
        `${at.head('changes')}(mut given: ${kind.type}) -> String:`,
        ...indented(
          around(kind.write === undefined ? [] : [kind.write.line('given')], 'given', kind, at),
        ),
      ],
    }),
    shows: (kind) => `${kind.write?.shows ?? kind.shows}|${kind.shows}`,
  },
  // §6.1: an `esc` parameter is kept beyond the call, here in a shared struct the callee returns.
  escParameter: {
    holding: (kind, at) => ({
      body: [
        `const kept = ${at.awaiting}${at.named('keeps')}(${kind.make})`,
        kind.read('kept->item'),
      ],
      declarations: [
        `${at.head('keeps')}(esc given: ${kind.type}) -> Kept<${kind.type}>:`,
        ...indented(['const kept = new Kept{item: given}', ...at.event('kept->item'), 'kept']),
      ],
    }),
  },
  // §7.3: a `&` parameter is the caller's variable, so the callee's write is the caller's.
  referenceParameter: {
    holding: (kind, at) => ({
      body: [
        `let held: ${kind.type} = ${kind.make}`,
        `${at.awaiting}${at.named('changes')}(&held)`,
        kind.read('held'),
      ],
      declarations: [
        `${at.head('changes')}(given: &${kind.type}):`,
        ...indented([
          ...(kind.write === undefined ? [] : [kind.write.line('given')]),
          ...at.event('given'),
          '()',
        ]),
      ],
    }),
    shows: (kind) => kind.write?.shows ?? kind.shows,
  },
} satisfies Record<string, Position>;

/** The positions whose parameter takes a word, `mut` or `esc` (§6.1). */
const wordedPositions = new Set(['mutParameter', 'escParameter']);

const heads = { simple: 'fn', ista: 'ista async fn', live: 'live async fn' } satisfies Record<
  EventMark,
  string
>;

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
    {
      requires: ['mark', 'event'],
      holds: ({ mark, event }) => canRun(mark as EventMark, event as keyof typeof events),
    },
    {
      // §6.1: a word applies only to a value a keep or a write can copy, one a kind writes in place.
      requires: ['kind', 'position'],
      holds: ({ kind, position }) =>
        !wordedPositions.has(position) ||
        (kinds[kind as keyof typeof kinds] as Kind).write !== undefined,
    },
  ],
  cell: (row, id) => cellOf(row, id),
};

/** The run of `row`: its position's body, in a function of its mark when unmarked. */
function cellOf(row: Row<Dimension>, id: number): Omit<GeneratedRun, 'name'> {
  const kind: Kind = kinds[row.kind as keyof typeof kinds];
  const mark = row.mark as EventMark;
  const event = events[row.event as keyof typeof events];
  const named = (name: string) => `${name}${id}`;
  const holding: Holding = {
    event: (place) => event(place, mark, 'pending'),
    named,
    head: (name) => `${heads[mark]} ${named(name)}`,
    awaiting: mark === 'simple' ? '' : 'await ',
  };
  const position: Position = positions[row.position as keyof typeof positions];
  const { body, declarations = [] } = position.holding(kind, holding);
  const shows = position.shows?.(kind) ?? kind.shows;
  // An ista or live body is the run's own; an unmarked one runs in an unmarked function it calls.
  const simple = mark === 'simple' ? [`fn ${named('simply')}() -> String:`, ...indented(body)] : [];
  return {
    declarations: [...holderHelpers, ...(kind.declarations ?? []), ...declarations, ...simple],
    body: mark === 'simple' ? [`${named('simply')}()`] : body,
    type: 'String',
    mark: mark === 'live' ? 'live' : 'ista',
    persisted: row.event === 'crash',
    expected: row.event === 'panic' ? { panic: 'boom' } : { outcome: JSON.stringify(shows) },
  };
}
