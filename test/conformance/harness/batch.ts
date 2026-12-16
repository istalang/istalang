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
import { checkProgram } from '../../../src/compiler/checker/check.ts';
import {
  compileProgram,
  compileTests,
  diagnose,
  type ModuleDiagnostics,
  mainOf,
  suitesOf,
} from '../../../src/compiler/compile.ts';
import type { ModuleId } from '../../../src/compiler/program/module-ids.ts';
import { programModule } from '../../../src/compiler/program/modules.ts';
import { type Files, idOf } from '../../../src/compiler/program/program.test-kit.ts';
import type { Program } from '../../../src/compiler/program/program.ts';
import type { SyntaxTree } from '../../../src/compiler/syntax/tree/index.ts';
import { nodesUnder } from '../../../src/compiler/syntax/tree/traversal.ts';
import type { Definition } from '../../../src/definition/tables/index.ts';
import { renderDiagnostics } from '../../../src/foundation/diagnostics/render.ts';
import { memo } from '../../../src/foundation/structures/memo/index.ts';
import type { Start } from '../../../src/runtime/program.ts';
import type { TestReport } from '../../../src/runtime/testing/run-tests.ts';
import { reportsOfDefinition } from '../../../src/runtime/testing/testing.test-kit.ts';
import type { Ending, Observation } from '../../golden/observation.ts';
import { type Compiled, observeCompiled, type RunWay } from '../../golden/pipeline/index.ts';

/** How a batch's test run goes: each context crashing at every await (§18), or as written. */
type TestRunning = Pick<Start, 'crashEveryAwait'>;

/** Done to a program loaded before it compiles, to each case's module: `compiledAt`'s `prepare`. */
export type Prepare = (program: Program, module: ModuleId) => void;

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
  /** The diagnostics of case `key`, checked as a module of the batch. */
  readonly diagnostics: (key: string) => ModuleDiagnostics;
  /** What running case `key`'s `main` shows, run `way`. */
  readonly observe: (key: string, way?: RunWay) => Promise<Observation>;
  /** The reports of every suite of the batch's cases, by the key of the case declaring it. */
  readonly tests: (running?: TestRunning) => Promise<ReadonlyMap<string, readonly CaseReport[]>>;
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
        const program = stdProgramOf(files, undefined, keys);
        for (const key of keys) {
          prepare?.(program, idOf(key));
        }
        return program;
      },
    );
  // A case declaring a transient changes what every async future of its program holds (§16), so
  // it is a batch of its own, read from the trees the batch loads anyway.
  const shared = () => {
    const loaded = programOf(roots);
    return memo(sharedRoots, loaded, () =>
      roots.filter((key) => !declaresTransient(programModule(loaded, idOf(key)).tree)),
    );
  };
  const sharing = (key: string) => shared().includes(key);
  const batched = () => programOf(shared());
  const caseCompiled = (key: string, prepare?: Prepare) =>
    (sharing(key)
      ? unlessThrown(() => startOf(programOf(shared(), prepare), shared(), key))
      : undefined) ??
    startOf(programOf([key], prepare), [key], key) ??
    failed(key, programOf([key], prepare));
  return {
    compiled: caseCompiled,
    diagnostics: (key) =>
      (sharing(key) ? unlessThrown(() => diagnosedIn(batched(), key)) : undefined) ??
      diagnosedIn(programOf([key]), key),
    observe: async (key, way = {}) => {
      const { definition, start } = caseCompiled(key);
      return await observeCompiled(
        definition,
        { directory: '', path: key, text: files[key] ?? '' },
        { ...start, ...way.start },
        way.observing,
      );
    },
    tests: async (running = {}) => {
      const compiled = unlessThrown(() => compileTests(batched()));
      const together =
        compiled?.kind === 'compiled'
          ? await reportsByCase(batched(), shared(), compiled.definition, running)
          : new Map<string, readonly CaseReport[]>();
      const alone = await Promise.all(
        roots
          .filter((key) => compiled?.kind !== 'compiled' || !sharing(key))
          .map(async (key) => {
            const program = programOf([key]);
            const each = unlessThrown(() => compileTests(program));
            if (each?.kind === 'compiled') {
              return [...(await reportsByCase(program, [key], each.definition, running))];
            }
            return each?.kind === 'noTests' ? [] : [[key, [unbuilt(key, program)]] as const];
          }),
      );
      return new Map([...together, ...alone.flat()]);
    },
  };
}

/** Whether `tree` declares a transient (§7.1). */
function declaresTransient(tree: SyntaxTree): boolean {
  return nodesUnder(tree, tree.root).some(
    (node) => node.kind === 'VariableDeclaration' && node.isTransient,
  );
}

/**
 * `ask()`, or undefined when it throws: what a batch asks of all its cases at once falls back to
 * each case alone (design §2), as a toolchain crash on one case would otherwise fail all of them.
 */
function unlessThrown<T>(ask: () => T): T | undefined {
  try {
    return ask();
  } catch {
    return undefined;
  }
}

/** How case `key`'s run in `batch` ended, run `way`, or why it couldn't be built. */
export async function endedIn(batch: Batch, key: string, way?: RunWay): Promise<Ending | string> {
  try {
    return (await batch.observe(key, way)).ending;
  } catch (error) {
    return String(error);
  }
}

/** The diagnostics of module `key` of `program`; throws when the program didn't load it. */
function diagnosedIn(program: Program, key: string): ModuleDiagnostics {
  return diagnose(program).get(idOf(key)) ?? failed(key, program);
}

/** Case `key` of `program`, rooted at `roots`, compiled; undefined when the program doesn't compile. */
function startOf(
  program: Program,
  roots: readonly string[],
  key: string,
): CaseCompiled | undefined {
  const root = roots.find((each) => mainOf(program, idOf(each)) !== undefined);
  const entry = root === undefined ? undefined : idOf(root);
  const compiled = entry === undefined ? undefined : compileProgram(program, entry);
  if (entry === undefined || compiled?.kind !== 'compiled') {
    return undefined;
  }
  const { definition } = compiled;
  const start = definition.starts.find((each) => each.key === `${idOf(key)}.main()`);
  return start === undefined
    ? undefined
    : { program, entry, definition, start: { key: start.key } };
}

/**
 * The reports of running `definition`, `program`'s tests, by the key of the case declaring each
 * suite, one of `roots`.
 */
async function reportsByCase(
  program: Program,
  roots: readonly string[],
  definition: Definition,
  running: TestRunning,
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
  return suitesOf(program, checkProgram(program)).map(({ declaration }) => {
    const found = [...program.modules].find(([, { tree }]) =>
      tree.root.items.includes(declaration),
    );
    return found?.[0] ?? failed(declaration.name.text);
  });
}

/**
 * A report failing case `key`, whose suites can't be built in `program`, with its diagnostics, or
 * what diagnosing it threw.
 */
function unbuilt(key: string, program: Program): CaseReport {
  let message: string;
  try {
    message = [`${key} can't be built:`, ...renderDiagnostics(diagnose(program))].join('\n');
  } catch (error) {
    message = `${key} can't be built: ${String(error)}`;
  }
  return { title: key, outcome: { kind: 'failed', message, trace: '', logs: [] } };
}

/** Throws that case `key` can't be built, with `program`'s diagnostics when given. */
function failed(key: string, program?: Program): never {
  const problems = program === undefined ? [] : renderDiagnostics(diagnose(program));
  throw new Error([`${key} can't be built:`, ...problems].join('\n'));
}
