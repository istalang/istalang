/**
 * What code holding values is made of (docs/work/language-coverage/design.md §4), shared by every
 * generator holding values (the holders grid, dense programs), so each spells a kind, a holder and
 * an event alike:
 *
 * - A kind makes its value in one expression and reads it back as text, so code holding values of
 *   several kinds gives one `String`; a kind that can be written in place says how, and what it
 *   reads as then.
 * - A holder is a second place a value is held, made of it and read through.
 * - An event runs between making a value and reading it: a wait, a commit, a call keeping the value
 *   cancelled, a keeper of a clone disposed, a panic, or a crash: a wait in a run persisted, its
 *   contexts crashing at every await, which the generator running it marks persisted.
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
  /** The word a parameter giving it back needs: `esc` for a function value (§6.1). */
  readonly returnedAs?: 'esc';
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
  },
  map: {
    type: 'Map<String, Int>',
    make: '["k": 5]',
    read: (p) => `\`\${${p}["k"]}\``,
    shows: '5',
    write: { line: (p) => `${p}["k"] = 6`, shows: '6' },
  },
  struct: {
    type: 'Spot',
    make: 'Spot{x: 1, y: 2}',
    read: (p) => `\`\${${p}.x},\${${p}.y}\``,
    shows: '1,2',
    write: { line: (p) => `${p}.x = 7`, shows: '7,2' },
    declarations: ['struct Spot { x: Int, y: Int }'],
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
  },
  optional: {
    type: 'Int?',
    make: 'someSeven()',
    read: (p) => `\`\${${p} ?? 0}\``,
    shows: '7',
    declarations: ['fn someSeven() -> Int?: 7'],
  },
  generic: {
    type: 'Crate<String>',
    make: 'Crate{content: "z"}',
    read: (p) => `${p}.content`,
    shows: 'z',
    write: { line: (p) => `${p}.content = "w"`, shows: 'w' },
    declarations: ['struct Crate<T> { content: T }'],
  },
  closure: {
    type: 'fn(Int) -> Int',
    make: 'tripler()',
    read: (p) => `\`\${(${p})(2)}\``,
    shows: '6',
    declarations: ['fn tripler() -> fn(Int) -> Int: { const k = 3; fn(n: Int): n * k }'],
    returnedAs: 'esc',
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
  },
  anonymous: {
    type: '{ a: Int }',
    make: 'struct{a: 3}',
    read: (p) => `\`\${${p}.a}\``,
    shows: '3',
    write: { line: (p) => `${p}.a = 4`, shows: '4' },
  },
  // §7.2: a write into an element's field copies the element, never another holder's array.
  nested: {
    type: 'Array<Pin>',
    make: '[Pin{at: 1}, Pin{at: 2}]',
    read: (p) => `\`\${${p}[0].at}\${${p}[1].at}\``,
    shows: '12',
    write: { line: (p) => `${p}[0].at = 8`, shows: '82' },
    declarations: ['struct Pin { at: Int }'],
  },
  result: {
    type: 'Result<Int, String>',
    make: 'okFive()',
    read: (p) => `if ${p} is Ok(v): \`\${v}\` else: "err"`,
    shows: '5',
    declarations: ['fn okFive() -> Result<Int, String>: Ok(5)'],
  },
  duration: {
    type: 'Duration',
    make: '1500ms',
    read: (p) => `\`\${${p}.value}\``,
    shows: '1500',
    declarations: ["import Duration from '/std/time'"],
  },
  sharedCell: {
    type: 'Shared<Int>',
    make: 'new Shared<Int>{value: 6}',
    read: (p) => `\`\${${p}->value}\``,
    shows: '6',
  },
  // §16: a weak reference holds nothing, so its target may be gone whenever it is read; held
  // across events and commits it must read back alike either way (research P10, weak refs).
  weakReference: {
    type: 'WeakRef<Beacon>',
    make: 'WeakRef(new Beacon{id: 2})',
    read: (p) => `if ${p}.deref() is None: "weak" else: "weak"`,
    shows: 'weak',
    declarations: ['shared struct Beacon { id: Int }', 'fn dispose(self: Beacon): ()'],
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
  },
} satisfies Record<string, Kind>;

/**
 * What holding code calls: a struct and a shared struct to hold a value in, a call letting a keeper
 * of a clone go, and an ista and a live async function to wait on and to keep a value while running.
 */
export const holderHelpers = [
  'struct Holding<T> { item: T }',
  'shared struct Keeper<T> { item: T }',
  'shared struct Kept<T> { item: T }',
  'fn dispose<T>(self: Keeper<T>): ()',
  'fn released<T>(item: T): { const keeper = new Keeper{item: clone(item)}; () }',
  'ista async fn pauseIsta(): ()',
  'live async fn pauseLive(): ()',
  'ista async fn keptIsta<T>(item: T): await pauseIsta()',
  'live async fn keptLive<T>(item: T): await pauseLive()',
];

/** A second holder of the value at `place`, named `name`: what makes it, and where it reads. */
export const holders = {
  field: (place: string, name: string) => ({ make: `Holding{item: ${place}}`, at: `${name}.item` }),
  element: (place: string, name: string) => ({ make: `[${place}]`, at: `${name}[0]` }),
  mapValue: (place: string, name: string) => ({ make: `["k": ${place}]`, at: `${name}["k"]` }),
  capture: (place: string, name: string) => ({ make: `fn(): ${place}`, at: `${name}()` }),
} satisfies Record<string, (place: string, name: string) => { make: string; at: string }>;

/** The code an event runs in (§9.1): unmarked code can't wait, and only ista code commits. */
export type EventMark = 'simple' | 'ista' | 'live';

/** The lines of each event at `place`, in code of `mark`, a local it binds named `name`. */
export const events = {
  none: () => [],
  await: (_place: string, mark: EventMark) => [`await pause${capitalized(mark)}()`],
  commit: () => ['await runtime.commit()'],
  cancel: (place: string, mark: EventMark, name: string) => [
    `const ${name} = kept${capitalized(mark)}(${place})`,
    `drop ${name}`,
  ],
  dispose: (place: string) => [`released(${place})`],
  panic: () => ['panic("boom")'],
  // §18: a wait in a run whose contexts crash at every await, so what follows reruns from the commit.
  crash: (_place: string, mark: EventMark) => [`await pause${capitalized(mark)}()`],
} satisfies Record<string, (place: string, mark: EventMark, name: string) => readonly string[]>;

/** Whether code of `mark` can run `event` (§9.1). */
export function canRun(mark: EventMark, event: keyof typeof events): boolean {
  if (mark === 'simple') {
    return !['await', 'commit', 'cancel', 'crash'].includes(event);
  }
  return event !== 'commit' || mark === 'ista';
}
