/**
 * What every generator of the combination engine makes (docs/work/language-coverage/design.md §4),
 * and the one way such a thing becomes `.ista` text: generators state cases, never programs.
 *
 * - A generated run is a function body with what it must give, the declarations it needs and the
 *   mark of the code it runs in. Assembly decides the rest, so a body runs alike whether its module
 *   holds it alone (`moduleOf`) or holds many (`combinedOf`).
 * - A combined module gives every body's value as one tuple, so one start shows them all, and a
 *   sweep subject of it (../../golden/subjects.ts) is held by every run mode at once. A body that
 *   must panic, or that states a known bug, ends or differs on its own, so it runs alone.
 * - Live code calls nothing ista (§9.1): an ista body runs in `_main`, under `runtime.run`, a live
 *   one in `main` itself, and the combined tuple is `_main`'s values, then the live ones.
 * - A generated check is a whole module, since what it reports is the module's own.
 * - Names are a generator's, unique within it, and stable: a name alone rebuilds its case, so a
 *   failing test is reproduced by its name, whatever seed sampled it.
 */

import { unreachable } from '../../../src/foundation/structures/unreachable.ts';
import type { StatedEnding } from '../harness/tree.ts';

/** The code a body runs in (§9.1). */
type Mark = 'ista' | 'live';

/** A body to run, and how its run must end. */
export interface GeneratedRun {
  readonly name: string;
  /** Module-level declarations it needs, unique in name across a generator's runs. */
  readonly declarations: readonly string[];
  /** The body of the async function giving its value, one line each, unindented. */
  readonly body: readonly string[];
  /** The type of that value, as source writes it. */
  readonly type: string;
  readonly mark: Mark;
  readonly expected: StatedEnding;
  /** A filed bug (§5) making it end otherwise today: it must, until the bug is fixed. */
  readonly knownBug?: string;
}

/** A module to check, and the error codes it must report, in order. */
export interface GeneratedCheck {
  readonly name: string;
  readonly text: string;
  readonly codes: readonly number[];
  readonly knownBug?: string;
}

const runtimeImport = "import * as runtime from '/std/runtime'";

/** The module running `run` alone: its `main` gives its value. */
export function moduleOf(run: GeneratedRun): string {
  return combinedText([run]);
}

/** Whether `run` can share a combined module: it ends with its value, as the others do. */
export function combinable(run: GeneratedRun): boolean {
  return 'outcome' in run.expected && run.knownBug === undefined;
}

/**
 * The most runs a combined module holds: a function awaiting much more than this many calls aborts
 * Node (B400), and the sweep's run modes cost what a program's awaits times its size does.
 */
const combinedRuns = 50;

/** `runs` as combined modules (`combinedOf`), `combinedRuns` at most each, in order. */
export function combinedModules(runs: readonly GeneratedRun[]): readonly Combined[] {
  return Array.from({ length: Math.ceil(runs.length / combinedRuns) }, (_, at) =>
    combinedOf(runs.slice(at * combinedRuns, (at + 1) * combinedRuns)),
  );
}

/** A combined module: its text, and its tuple's order of runs. */
export interface Combined {
  readonly text: string;
  readonly order: readonly GeneratedRun[];
}

/**
 * The module giving each of `runs`' values as one tuple, `_main`'s ista ones first, then the live
 * ones, and that tuple's order of runs; each declaration written once, however many runs need it.
 */
function combinedOf(runs: readonly GeneratedRun[]): Combined {
  const order = [
    ...runs.filter(({ mark }) => mark === 'ista'),
    ...runs.filter(({ mark }) => mark === 'live'),
  ];
  return { text: combinedText(order), order };
}

/** The outcome JSON text of the combined module whose runs, in order, are `order`. */
export function combinedOutcome(order: readonly GeneratedRun[]): string {
  const values = order.map(({ name, expected }) =>
    'outcome' in expected ? expected.outcome : unreachable(`${name} ends with no value`),
  );
  return order.length === 1 ? (values[0] ?? '') : `[${values.join(',')}]`;
}

/** `order`'s runs, ista ones first, as one module whose `main` gives their values. */
function combinedText(order: readonly GeneratedRun[]): string {
  const valueNamed = (at: number) => `value${at}`;
  const functions = order.flatMap(({ body, type, mark }, at) => [
    `${mark} async fn ${valueNamed(at)}() -> ${type}:`,
    ...body.map((line) => `  ${line}`),
  ]);
  const ista = order.flatMap(({ mark }, at) => (mark === 'ista' ? [at] : []));
  const live = order.flatMap(({ mark }, at) => (mark === 'live' ? [at] : []));
  const typeOf = (ats: readonly number[]) =>
    tupleOf(ats.map((at) => (order[at] as GeneratedRun).type));
  const calls = (ats: readonly number[]) => tupleOf(ats.map((at) => `await ${valueNamed(at)}()`));
  const mainType = typeOf([...ista, ...live]);
  const fromIsta = ista.map((at) => `fromIsta${at}`);
  const runIsta = 'await runtime.run(runtime.id()) _main()';
  const entry =
    live.length === 0
      ? [`live async fn main() -> ${mainType}: ${runIsta}`]
      : [
          `live async fn main() -> ${mainType}:`,
          ...(ista.length === 0 ? [] : [`  const ${fromIsta.join(', ')} = ${runIsta}`]),
          `  ${tupleOf([...fromIsta, ...live.map((at) => `await ${valueNamed(at)}()`)])}`,
        ];
  const istaMain =
    ista.length === 0 ? [] : [`ista async fn _main() -> ${typeOf(ista)}: ${calls(ista)}`];
  return [
    runtimeImport,
    ...new Set(order.flatMap(({ declarations }) => declarationsIn(declarations))),
    ...functions,
    ...entry,
    ...istaMain,
    '',
  ].join('\n');
}

/** `lines` as the declarations they hold, each a line and the indented lines under it. */
function declarationsIn(lines: readonly string[]): readonly string[] {
  return lines.reduce<string[]>((declarations, line) => {
    const last = declarations.length - 1;
    if (line.startsWith(' ') && last >= 0) {
      declarations[last] = `${declarations[last]}\n${line}`;
    } else {
      declarations.push(line);
    }
    return declarations;
  }, []);
}

/** `items` as a tuple's parts, or the one item itself. */
function tupleOf(items: readonly string[]): string {
  return items.length === 1 ? (items[0] ?? '') : `(${items.join(', ')})`;
}
