/**
 * A value of each kind, held in each position, by code of each mark, across each event
 * (docs/work/language-coverage/design.md §4): the run-level grid where holds, releases and copies
 * escaped most (research/bug-history.md, P1 and P3). Every cell reads its value back after the
 * event and must find it as made, value semantics (§7.2) saying no event in between changes it.
 *
 * - Kinds, holders and events are ../holding.ts's, so every cell gives a `String`.
 * - A position puts the value where it is held while the event runs, and says how to reach it:
 *   each holder of ../holding.ts, and a parameter or a returned value, holding it in a function of
 *   its own, where the event runs too. A parameter takes each word (§6.1, §7.3): a `mut` one writes
 *   its own copy, a `&` one the caller's variable, an `esc` one is kept past the call, and a
 *   destructured one binds a field of it; a worded one takes only a kind whose type takes its words.
 *   A kind only ista code makes or reads is held in ista code alone (§9.1).
 * - A mark is the head of the function holding it (§9.1): unmarked code can't wait, so the events
 *   awaiting need ista or live code, and only ista code commits.
 * - An event starts a second holder and lets it go (a cancelled call, a disposed keeper), waits,
 *   commits, crashes, persisting its run, or panics, which ends the run with its message instead.
 */

import { capitalized, type GeneratedRun, indented, type RunBody } from '../generated.ts';
import type { Grid, Row } from '../grids.ts';
import {
  canRun,
  type EventMark,
  events,
  type Held,
  type HoldingEvent,
  holderHelpers,
  holders,
  type Kind,
  kinds,
  type Word,
} from '../holding.ts';

/** Where a value is held: its setup and how to reach it, around `around`, the event's lines. */
interface Position {
  readonly holding: (kind: Kind, around: Holding) => RunBody;
  /** What its run gives, where a write it makes shows: the kind's own text otherwise. */
  readonly shows?: (kind: Kind) => string;
  /** The words its parameter takes, which only a kind whose type takes them all fits (§6.1). */
  readonly words?: readonly Word[];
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
  /** What a function of the cell's mark gives `type` as, on its head: an async head writing
   *  `-> Future<…>` writes what its call gives (§6.1), so a returned future is written inside it. */
  readonly gives: (type: string) => string;
}

/** A body holding the value at `place` once `setup` ran: the event, then the read. */
const around = (setup: readonly string[], place: string, kind: Kind, { event }: Holding) => [
  ...setup,
  ...event(place),
  kind.read(place),
];

/** The lines writing the kind's value at `place` in place, where it can be written. */
const written = (kind: Kind, place: string) =>
  kind.write === undefined ? [] : [kind.write.line(place)];

/** What a position writing its own copy gives: that copy's text, then the caller's. */
const copyShows = (kind: Kind) => `${kind.write?.shows ?? kind.shows}|${kind.shows}`;

/** The position of each holder of ../holding.ts. */
const heldPositions = Object.fromEntries(
  Object.entries(holders).map(([name, holder]): [string, Position] => [
    name,
    {
      holding: (kind, at) => {
        const { lines, at: place }: Held = holder(kind.make, 'held');
        return { body: around(lines, place, kind, at) };
      },
    },
  ]),
);

const positions = {
  ...heldPositions,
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
        `${at.head('gives')}() -> ${at.gives(kind.type)}:`,
        ...indented([`const made = ${kind.make}`, ...at.event('made'), 'made']),
      ],
    }),
  },
  // §6.1: a `mut` parameter is the callee's own copy, so its write never reaches the caller's; a
  // caller reading its variable after passes a clone, the copy's cause (§7.2).
  mutParameter: {
    words: ['mut'],
    holding: (kind, at) => ({
      body: [
        `let held: ${kind.type} = ${kind.make}`,
        `const inner = ${at.awaiting}${at.named('changes')}(clone(held))`,
        `inner + "|" + (${kind.read('held')})`,
      ],
      declarations: [
        `${at.head('changes')}(mut given: ${kind.type}) -> String:`,
        ...indented(around(written(kind, 'given'), 'given', kind, at)),
      ],
    }),
    shows: copyShows,
  },
  // §6.1: an `esc` parameter is kept beyond the call, here in a shared struct the callee returns,
  // after the event: a value that may reach a disposable is held to its block's end (§16), so one
  // kept then waited on could be copied by a disposal meanwhile. Its read takes a clone (§7.2): a
  // trait method called on it may write behind the handle.
  escParameter: {
    words: ['esc'],
    holding: (kind, at) => ({
      body: [
        `const kept = ${at.awaiting}${at.named('keeps')}(${kind.make})`,
        'const item = clone(kept->item)',
        kind.read('item'),
      ],
      declarations: [
        `${at.head('keeps')}(esc given: ${kind.type}) -> Keeper<${kind.type}>:`,
        ...indented([...at.event('given'), 'new Keeper{item: given}']),
      ],
    }),
  },
  // §6.1: a `mut esc` parameter is the callee's own copy, kept past the call: its write shows in
  // what it keeps, never in the caller's value.
  mutEscParameter: {
    words: ['mut', 'esc'],
    holding: (kind, at) => ({
      body: [
        `let held: ${kind.type} = ${kind.make}`,
        // A clone, the caller reading its variable after: the callee's copy's cause (§7.2).
        `const kept = ${at.awaiting}${at.named('keeps')}(clone(held))`,
        'const item = clone(kept->item)',
        `(${kind.read('item')}) + "|" + (${kind.read('held')})`,
      ],
      declarations: [
        `${at.head('keeps')}(mut esc given: ${kind.type}) -> Keeper<${kind.type}>:`,
        ...indented([...written(kind, 'given'), ...at.event('given'), 'new Keeper{item: given}']),
      ],
    }),
    shows: copyShows,
  },
  // §6.1: a parameter destructuring its argument holds the value in the name its pattern binds.
  destructuredParameter: {
    holding: (kind, at) => ({
      body: [`${at.awaiting}${at.named('takes')}(Holding{item: ${kind.make}})`],
      declarations: [
        `${at.head('takes')}(Holding<${kind.type}>{item}) -> String:`,
        ...indented(around([], 'item', kind, at)),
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
        ...indented([...written(kind, 'given'), ...at.event('given'), '()']),
      ],
    }),
    shows: (kind) => kind.write?.shows ?? kind.shows,
  },
} satisfies Record<string, Position>;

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
      requires: ['kind', 'mark'],
      holds: ({ kind, mark }) =>
        !(kinds[kind as keyof typeof kinds] as Kind).ista || mark === 'ista',
    },
    {
      requires: ['kind', 'position'],
      holds: ({ kind, position }) => {
        const { words = [] }: Position = positions[position as keyof typeof positions];
        const taken = (kinds[kind as keyof typeof kinds] as Kind).words ?? [];
        return words.every((word) => taken.includes(word));
      },
    },
  ],
  cell: (row, id) => cellOf(row, id),
};

/** The run of `row`: its position's body, in a function of its mark when unmarked. */
function cellOf(row: Row<Dimension>, id: number): Omit<GeneratedRun, 'name'> {
  const kind: Kind = kinds[row.kind as keyof typeof kinds];
  const mark = row.mark as EventMark;
  const event: HoldingEvent = events[row.event as keyof typeof events];
  const named = (name: string) => `${name}${id}`;
  const holding: Holding = {
    event: (place) => event.lines(place, mark, 'pending'),
    named,
    head: (name) => `${heads[mark]} ${named(name)}`,
    awaiting: mark === 'simple' ? '' : 'await ',
    gives: (type) => (mark === 'simple' ? type : `Future<${type}, ${capitalized(mark)}>`),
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
    persisted: event.persisted ?? false,
    expected: row.event === 'panic' ? { panic: 'boom' } : { outcome: JSON.stringify(shows) },
  };
}
