/**
 * Values of each kind a program makes (docs/work/language-coverage/design.md §4, the grid's value
 * kind), shared by every generator holding values: each makes its value in one expression and reads
 * it back as text, so code holding values of several kinds gives one `String`, and what it must give
 * is each kind's `shows`, value semantics (§7.2) saying nothing between making and reading changes
 * a value.
 */

/** A kind of value: its type, how it is made, how it reads as text, and that text. */
export interface Kind {
  readonly type: string;
  readonly make: string;
  /** Its value at `place` as text, a `String` expression. */
  readonly read: (place: string) => string;
  readonly shows: string;
  readonly declarations?: readonly string[];
}

export const kinds = {
  int: { type: 'Int', make: '41', read: (p) => `\`\${${p}}\``, shows: '41' },
  text: { type: 'String', make: '"ab"', read: (p) => p, shows: 'ab' },
  array: {
    type: 'Array<Int>',
    make: '[1, 2, 3]',
    read: (p) => `\`\${${p}.length()}:\${${p}[0]}\``,
    shows: '3:1',
  },
  map: { type: 'Map<String, Int>', make: '["k": 5]', read: (p) => `\`\${${p}["k"]}\``, shows: '5' },
  struct: {
    type: 'Spot',
    make: 'Spot{x: 1, y: 2}',
    read: (p) => `\`\${${p}.x},\${${p}.y}\``,
    shows: '1,2',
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
    declarations: ['struct Crate<T> { content: T }'],
  },
  closure: {
    type: 'fn(Int) -> Int',
    make: 'tripler()',
    read: (p) => `\`\${(${p})(2)}\``,
    shows: '6',
    declarations: ['fn tripler() -> fn(Int) -> Int: { const k = 3; fn(n: Int): n * k }'],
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
} satisfies Record<string, Kind>;

/**
 * What holding code calls: a struct and a shared struct to hold a value in, a call letting a keeper
 * of a clone go, and an ista and a live async function to wait on and to keep a value while running.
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
];
