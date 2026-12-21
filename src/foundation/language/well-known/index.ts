/**
 * What the toolchain knows by name (§2.2, §19.2, §13.1, §17.1): the std modules the language itself
 * refers to by role, the declarations in them it treats specially, and the names a program and its
 * methods are expected to spell. Each name is spelled once in this folder, for the compiler, the
 * Definition, the runtime and the std modules alike: beside this module, the functions constructs
 * call (implicit-calls.ts) and the waiting ones (waits.ts), the marks functions and values carry
 * (marks.ts), the variants the toolchain builds and takes apart (variants.ts), the json module's
 * codecs (codecs.ts), the testing module's names (testing.ts) and the std modules' paths
 * (std-paths.ts).
 */

import { stdModulePath } from './std-paths.ts';

/**
 * The std modules a program is handed by role: the prelude every module sees without importing it,
 * `strings` and `math` declaring primitive types (§13.1), `time`, `regex` and `decimal` for
 * contextual and built-in literals (§3.1, §3.4), `json`, whose codecs every value crossing to a
 * host goes through (§17.4), `lifetimes`, whose annotations say what the std's externs hold and
 * keep (§5.5), and `testing`, which only test modules may import and whose suites `ista test` runs
 * (§18).
 */
export const languageModules = {
  prelude: 'prelude',
  time: 'time',
  regex: 'regex',
  json: 'json',
  lifetimes: 'lifetimes',
  testing: 'testing',
  math: 'math',
  strings: 'strings',
  decimal: 'decimal',
} as const;

/** A role, which is also the name of the std module that plays it. */
export type LanguageModule = keyof typeof languageModules;

/** A declaration of a language module the toolchain treats specially, by the role of its module. */
export interface WellKnownDeclaration {
  readonly role: LanguageModule;
  readonly name: string;
}

export const wellKnown = {
  decimal: { role: 'decimal', name: 'Decimal' },
  /** What an async call returns and `await` waits on (§6.1, §15.2). */
  future: { role: 'prelude', name: 'Future' },
  /**
   * One wait's one-shot resolver: the type of what an awaitable's `onAwait` is given, which says
   * what the wait gives and its kind (proposal 8, Rule 5).
   */
  resolver: { role: 'prelude', name: 'Resolver' },
  /** The kinds of code a mark parameter stands for one of (§9.2): an unmarked async head's. */
  persistence: { role: 'prelude', name: 'Persistence' },
  /** The two kinds of code and data (proposal 23, Rule 1), `Persistence`'s members. */
  live: { role: 'prelude', name: 'Live' },
  ista: { role: 'prelude', name: 'Ista' },
  /** What tethers a function's values (proposal 23, Rule 5): `Captures` and its members. */
  captures: { role: 'prelude', name: 'Captures' },
  tethered: { role: 'prelude', name: 'Tethered' },
  disposing: { role: 'prelude', name: 'Disposing' },
  /** The one function type, every function type's spelling its sugar (§6.4). */
  fn: { role: 'prelude', name: 'Fn' },
  /** Which function called the running one, the type of its `__caller` (§6.1). */
  caller: { role: 'prelude', name: 'Caller' },
  /** What `spawn` gives: a handle to the new instance, whose end `result()` waits for (§17.1). */
  instance: { role: 'prelude', name: 'Instance' },
  /** What `T?` stands for (§4.2). */
  optional: { role: 'prelude', name: 'Optional' },
  /** The runtime's one primitive for sharing values between executions, run by natives (§15.1). */
  slot: { role: 'prelude', name: 'Slot' },
  /** The cell a captured or referenced variable lives in (§7.3, §6.4). */
  cell: { role: 'prelude', name: '_Cell' },
  /** One value shared by every copy of its handle (§19.1, §5.4). */
  shared: { role: 'prelude', name: 'Shared' },
  /** One `await`'s or `select`'s wait, which its cases' resolvers decide (proposal 8, Rule 5). */
  wait: { role: 'prelude', name: '_Wait' },
  /** What a panic and a failed result carry, which the runtime raises from (§12). */
  error: { role: 'prelude', name: 'Error' },
  /** What a function that can fail returns, and what `?` takes apart (§12). */
  result: { role: 'prelude', name: 'Result' },
  /** What a cursor gives each call: the next item, or the end (§8.4). */
  step: { role: 'prelude', name: 'Step' },
  /** What a duration literal is (§3.1). */
  duration: { role: 'time', name: 'Duration' },
  regex: { role: 'regex', name: 'Regex' },
  /** A point in time, which the host boundary writes as ISO 8601 (§17.4). */
  time: { role: 'time', name: 'Time' },
  /** A time zone and a local date-time, which cross as their text as `Time` does (§17.4). */
  zone: { role: 'time', name: 'Zone' },
  dateTime: { role: 'time', name: 'DateTime' },
  /** The marker trait of values that may leave an instance, derived rather than declared (§7.4). */
  sendable: { role: 'prelude', name: 'Sendable' },
  /**
   * The marker trait of values reaching no disposable at any depth, derived like Sendable (§7.4).
   */
  inert: { role: 'prelude', name: 'Inert' },
  /** The derived trait of types whose kind is one of its argument's marks (proposal 8, Rule 3). */
  dataKind: { role: 'prelude', name: 'DataKind' },
  /** What an array literal or a comprehension builds (§3.1, §8.4). */
  array: { role: 'prelude', name: 'Array' },
  /** What a map literal builds when no other type is expected (§3.3). */
  map: { role: 'prelude', name: 'Map' },
  /** What `a..b` builds (§19.3). */
  range: { role: 'prelude', name: 'Range' },
  /** A weak reference to a disposable (§16). */
  weakRef: { role: 'prelude', name: 'WeakRef' },
  /** The handle of an async call, whose wait a `_Wait` is, private to the prelude (§15.2). */
  call: { role: 'prelude', name: '_Call' },
  /**
   * A type with a value to start from (§8.4): a map literal's, and a skipped JSON field's (§17.4).
   */
  default: { role: 'prelude', name: 'Default' },
  /** How a type is written as text, and read back (§8.4): map keys in JSON (§17.4). */
  stringable: { role: 'prelude', name: 'Stringable' },
  parsable: { role: 'prelude', name: 'Parsable' },
  /** Names an `await` or `select` statement's suspension point (§18). */
  waypoint: { role: 'prelude', name: 'Waypoint' },
  /** A second holder of a value, the cause of the copy its first write pays (proposal 25B). */
  clone: { role: 'prelude', name: 'clone' },
  /**
   * The annotation of a type on a struct's field or declaration, a value the compiler decides from
   * the call's type arguments (§5.5), and the one it answers for every declared struct: its name.
   */
  annotation: { role: 'prelude', name: 'annotation' },
  typeName: { role: 'prelude', name: 'TypeName' },
  aliasFor: { role: 'prelude', name: 'AliasFor' },
  warn: { role: 'prelude', name: 'Warn' },
  blocksRelease: { role: 'prelude', name: 'BlocksRelease' },
  /** Hints (§5.5): what a declaration says about the diagnostics it causes. */
  onEmpty: { role: 'prelude', name: 'OnEmpty' },
  onUnmet: { role: 'prelude', name: 'OnUnmet' },
  mustUse: { role: 'prelude', name: 'MustUse' },
  /** JSON as a value: what the codecs turn typed values into and back from (§17.4). */
  json: { role: 'json', name: 'Json' },
  /**
   * The traits of types that cross as JSON, written and read (§8.4, §17.4), each implying Sendable.
   */
  encodable: { role: 'json', name: 'Encodable' },
  decodable: { role: 'json', name: 'Decodable' },
  /** Annotations the boundary mapping reads on fields (§5.5, §17.4). */
  jsonName: { role: 'json', name: 'JsonName' },
  jsonSkip: { role: 'json', name: 'JsonSkip' },
  jsonBigInt: { role: 'json', name: 'JsonBigInt' },
  /**
   * What a value of a std extern struct holds, and what a std extern function's parameters come to
   * keep (§5.5): what the analysis of lifetimes can't read off code.
   */
  holds: { role: 'lifetimes', name: 'Holds' },
  keeps: { role: 'lifetimes', name: 'Keeps' },
  /**
   * A std extern value struct whose natives change its values in place, of unbounded width, and a
   * std function handing over what it removed (proposal 25B, Rules 1 and 5).
   */
  unboundedSize: { role: 'lifetimes', name: 'UnboundedSize' },
  takes: { role: 'lifetimes', name: 'Takes' },
  /** A std function sending the functions it is given plainly to another instance (§17.1). */
  sends: { role: 'lifetimes', name: 'Sends' },
  /** The annotation of a function returning a suite's tests (§18). */
  suite: { role: 'testing', name: 'Suite' },
  /** What a suite function returns a list of (§18). */
  test: { role: 'testing', name: 'Test' },
} as const satisfies Record<string, WellKnownDeclaration>;

/** A well-known declaration's module-qualified name: `/std/prelude.Future`. */
export function wellKnownName({ role, name }: WellKnownDeclaration): string {
  return qualifiedName({ module: stdModulePath(role), name });
}

/** A declaration's module-qualified name, as a Definition spells it: `/std/prelude.Future`. */
export function qualifiedName({
  module,
  name,
}: {
  readonly module: string;
  readonly name: string;
}): string {
  return `${module}.${name}`;
}

/** The function every program starts from (§17.1). */
export const entryFunction = 'main';

/** What a method's first parameter is named, which makes it one (§6.2). */
export const receiverParameter = 'self';

/**
 * The parameter a named function takes when its body reads it, which the parser adds and no code
 * may declare: the key of the function calling it, where the call knows it (§6.1).
 */
export const callerParameter = '__caller';

/**
 * What a function's one hidden parameter, the struct of its context, is named where its `using`
 * clause binds it no name of its own (§6.1), which the parser adds and no code may declare.
 */
export const contextParameter = '__context';

/** What a trait calls the type meeting it (§8.2). */
export const selfType = 'Self';
