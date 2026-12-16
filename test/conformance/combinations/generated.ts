/**
 * What every generator of the combination engine makes (docs/work/language-coverage/design.md §4),
 * and the one way such a thing becomes `.ista` text: generators state runs, never programs.
 *
 * - A generated run is a function body with what it must give, the declarations and the modules
 *   beside it it needs, the mark of the code it runs in, and whether it runs persisted, each segment
 *   again from its last commit. Assembly decides the rest, so a body runs alike whether its module
 *   holds it alone (`moduleOf`) or holds many (`combinedModules`).
 * - A module gives its runs' values as two tuples: `_main`'s ista ones, run under `runtime.run`,
 *   then `main`'s live ones, since live code calls nothing ista (§9.1). A tuple of one is `(v,)` and
 *   a group of none is `()`, so every module's outcome reads the same way, however many it holds.
 * - Combining many runs in one module halves what each costs to compile, the declarations, imports
 *   and entry being written once. A body that must panic, or that states a known bug, ends or shows
 *   on its own, so it runs alone.
 * - A generated check is a whole module, since what it reports is the module's own.
 * - Names are a generator's, unique within it, and stable: a name alone rebuilds its run, so a test
 *   failing alone is reproduced by its name, whatever seed sampled it. A name is its parts, as a
 *   context and its case, or a set and its member, joined once (`runName`) and read back once
 *   (`namePartsOf`).
 * - A module's live `main` gives a tuple of its ista group, run in a context of its own as every
 *   live `main` does (`contextRun`, ../../main-runs.test-kit.ts), beside its live group: the kit's
 *   `liveMain` gives the ista call's value alone, so the tuple is written here.
 */

import { unreachable } from '../../../src/foundation/structures/unreachable.ts';
import { contextRun, runtimeImport } from '../../main-runs.test-kit.ts';
import type { StatedEnding } from '../harness/tree.ts';

/** The seed every draw of the engine is drawn from: dense programs, drawn sets. Another draws others. */
export const sampleSeed = 1;

/** Between a name's parts. */
const namePartsBetween = ' · ';

/** The name of a run or check made of `parts`, as a context and the case it holds. */
export function runName(...parts: readonly string[]): string {
  return parts.join(namePartsBetween);
}

/** The parts `name` was made of (`runName`). */
export function namePartsOf(name: string): readonly string[] {
  return name.split(namePartsBetween);
}

/** The code a body runs in (§9.1). */
export type Mark = 'ista' | 'live';

/** A filed bug (§5): what its run or check shows today, exactly, until the bug is fixed. */
export interface KnownBug<Observed> {
  readonly bug: string;
  readonly observed: Observed;
}

/** A body, and what it needs declared at the top of its module and in modules beside it. */
export interface RunBody {
  /** One line each, unindented. */
  readonly body: readonly string[];
  /** Top-level declarations, one line each, a declaration's own lines indented under it. */
  readonly declarations?: readonly string[];
  /** Modules beside its own, by the path it imports each by, as `./carrying`, and their text. */
  readonly modules?: Readonly<Record<string, string>>;
}

/** A body to run, and how its run must end. */
export interface GeneratedRun extends RunBody {
  readonly name: string;
  /** The type of its value, as source writes it. */
  readonly type: string;
  readonly mark: Mark;
  /** Whether it runs persisted: its contexts crash at every await, each segment run again (§18). */
  readonly persisted?: boolean;
  readonly expected: StatedEnding;
  readonly knownBug?: KnownBug<StatedEnding>;
}

/** A module to check, and the error codes it must report, in order. */
export interface GeneratedCheck {
  readonly name: string;
  readonly text: string;
  readonly codes: readonly number[];
  readonly knownBug?: KnownBug<readonly number[]>;
}

/** A module of runs: its text, the modules beside it, and its runs, in the order it gives them. */
export interface RunModule {
  readonly text: string;
  readonly modules: Readonly<Record<string, string>>;
  readonly order: readonly GeneratedRun[];
  readonly persisted: boolean;
}

/**
 * The most runs a combined module holds: a function awaiting much more than this many calls aborts
 * Node (B400), and the sweep's run modes cost what a program's awaits times its size does.
 */
const combinedRuns = 50;

/** The module running `run` alone. */
export function moduleOf(run: GeneratedRun): RunModule {
  return moduleOfRuns([run]);
}

/** Whether `run` can share a combined module: it ends with its value, as the others do. */
export function combinable(run: GeneratedRun): boolean {
  return 'outcome' in run.expected && run.knownBug === undefined;
}

/** `runs` as combined modules, persisted ones apart, `combinedRuns` at most each, in order. */
export function combinedModules(runs: readonly GeneratedRun[]): readonly RunModule[] {
  return [false, true].flatMap((persisted) => {
    const ofMode = runs.filter((run) => (run.persisted ?? false) === persisted);
    return Array.from({ length: Math.ceil(ofMode.length / combinedRuns) }, (_, at) =>
      moduleOfRuns(ofMode.slice(at * combinedRuns, (at + 1) * combinedRuns)),
    );
  });
}

/** Each value a module's outcome gives, in the order of its runs. */
export function valuesOf(outcome: string): readonly unknown[] {
  const [ista, live] = JSON.parse(outcome) as [unknown[] | null, unknown[] | null];
  return [...(ista ?? []), ...(live ?? [])];
}

/** The outcome JSON text of the module whose runs, in order, are `order`. */
export function outcomeOf(order: readonly GeneratedRun[]): string {
  const group = (mark: Mark) => {
    const values = order
      .filter((run) => run.mark === mark)
      .map(({ name, expected }) =>
        'outcome' in expected ? expected.outcome : unreachable(`${name} ends with no value`),
      );
    return values.length === 0 ? 'null' : `[${values.join(',')}]`;
  };
  return `[${group('ista')},${group('live')}]`;
}

/** `runs`, ista ones first, as one module giving their values. */
function moduleOfRuns(runs: readonly GeneratedRun[]): RunModule {
  const order = [
    ...runs.filter(({ mark }) => mark === 'ista'),
    ...runs.filter(({ mark }) => mark === 'live'),
  ];
  const valueNamed = (at: number) => `value${at}`;
  const functions = order.flatMap(({ body, type, mark }, at) => [
    `${mark} async fn ${valueNamed(at)}() -> ${type}:`,
    ...indented(body),
  ]);
  const of = (mark: Mark) => order.flatMap((run, at) => (run.mark === mark ? [at] : []));
  const typesOf = (ats: readonly number[]) =>
    groupOf(
      ats.map((at) => (order[at] as GeneratedRun).type),
      'Unit',
    );
  const callsOf = (ats: readonly number[]) =>
    groupOf(
      ats.map((at) => `await ${valueNamed(at)}()`),
      '()',
    );
  const [ista, live] = [of('ista'), of('live')];
  const istaPart = ista.length === 0 ? '()' : contextRun('_main()');
  const text = [
    runtimeImport,
    ...declarationsOf(order),
    ...functions,
    `live async fn main() -> (${typesOf(ista)}, ${typesOf(live)}): (${istaPart}, ${callsOf(live)})`,
    ...(ista.length === 0 ? [] : [`ista async fn _main() -> ${typesOf(ista)}: ${callsOf(ista)}`]),
    '',
  ].join('\n');
  return {
    text,
    modules: mergedModules(order.map(({ modules = {} }) => modules)),
    order,
    persisted: order.some(({ persisted }) => persisted === true),
  };
}

/** `each` as one set of modules by path; throws where two give one path different texts. */
export function mergedModules(
  each: readonly Readonly<Record<string, string>>[],
): Readonly<Record<string, string>> {
  const merged = new Map<string, string>();
  for (const [path, text] of each.flatMap((modules) => Object.entries(modules))) {
    if ((merged.get(path) ?? text) !== text) {
      throw new Error(`Two runs need different modules at ${path}`);
    }
    merged.set(path, text);
  }
  return Object.fromEntries(merged);
}

/** `items` as a tuple, `(a,)` for one, or `none` for no item. */
function groupOf(items: readonly string[], none: string): string {
  return items.length === 0 ? none : `(${items.join(', ')},)`;
}

/**
 * The declarations `runs` make, each once by its text: what a module combining them holds, so two
 * runs declaring one name two ways break it (shape.test.ts holds a generation to one way).
 */
export function declarationsOf(runs: readonly GeneratedRun[]): readonly string[] {
  return [...new Set(runs.flatMap(({ declarations = [] }) => declarationsIn(declarations)))];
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

/** `lines` one level deeper, as a declaration's body under its head: the engine's lines, where the
 *  parser kit's `blockUnder` takes one text under one head. */
export function indented(lines: readonly string[]): readonly string[] {
  return lines.map((line) => `  ${line}`);
}

/** `name` capitalized, so a declaration made for it reads as one camelCase or PascalCase name. */
export function capitalized(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}
