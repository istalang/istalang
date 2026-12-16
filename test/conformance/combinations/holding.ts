/**
 * What code holding values is made of (docs/work/language-coverage/design.md §4), shared by every
 * generator holding values (the holders grid, dense programs), so each spells a kind, a holder and
 * an event alike:
 *
 * - A kind makes its value in one expression and reads it back as text, so code holding values of
 *   several kinds gives one `String`; a kind that can be written in place says how, and what it
 *   reads as then.
 * - A kind says which parameter words its type takes (§6.1), so a generator writing a word asks it.
 * - A holder is a place a value is held in by the lines making it, and read through: one table of
 *   them, so every generator holds a value at the same places, spelled alike.
 * - An event runs between making a value and reading it: a wait, a commit, a call keeping the value
 *   cancelled, a keeper of a clone disposed, a panic, or a crash: a wait in a persisted run, its
 *   contexts crashing at every await. An event says whether its run is persisted, so no generator
 *   running it has to know.
 *
 * What a program must give is each place's text, value semantics (§7.2) saying only a write to a
 * place changes what that place reads, never what another holder reads.
 */

import { capitalized } from './generated.ts';

/** A kind of value: its type, how it is made, how it reads as text, and that text. */
export interface Kind {
  readonly type: string;
  readonly make: string;
  /** Its value at `place` as text, a `String` expression. */
  readonly read: (place: string) => string;
  readonly shows: string;
  readonly declarations?: readonly string[];
  /** A write in place to its value at `place`, a `let` variable, and what it reads as after. */
  readonly write?: { readonly line: (place: string) => string; readonly shows: string };
  /** The words a parameter of its type takes (§6.1): none for a primitive, a handle, an optional
   *  or a union of them, `esc` alone for a function value, both for every other value type. */
  readonly words?: readonly Word[];
  /** Whether its type holds `none`. */
  readonly optional?: true;
  /** Whether only ista code makes or reads it (§9.1): an ista function makes it, or a wait reads it. */
  readonly ista?: true;
}

/** A by-value parameter's word (§6.1). */
export type Word = 'mut' | 'esc';

/** What a value type other than a primitive, a handle or a function takes (§6.1). */
const valueWords: readonly Word[] = ['mut', 'esc'];

/** The word a parameter needs to be returned: `esc` for a function value, which takes it alone (§6.1). */
export function returnedWord({ words = [] }: Kind): string {
  return words.length === 1 && words[0] === 'esc' ? 'esc ' : '';
}

export const kinds = {
  int: { type: 'Int', make: '41', read: (p) => `\`\${${p}}\``, shows: '41' },
  text: { type: 'String', make: '"ab"', read: (p) => p, shows: 'ab' },
  array: {
    type: 'Array<Int>',
    make: '[1, 2, 3]',
    read: (p) => `\`\${${p}.length()}:\${${p}[0]}\``,
    shows: '3:1',
    write: { line: (p) => `${p}[0] = 9`, shows: '3:9' },
    words: valueWords,
  },
  map: {
    type: 'Map<String, Int>',
    make: '["k": 5]',
    read: (p) => `\`\${${p}["k"]}\``,
    shows: '5',
    write: { line: (p) => `${p}["k"] = 6`, shows: '6' },
    words: valueWords,
  },
  struct: {
    type: 'Spot',
    make: 'Spot{x: 1, y: 2}',
    read: (p) => `\`\${${p}.x},\${${p}.y}\``,
    shows: '1,2',
    write: { line: (p) => `${p}.x = 7`, shows: '7,2' },
    declarations: ['struct Spot { x: Int, y: Int }'],
    words: valueWords,
  },
  variant: {
    type: 'Signal',
    make: 'goingAt(3)',
    read: (p) => `if ${p} is Go(speed): \`\${speed}\` else: "stopped"`,
    shows: '3',
    declarations: [
      'enum Signal { Go(speed: Int), Stop }',
      'fn goingAt(speed: Int) -> Signal: if speed > 0: Signal.Go(speed) else: Signal.Stop',
    ],
    words: valueWords,
  },
  optional: {
    type: 'Int?',
    make: 'someSeven()',
    read: (p) => `\`\${${p} ?? 0}\``,
    shows: '7',
    declarations: ['fn someSeven() -> Int?: 7'],
    optional: true,
  },
  generic: {
    type: 'Crate<String>',
    make: 'Crate{content: "z"}',
    read: (p) => `${p}.content`,
    shows: 'z',
    write: { line: (p) => `${p}.content = "w"`, shows: 'w' },
    declarations: ['struct Crate<T> { content: T }'],
    words: valueWords,
  },
  closure: {
    type: 'fn(Int) -> Int',
    make: 'tripler()',
    read: (p) => `\`\${(${p})(2)}\``,
    shows: '6',
    declarations: ['fn tripler() -> fn(Int) -> Int: { const k = 3; fn(n: Int): n * k }'],
    words: ['esc'],
  },
  disposable: {
    type: 'Lease',
    make: 'new Lease{id: 4}',
    read: (p) => `\`\${${p}->id}\``,
    shows: '4',
    declarations: ['shared struct Lease { id: Int }', 'fn dispose(self: Lease): ()'],
  },
  handle: {
    type: 'Meter',
    make: 'new Meter{n: 8}',
    read: (p) => `\`\${${p}->n}\``,
    shows: '8',
    declarations: ['shared struct Meter { n: Int }'],
  },
  union: {
    type: 'Int | String',
    make: 'eitherOf("u")',
    read: (p) => `\`\${${p}}\``,
    shows: 'u',
    declarations: ['fn eitherOf(x: Int | String) -> Int | String: x'],
  },
  float: { type: 'Float', make: '2.5', read: (p) => `\`\${${p}}\``, shows: '2.5' },
  bool: { type: 'Bool', make: 'true', read: (p) => `if ${p}: "yes" else: "no"`, shows: 'yes' },
  // §14: an Int past a double's integers keeps every digit across a commit (research P10).
  bigInt: {
    type: 'Int',
    make: '9007199254740993',
    read: (p) => `\`\${${p}}\``,
    shows: '9007199254740993',
  },
  literal: {
    type: 'Tone',
    make: 'loudest()',
    read: (p) => p,
    shows: 'loud',
    declarations: ['type Tone = "soft" | "loud"', 'fn loudest() -> Tone: "loud"'],
  },
  tuple: {
    type: '(Int, String)',
    make: '(1, "t")',
    read: (p) => `\`\${${p}.0}\${${p}.1}\``,
    shows: '1t',
    write: { line: (p) => `${p}.0 = 5`, shows: '5t' },
    words: valueWords,
  },
  anonymous: {
    type: '{ a: Int }',
    make: 'struct{a: 3}',
    read: (p) => `\`\${${p}.a}\``,
    shows: '3',
    write: { line: (p) => `${p}.a = 4`, shows: '4' },
    words: valueWords,
  },
  // §7.2: a write into an element's field copies the element, never another holder's array.
  nested: {
    type: 'Array<Pin>',
    make: '[Pin{at: 1}, Pin{at: 2}]',
    read: (p) => `\`\${${p}[0].at}\${${p}[1].at}\``,
    shows: '12',
    write: { line: (p) => `${p}[0].at = 8`, shows: '82' },
    declarations: ['struct Pin { at: Int }'],
    words: valueWords,
  },
  result: {
    type: 'Result<Int, String>',
    make: 'okFive()',
    read: (p) => `if ${p} is Ok(v): \`\${v}\` else: "err"`,
    shows: '5',
    declarations: ['fn okFive() -> Result<Int, String>: Ok(5)'],
    words: valueWords,
  },
  duration: {
    type: 'Duration',
    make: '1500ms',
    read: (p) => `\`\${${p}.value}\``,
    shows: '1500',
    declarations: ["import Duration from '/std/time'"],
    words: valueWords,
  },
  sharedCell: {
    type: 'Shared<Int>',
    make: 'new Shared<Int>{value: 6}',
    read: (p) => `\`\${${p}->value}\``,
    shows: '6',
  },
  // §16: a weak reference holds nothing, so its target, a temporary of the statement returning it,
  // is disposed before the caller has it, and reads gone across every event and commit (research
  // P10, weak refs). Made in place, an argument's temporary would live through the call.
  weakReference: {
    type: 'WeakRef<Beacon>',
    make: 'weakBeacon()',
    read: (p) => `if ${p}.deref() is None: "gone" else: "alive"`,
    shows: 'gone',
    declarations: [
      'shared struct Beacon { id: Int }',
      'fn dispose(self: Beacon): ()',
      'fn weakBeacon() -> WeakRef<Beacon>: WeakRef(new Beacon{id: 2})',
    ],
  },
  traitObject: {
    type: 'any(Named)',
    make: 'Tag',
    read: (p) => `${p}.name()`,
    shows: 'tag',
    declarations: [
      'trait Named { fn name(self: Self) -> String }',
      'struct Tag',
      'fn name(self: Tag) -> String: "tag"',
    ],
    words: valueWords,
  },
  none: { type: 'None', make: 'none', read: (p) => `\`\${${p}}\``, shows: 'none' },
  time: {
    type: 'Time',
    make: 'Time{value: 5}',
    read: (p) => `\`\${${p}.value}\``,
    shows: '5',
    write: { line: (p) => `${p}.value = 6`, shows: '6' },
    words: valueWords,
    declarations: ["import Time from '/std/time'"],
  },
  range: {
    type: 'Range',
    make: '2..5',
    read: (p) => `\`\${[for each in ${p}: each].length()}\``,
    shows: '3',
    write: { line: (p) => `${p}.step = 2`, shows: '2' },
    words: valueWords,
  },
  // §15.1: a slot's read leaves it full, so every holder reads its value.
  slot: {
    type: 'Slot<Int>',
    make: 'await fullSlot()',
    read: (p) => `\`\${await ${p}.read()}\``,
    shows: '4',
    declarations: [
      'ista async fn fullSlot() -> Slot<Int>: { const s = Slot.create<Int>(); await s.put(4); s }',
    ],
    ista: true,
  },
  // §15.2: a future resolves once and stays resolved, so it is awaited again by every holder.
  future: {
    type: 'Future<Int, Ista>',
    make: 'laterFive()',
    read: (p) => `\`\${await ${p}}\``,
    shows: '5',
    declarations: ['ista async fn laterFive() -> Int: 5'],
    ista: true,
  },
  // §15.3: `pending` lists the messages without receiving them.
  inbox: {
    type: 'Inbox<Int>',
    make: 'filledInbox()',
    read: (p) => `\`\${${p}.pending()[0]}\``,
    shows: '3',
    declarations: [
      "import Inbox from '/std/inbox'",
      'ista fn filledInbox() -> Inbox<Int>: { const box = Inbox.create<Int>(); box.send(3); box }',
    ],
    ista: true,
  },
  // §17.1: an instance `spawn` started ends with its function's value, its outcome.
  instance: {
    type: 'Instance<Int>',
    make: 'spawn sevenLater()',
    read: (p) => `if await ${p}.result() is Ok(v): \`\${v}\` else: "err"`,
    shows: '7',
    declarations: ['ista async fn sevenLater() -> Int: 7'],
    ista: true,
  },
} satisfies Record<string, Kind>;

/**
 * What holding code calls: a struct and a shared struct to hold a value in, a call letting a keeper
 * of a clone go, ista and live async functions to wait on and to keep a value while running, a
 * call losing every race, and a choice a `match` takes. Declarations merge by identical text, so a
 * generator needing one of them declares these, never its own copy.
 */
export const holderHelpers = [
  'struct Holding<T> { item: T }',
  'shared struct Keeper<T> { item: T }',
  'fn dispose<T>(self: Keeper<T>): ()',
  'fn released<T>(item: T): { const keeper = new Keeper{item: clone(item)}; () }',
  'ista async fn pauseIsta(): ()',
  'live async fn pauseLive(): ()',
  'ista async fn keptIsta<T>(item: T): await pauseIsta()',
  'live async fn keptLive<T>(item: T): await pauseLive()',
  'ista async fn neverFirst(): { await pauseIsta(); await pauseIsta() }',
  'fn chosen() -> Int: 1',
];

/** A place holding a value: the lines holding it, and where it reads. */
export interface Held {
  readonly lines: readonly string[];
  readonly at: string;
}

/** Each way to hold `value`, by the lines binding `name`. */
export const holders = {
  local: (value: string, name: string) => ({ lines: [`const ${name} = ${value}`], at: name }),
  reassigned: (value: string, name: string) => ({
    lines: [`let ${name} = ${value}`, `${name} = ${value}`],
    at: name,
  }),
  field: (value: string, name: string) => ({
    lines: [`const ${name} = Holding{item: ${value}}`],
    at: `${name}.item`,
  }),
  element: (value: string, name: string) => ({
    lines: [`const ${name} = [${value}]`],
    at: `${name}[0]`,
  }),
  mapValue: (value: string, name: string) => ({
    lines: [`const ${name} = ["k": ${value}]`],
    at: `${name}["k"]`,
  }),
  captured: (value: string, name: string) => ({
    lines: [`const ${name}Kept = ${value}`, `const ${name} = fn(): ${name}Kept`],
    at: `${name}()`,
  }),
  destructured: (value: string, name: string) => ({
    lines: [`const ${name}, _ = (${value}, 0)`],
    at: name,
  }),
} satisfies Record<string, (value: string, name: string) => Held>;

/** The code an event runs in (§9.1): unmarked code can't wait, and only ista code commits. */
export type EventMark = 'simple' | 'ista' | 'live';

/** An event: its lines at `place`, in code of `mark`, a local it binds named `name`. */
export interface HoldingEvent {
  readonly lines: (place: string, mark: EventMark, name: string) => readonly string[];
  /** Whether its run is persisted, each segment run again from its last commit (§14, §18). */
  readonly persisted?: true;
}

export const events = {
  none: { lines: () => [] },
  await: { lines: (_place, mark) => [`await pause${capitalized(mark)}()`] },
  commit: { lines: () => ['await runtime.commit()'] },
  cancel: {
    lines: (place, mark, name) => [
      `const ${name} = kept${capitalized(mark)}(${place})`,
      `drop ${name}`,
    ],
  },
  dispose: { lines: (place) => [`released(${place})`] },
  panic: { lines: () => ['panic("boom")'] },
  // §18: a wait in a run whose contexts crash at every await, so what follows reruns from the commit.
  crash: { lines: (_place, mark) => [`await pause${capitalized(mark)}()`], persisted: true },
} satisfies Record<string, HoldingEvent>;

/**
 * The events code of each mark can't run (§9.1): unmarked code waits on nothing, only ista code
 * commits, and live code never commits, so a crash replaying it from its commits is an await.
 */
const unrunnable = {
  simple: ['await', 'commit', 'cancel', 'crash'],
  ista: [],
  live: ['commit', 'crash'],
} satisfies Record<EventMark, readonly (keyof typeof events)[]>;

/** Whether code of `mark` can run `event`. */
export function canRun(mark: EventMark, event: keyof typeof events): boolean {
  return !(unrunnable[mark] as readonly string[]).includes(event);
}
