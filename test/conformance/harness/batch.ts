/**
 * Many `.ista` cases compiled as one program and run from it (docs/work/language-coverage/design.md
 * §2): the one way a test compiles and runs many cases, so the std modules are loaded, checked and
 * lowered once for all of them rather than once per case.
 *
 * - Each case is a module, rooted beside the others, so a case reads only what it imports and its
 *   diagnostics are its module's own. Which cases share a batch is the caller's: modules that must
 *   report errors can't share one with modules that must run.
 * - A whole program's `main` is started by its key from the one Definition every case's starts
 *   were lowered into, on the goldens' run path (../../golden/pipeline/), so a batch shows what the
 *   goldens show. A suite's tests run in one test run, on the manual clock `reportsOfDefinition`
 *   moves to each wait, and each report goes back to the module declaring its suite.
 * - A case's compile is the batch's, so what holds a case many ways (the sweep's modes) compiles
 *   each way once per batch: a way that prepares the program first (`compiledAt`'s `prepare`)
 *   prepares every case's module, on a program of its own.
 * - When the batch doesn't build, or building it throws, as a toolchain crash on one case does, a
 *   case is built alone, so a failure names the case that caused it rather than failing every case
 *   beside it.
 */

import { stdProgramOf } from '../../../src/compiler/binder/bind.test-kit.ts';
import {
  checkerOf,
  compileProgram,
  compileTests,
  diagnose,
  mainOf,
  suitesOf,
} from '../../../src/compiler/compile.ts';
import type { ModuleDiagnostics } from '../../../src/compiler/module-diagnostics.ts';
import type { ModuleId } from '../../../src/compiler/program/module-ids.ts';
import {
  isStdModule,
  modulesLoadedWith,
  programModule,
} from '../../../src/compiler/program/modules.ts';
import { type Files, idOf } from '../../../src/compiler/program/program.test-kit.ts';
import type { Program } from '../../../src/compiler/program/program.ts';
import type { SyntaxTree } from '../../../src/compiler/syntax/tree/index.ts';
import { nodesUnder } from '../../../src/compiler/syntax/tree/traversal.ts';
import type { Definition } from '../../../src/definition/tables/index.ts';
import { renderDiagnostics } from '../../../src/foundation/diagnostics/render.ts';
import { memo } from '../../../src/foundation/structures/memo/index.ts';
import { testSideRunner } from '../../../src/runtime/host/side-program.test-kit.ts';
import type { Start } from '../../../src/runtime/program.ts';
import type { TestReport } from '../../../src/runtime/testing/run-tests.ts';
import { reportsOfDefinition } from '../../../src/runtime/testing/testing.test-kit.ts';
import type { Ending, Observation } from '../../golden/observation.ts';
import {
  type Compiled,
  observeCompiled,
  type Prepare,
  type RunWay,
} from '../../golden/pipeline/index.ts';

/**
 * A case compiled: the program and module it lowered from, its Definition and the start running
 * it. Of a batch, the program, module and Definition are the batch's: its `entry` is the case whose
 * `main` the batch lowered from, which is the case's own only when compiled alone.
 */
export interface CaseCompiled extends Compiled {
  readonly start: Start;
}

/** How a test of a case went: a test's report, or the failure of a case whose suites can't build. */
export type CaseReport = Pick<TestReport, 'title' | 'outcome'>;

export interface Batch {
  /**
   * Case `key` compiled, `prepare` done first to each case: the batch's Definition, or the case's
   * alone when the batch doesn't build; throws when neither does.
   */
  readonly compiled: (key: string, prepare?: Prepare) => CaseCompiled;
  /** The program case `key` compiles in, loaded anew with `prepare` done first to each case. */
  readonly loaded: (key: string, prepare: Prepare) => Program;
  /** The diagnostics of case `key`, checked as a module of the batch, `prepare` done first. */
  readonly diagnostics: (key: string, prepare?: Prepare) => ModuleDiagnostics;
  /** What running case `key`'s `main` shows, run `way`. */
  readonly observe: (key: string, way?: RunWay) => Promise<Observation>;
  /** The reports of every suite of the batch's cases, by the key of the case declaring it. */
  readonly tests: (way?: RunWay) => Promise<ReadonlyMap<string, readonly CaseReport[]>>;
  /** The Definition built to run case `key`'s tests alone; throws, with its diagnostics, when it doesn't build. */
  readonly testsCompiled: (key: string) => Definition;
}

/** Of each program loaded from a batch's roots, the roots that share one program. */
const sharedRoots = new WeakMap<Program, readonly string[]>();

/** The cases `roots` of `files`, every file by default, as one batch; `files` serve their imports. */
export function batchOf(files: Files, roots: readonly string[] = Object.keys(files)): Batch {
  const programs = new Map<Prepare | undefined, Map<string, Program>>();
  /** The program of the cases `keys`, loaded once, `prepare` done to each. */
  const programOf = (keys: readonly string[], prepare?: Prepare) =>
    memo(
      memo(programs, prepare, () => new Map()),
      keys.join('\n'),
      () => {
        const program = stdProgramOf(files, undefined, keys, testSideRunner);
        for (const key of keys) {
          prepare?.(program, idOf(key));
        }
        return program;
      },
    );
  // A case loading a module that declares a transient changes what every async future of its
  // program holds (§16), so it is a batch of its own, read from the trees the batch loads anyway.
  const shared = () => {
    const loaded = programOf(roots);
    return memo(sharedRoots, loaded, () =>
      roots.filter(
        (key) =>
          ![...modulesLoadedWith(loaded, idOf(key))].some(
            (module) =>
              !isStdModule(loaded, module) && declaresTransient(programModule(loaded, module).tree),
          ),
      ),
    );
  };
  const sharing = (key: string) => shared().includes(key);
  const batched = () => programOf(shared());
  const settlements = new Map<Prepare | undefined, Map<string, Settled<unknown>>>();
  /** `ask` of the program of the cases `keys`, `prepare` done first, settled once. */
  const settled = <T>(
    what: string,
    keys: readonly string[],
    ask: (program: Program, roots: readonly string[]) => T,
    prepare?: Prepare,
  ): Settled<T> =>
    memo(
      memo(settlements, prepare, () => new Map()),
      `${what}\n${keys.join('\n')}`,
      () => settledOf(() => ask(programOf(keys, prepare), keys)),
    ) as Settled<T>;
  /**
   * Whether asking `what` of the shared program threw though no case throws it alone: a crash only
   * the cases together show, which fails every one of them, naming the batch (design §2).
   */
  const crashedTogether = <T>(
    what: string,
    together: Settled<T>,
    ask: (program: Program, roots: readonly string[]) => T,
    prepare?: Prepare,
  ): together is { readonly thrown: unknown } =>
    'thrown' in together &&
    !shared().some((each) => 'thrown' in settled(what, [each], ask, prepare));
  /**
   * What `ask` gives of `key`'s program: the shared one's or, where asking that throws, `key`'s
   * alone, so a crash one case causes fails that case alone.
   */
  const askedOf = <T>(
    what: string,
    key: string,
    ask: (program: Program, roots: readonly string[]) => T,
    prepare?: Prepare,
  ): T => {
    if (sharing(key)) {
      const together = settled(what, shared(), ask, prepare);
      if ('answer' in together) {
        return together.answer;
      }
      if (crashedTogether(what, together, ask, prepare)) {
        return batchCrashed(shared().length, together.thrown);
      }
    }
    return answerOf(settled(what, [key], ask, prepare));
  };
  const caseCompiled = (key: string, prepare?: Prepare) =>
    startIn(askedOf('compile', key, compiledIn, prepare), key) ??
    startIn(answerOf(settled('compile', [key], compiledIn, prepare)), key) ??
    failed(key, programOf([key], prepare));
  return {
    compiled: caseCompiled,
    loaded: (key, prepare) =>
      programOf(caseCompiled(key).program === batched() ? shared() : [key], prepare),
    diagnostics: (key, prepare) =>
      askedOf('diagnose', key, diagnose, prepare).get(idOf(key)) ??
      failed(key, programOf([key], prepare)),
    observe: async (key, way = {}) => {
      const { definition, start } = caseCompiled(key);
      return await observeCompiled(
        definition,
        { directory: '', path: key, text: files[key] ?? '' },
        { ...start, ...way.start },
        way.observing,
      );
    },
    tests: async (way = {}) => {
      const running = way.start ?? {};
      const together = settled('tests', shared(), compileTests);
      const ranTogether = 'answer' in together && together.answer.kind === 'compiled';
      const byCase = ranTogether
        ? await reportsByCase(batched(), shared(), together.answer.definition, running)
        : new Map<string, readonly CaseReport[]>();
      const onlyTogether = crashedTogether('tests', together, compileTests);
      const alone = await Promise.all(
        roots
          .filter((key) => !(ranTogether && sharing(key)))
          .map(async (key) => {
            if (onlyTogether && sharing(key)) {
              return [[key, [failing(key, batchCrashMessage(shared().length, together))]] as const];
            }
            const program = programOf([key]);
            const own = settled('tests', [key], compileTests);
            if ('thrown' in own) {
              return [
                [key, [failing(key, `${key} can't be built: ${String(own.thrown)}`)]] as const,
              ];
            }
            if (own.answer.kind === 'compiled') {
              return [...(await reportsByCase(program, [key], own.answer.definition, running))];
            }
            return own.answer.kind === 'noTests' ? [] : [[key, [unbuilt(key, program)]] as const];
          }),
      );
      return new Map([...byCase, ...alone.flat()]);
    },
    testsCompiled: (key) => {
      const own = answerOf(settled('tests', [key], compileTests));
      return own.kind === 'compiled' ? own.definition : failed(key, programOf([key]));
    },
  };
}

/** What asking settled into: its answer, or what the toolchain threw. */
type Settled<T> = { readonly answer: T } | { readonly thrown: unknown };

/** `ask()`, settled: its answer, or what it threw. */
function settledOf<T>(ask: () => T): Settled<T> {
  try {
    return { answer: ask() };
  } catch (thrown) {
    return { thrown };
  }
}

/** `settled`'s answer; throws again what it threw. */
function answerOf<T>(settled: Settled<T>): T {
  if ('thrown' in settled) {
    throw settled.thrown;
  }
  return settled.answer;
}

/** Why every case of a batch of `size` fails when only the cases together crash. */
function batchCrashMessage(size: number, { thrown }: { readonly thrown: unknown }): string {
  return `The batch of ${size} cases crashed, though no case alone does: ${String(thrown)}`;
}

/** Throws that the batch of `size` cases crashed, `thrown`, though no case alone does. */
function batchCrashed(size: number, thrown: unknown): never {
  throw new Error(batchCrashMessage(size, { thrown }));
}

/** Whether `tree` declares a transient (§7.1). */
function declaresTransient(tree: SyntaxTree): boolean {
  return nodesUnder(tree, tree.root).some(
    (node) => node.kind === 'VariableDeclaration' && node.isTransient,
  );
}

/** How case `key`'s run in `batch` ended, run `way`, or why it couldn't be built. */
export async function endedIn(batch: Batch, key: string, way?: RunWay): Promise<Ending | string> {
  try {
    return (await batch.observe(key, way)).ending;
  } catch (error) {
    return String(error);
  }
}

/** `program`, rooted at `roots`, compiled from the first root with a `main`; undefined when it doesn't compile. */
function compiledIn(program: Program, roots: readonly string[]): Compiled | undefined {
  const root = roots.find((each) => mainOf(program, idOf(each)) !== undefined);
  const entry = root === undefined ? undefined : idOf(root);
  const compiled = entry === undefined ? undefined : compileProgram(program, entry);
  return entry === undefined || compiled?.kind !== 'compiled'
    ? undefined
    : { program, entry, definition: compiled.definition };
}

/** Case `key` of `compiled`, with the start running its `main`; undefined where none does. */
function startIn(compiled: Compiled | undefined, key: string): CaseCompiled | undefined {
  const start = compiled?.definition.starts.find((each) => each.key === `${idOf(key)}.main()`);
  return compiled === undefined || start === undefined
    ? undefined
    : { ...compiled, start: { key: start.key } };
}

/**
 * The reports of running `definition`, `program`'s tests, by the key of the case declaring each
 * suite, one of `roots`.
 */
async function reportsByCase(
  program: Program,
  roots: readonly string[],
  definition: Definition,
  running: Start,
): Promise<Map<string, readonly CaseReport[]>> {
  const declaring = suiteModules(program);
  const keys = new Map(roots.map((key) => [idOf(key), key]));
  const byCase = new Map<string, CaseReport[]>();
  for (const { suite, title, outcome } of await reportsOfDefinition(definition, running)) {
    const module = declaring[suite] ?? failed(`suite ${suite}`);
    const key = keys.get(module) ?? failed(`the case of ${module}`);
    byCase.set(key, [...(byCase.get(key) ?? []), { title, outcome }]);
  }
  return byCase;
}

/** The module declaring each suite of `program`, in the order its Definition lists them. */
function suiteModules(program: Program): readonly ModuleId[] {
  return suitesOf(program, checkerOf(program)).map(({ declaration }) => {
    const found = [...program.modules].find(([, { tree }]) =>
      tree.root.items.includes(declaration),
    );
    return found?.[0] ?? failed(declaration.name.text);
  });
}

/** A report failing case `key`, whose suites can't be built in `program`, with its diagnostics. */
function unbuilt(key: string, program: Program): CaseReport {
  return failing(
    key,
    [`${key} can't be built:`, ...renderDiagnostics(diagnose(program))].join('\n'),
  );
}

/** A report failing case `key` with `message`. */
function failing(key: string, message: string): CaseReport {
  return { title: key, outcome: { kind: 'failed', message, trace: '', logs: [] } };
}

/** Throws that case `key` can't be built, with `program`'s diagnostics when given. */
function failed(key: string, program?: Program): never {
  const problems = program === undefined ? [] : renderDiagnostics(diagnose(program));
  throw new Error([`${key} can't be built:`, ...problems].join('\n'));
}
