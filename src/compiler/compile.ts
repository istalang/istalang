/**
 * The compiler's coordinator: from a loaded Program onward, the one module that knows the order of
 * the phases, each lowering's Definition optimized (optimizer/) before anything reads it. Loading
 * itself (scanning, parsing, resolving imports) belongs to program/, because finding a module's
 * imports needs its tree. Each phase knows only its own input and output; apps ask this module for
 * results.
 *
 * Results are derived from an immutable Program and memoized on it, so asking twice costs nothing
 * and a new snapshot simply derives afresh. Diagnostics come back for every module, keyed by the
 * module's id, clean ones included, because an editor addresses documents by that id and needs to
 * know which to clear.
 */

import type { SideProgramRunner } from '../definition/runs/side-programs.ts';
import type { Definition } from '../definition/tables/index.ts';
import {
  compareDiagnostics,
  type Diagnostic,
  isError,
} from '../foundation/diagnostics/diagnostic.ts';
import type { DataPath } from '../foundation/language/values/constant-data.ts';
import { entryFunction } from '../foundation/language/well-known/index.ts';
import { memo } from '../foundation/structures/memo/index.ts';
import type { SourceText } from '../foundation/text/source-text.ts';
import type { Span } from '../foundation/text/span.ts';
import { aliasReplacementsOf } from './alias-rewrites/index.ts';
import { bindProgram } from './binder/bind.ts';
import type { Checker } from './checker/check.ts';
import { checkerDiagnostics } from './checker/diagnostics/index.ts';
import { dataOf } from './checker/surface/declared/constants/constant-data.ts';
import type { ConstantEvaluatorOf } from './checker/surface/declared/constants/constant-evaluator.ts';
import { anyGroupingsIn } from './checker/types/written/spellings/any-grouping.ts';
import { canonicalConditionsIn } from './checker/types/written/spellings/canonical-conditions.ts';
import {
  type CheckProgramOptions,
  checkProgram,
} from './checker/wiring/program/program-checking.ts';
import { lowerStarts, lowerTests, type Suite } from './lowering/lower.ts';
import {
  type DescribedModule,
  type DescribedRoots,
  describeProgram,
} from './lowering/synthesized/boundary/program-interface/described-program.ts';
import type {
  StartClash,
  UnnamedStart,
} from './lowering/synthesized/boundary/starts/start-names.ts';
import { constantEvaluatorOf } from './lowering/synthesized/side-programs/constant-evaluator.ts';
import { optimize } from './optimizer/index.ts';
import type { ConstantReading } from './program/constant-checks.ts';
import type { ModuleId } from './program/module-ids.ts';
import { programModule } from './program/modules.ts';
import type { Program } from './program/program.ts';
import { literalDiagnostics } from './program/std-literals.ts';
import { isMain } from './syntax/declarations/function-roles.ts';
import type { FunctionDeclaration } from './syntax/declarations/functions.ts';
import { writtenPart } from './syntax/expressions/literals/written-parts.ts';
import { topLevelConstant } from './syntax/statements/top-level-constants.ts';
import { bodyOf } from './syntax/tree/index.ts';
import { spanIn } from './syntax/tree/positions.ts';

/** The evaluator of each runner's programs, made once, so every checker of them is asked alike. */
const evaluators = new WeakMap<SideProgramRunner, ConstantEvaluatorOf>();

/**
 * The checker of `program`, made as `options` say the first time it is asked for: a constant's
 * call run by the program's side runner (§5.1, `Program.sideRunner`). The one way an app asks for
 * one (.dependency-cruiser.mjs), so every app checks a program alike, whoever asks first.
 */
export function checkerOf(
  program: Program,
  options: Omit<CheckProgramOptions, 'evaluatorOf'> = {},
): Checker {
  const runner = program.sideRunner;
  return checkProgram(program, {
    ...options,
    ...(runner === undefined
      ? {}
      : { evaluatorOf: memo(evaluators, runner, () => constantEvaluatorOf(runner)) }),
  });
}

export interface ModuleDiagnostics {
  readonly source: SourceText;
  /** Sorted by position; a related location may stand in another module. */
  readonly diagnostics: readonly Diagnostic<Span, ModuleId>[];
}

const diagnosed = new WeakMap<Program, ReadonlyMap<ModuleId, ModuleDiagnostics>>();
const diagnosedModules = new WeakMap<Program, Map<ModuleId, ModuleDiagnostics>>();

/**
 * Every module's diagnostics from every phase, in load order. A module the toolchain ships is
 * checked whole once, by its own tests (stdlib/std-modules.test.ts), rather than by every compile:
 * a compile reports in it what checking the program's own modules reached, the bodies they use,
 * unless the program names it as a root, as `ista check` on a std source does (project/).
 */
export function diagnose(program: Program): ReadonlyMap<ModuleId, ModuleDiagnostics> {
  return memo(
    diagnosed,
    program,
    () => new Map([...program.modules.keys()].map((id) => [id, diagnoseModule(program, id)])),
  );
}

/**
 * Every module's diagnostics as a release build reports them (§17.3): the warning at each use of a
 * function marked `@BlocksRelease` an error, so nothing is built; the checker's own stay the same in
 * every mode.
 */
export function diagnoseForRelease(program: Program): ReadonlyMap<ModuleId, ModuleDiagnostics> {
  return new Map(
    [...diagnose(program)].map(([id, { source, diagnostics }]) => [
      id,
      { source, diagnostics: diagnostics.map(refusedInRelease) },
    ]),
  );
}

function refusedInRelease(diagnostic: Diagnostic<Span, ModuleId>): Diagnostic<Span, ModuleId> {
  const [, , blocksRelease] = checkerDiagnostics.warnedFunction.argumentsOf(diagnostic) ?? [];
  return blocksRelease === true ? { ...diagnostic, severity: 'error' } : diagnostic;
}

/** One module's diagnostics from every phase, in their order (`compareDiagnostics`); an editor asks per document. */
export function diagnoseModule(program: Program, id: ModuleId): ModuleDiagnostics {
  const modules = memo(diagnosedModules, program, () => new Map<ModuleId, ModuleDiagnostics>());
  return memo(modules, id, () => {
    const { tree, diagnostics } = programModule(program, id);
    return {
      source: tree.source,
      diagnostics: [
        ...tree.diagnostics,
        ...literalDiagnostics(tree, program.stdLiterals),
        ...diagnostics,
        ...bindProgram(program).diagnosticsOf(id),
        ...checkedDiagnosticsOf(program, id),
        ...program.constantChecks.flatMap((check) =>
          check.module === id ? check.check(constantReadingOf(program, id, check.constant)) : [],
        ),
      ].sort(compareDiagnostics),
    };
  });
}

/**
 * The checker's diagnostics of module `id`: all of them for one checked whole, else what checking
 * the modules checked whole reached in it.
 */
function checkedDiagnosticsOf(program: Program, id: ModuleId) {
  const checker = checkerOf(program);
  if (checkedWhole(program, id)) {
    return checker.diagnosticsOf(id);
  }
  const whole = [...program.modules.keys()].filter((module) => checkedWhole(program, module));
  return checker.diagnosticsReachedIn(id, whole);
}

/** Whether a compile checks module `id` whole: any but a std module the program names no root (`diagnose`). */
function checkedWhole(program: Program, id: ModuleId): boolean {
  return !programModule(program, id).isStd || program.roots.includes(id);
}

/**
 * What `ista fmt` and an editor's formatting hand the formatter, which can't ask the checker, for
 * module `id`: how each bare `any` groups its names (§8.3) and how each condition is spelled
 * canonically (decision 23), where their names resolved, and the alias replacements. Every spelling
 * decision refers to the original syntax nodes, so comment placement and formatting share one tree.
 */
export function formattingOf(program: Program, id: ModuleId) {
  const written = {
    bindings: bindProgram(program),
    tree: programModule(program, id).tree,
    module: id,
  };
  return {
    anyGroupings: anyGroupingsIn(written),
    conditions: canonicalConditionsIn(written),
    replacements: aliasReplacementsOf(checkerOf(program), id),
    module: id,
  };
}

/** A program compiled for running, or why it couldn't be. */
type Compilation =
  | {
      readonly kind: 'compiled';
      readonly definition: Definition;
      /** Whether the entry declares `live async fn main()` (§17.1), which only a run needs. */
      readonly hasMain: boolean;
      /** Its interface, when asked to describe it (`ista build --interface`). */
      readonly described?: DescribedBuild;
    }
  /** Some module has errors; `diagnose` lists them. */
  | { readonly kind: 'failed' }
  /** Each of `names` names no function a host may start (§17.3). */
  | { readonly kind: 'unstartable'; readonly names: readonly UnnamedStart[] }
  /** Each of `clashes` is a key of starts of several functions, which no host tells apart. */
  | { readonly kind: 'clashingStarts'; readonly clashes: readonly StartClash[] }
  /** Each of `names` names no top-level constant of the program's own modules. */
  | { readonly kind: 'unconstant'; readonly names: readonly string[] };

/**
 * A compiled program's interface: the build's side program writing its exported values' leaves,
 * which only a run can give; and the interface, given each leaf's JSON text that run wrote (none
 * without leaves).
 */
export interface DescribedBuild {
  readonly leaves: DescribedModule['leaves'];
  readonly interfaceOf: (
    written: readonly string[] | undefined,
  ) => ReturnType<DescribedModule['interfaceOf']>;
}

/** What a build asks of a compilation beyond a whole program's `main` (`compileProgram`). */
export interface BuildRequest {
  /** Only the starts these name (`startsNamed`, `ista build --start`), `main` only if named. */
  readonly starts?: readonly string[] | undefined;
  /** Its interface described, these top-level constants exported (`ista build --interface`). */
  readonly describe?: { readonly constants: readonly string[] } | undefined;
  /** Built for release: a use of a function marked `@BlocksRelease` refuses it (§17.3). */
  readonly release?: boolean | undefined;
}

const compiled = new WeakMap<Program, Map<string, Compilation>>();

/**
 * The Definition that runs `entry`'s `main`, when the program has no errors (§17.1), as a release
 * build counts them when `build` says (`diagnoseForRelease`); with `starts`, of only the starts
 * those name, so a program a host only starts by name needs no `main`; with `describe`, its
 * interface described too, each function its exported constants hold kept as a start.
 */
export function compileProgram(
  program: Program,
  entry: ModuleId,
  build: BuildRequest = {},
): Compilation {
  const { starts, describe, release = false } = build;
  const byRoots = memo(compiled, program, () => new Map<string, Compilation>());
  return memo(byRoots, JSON.stringify([entry, starts ?? null, describe ?? null, release]), () =>
    compile(program, entry, build),
  );
}

function compile(program: Program, entry: ModuleId, build: BuildRequest): Compilation {
  const { starts, describe, release = false } = build;
  if (hasErrors(release ? diagnoseForRelease(program) : diagnose(program))) {
    return { kind: 'failed' };
  }
  // A build needs no `main`: a host starts it by key, and only `ista run` starts `main` (§17.3).
  const main = mainOf(program, entry);
  const hasMain = main !== undefined;
  const names = starts === undefined ? undefined : { entry, written: starts };
  if (describe !== undefined) {
    return compiledDescribed(program, { main, names, constants: describe.constants }, hasMain);
  }
  const { definition, unnamed, clashes } = lowerStarts(checkerOf(program), main, { names });
  return (
    refusedStarts({ unnamed, clashes }) ?? {
      kind: 'compiled',
      definition: optimize(definition),
      hasMain,
    }
  );
}

/** Why a build's starts can't be listed: names naming none, then keys naming several. */
function refusedStarts({
  unnamed,
  clashes,
}: Pick<ReturnType<typeof lowerStarts>, 'unnamed' | 'clashes'>): Compilation | undefined {
  if (unnamed.length > 0) {
    return { kind: 'unstartable', names: unnamed };
  }
  return clashes.length > 0 ? { kind: 'clashingStarts', clashes } : undefined;
}

/** `program` compiled from `roots` with its interface described (`compileProgram`). */
function compiledDescribed(program: Program, roots: DescribedRoots, hasMain: boolean): Compilation {
  const lowered = describeProgram(checkerOf(program), roots);
  const refused = refusedStarts(lowered);
  if (refused !== undefined) {
    return refused;
  }
  if (lowered.unnamedConstants.length > 0) {
    return { kind: 'unconstant', names: lowered.unnamedConstants };
  }
  const definition = optimize(lowered.definition);
  const { leaves, interfaceOf } = lowered.describedAt(definition);
  return {
    kind: 'compiled',
    definition,
    hasMain,
    described: {
      leaves: leaves && {
        ...leaves,
        program: { ...leaves.program, definition: optimize(leaves.program.definition) },
      },
      interfaceOf: (written) => interfaceOf({ packages: program.packages, written }),
    },
  };
}

/** A program's tests compiled for running (§18), or why they couldn't be. */
type TestCompilation =
  | { readonly kind: 'compiled'; readonly definition: Definition }
  /** Some module has errors; `diagnose` lists them. */
  | { readonly kind: 'failed' }
  /** No module of the program's own declares a `@Suite` function. */
  | { readonly kind: 'noTests' };

const compiledTests = new WeakMap<Program, TestCompilation>();

/** The Definition that runs every `@Suite` function of `program`'s own modules (§18). */
export function compileTests(program: Program): TestCompilation {
  return memo(compiledTests, program, () => {
    if (hasErrors(diagnose(program))) {
      return { kind: 'failed' };
    }
    const checker = checkerOf(program);
    const suites = suitesOf(program, checker);
    return suites.length === 0
      ? { kind: 'noTests' }
      : { kind: 'compiled', definition: optimize(lowerTests(checker, suites)) };
  });
}

/** Every `@Suite` function of `program`'s own modules (§18), with its title. */
export function suitesOf(program: Program, checker: Checker): readonly Suite[] {
  return [...program.modules].flatMap(([id, { tree, isStd }]) =>
    isStd
      ? []
      : tree.root.items.flatMap((item) => {
          const title =
            item.kind === 'FunctionDeclaration'
              ? checker.annotations.suiteTitleOf(id, item)
              : undefined;
          return item.kind === 'FunctionDeclaration' && title !== undefined
            ? [{ title, declaration: item }]
            : [];
        }),
  );
}

/**
 * The top-level constant `name` of module `module` as plain data, with where each part of it is
 * written and what the module imports: what a constant check (program/constant-checks.ts) and an
 * app reading a constant, such as a package's manifest, see.
 */
export function constantReadingOf(
  program: Program,
  module: ModuleId,
  name: string,
): ConstantReading {
  const { tree, directiveTargets } = programModule(program, module);
  const imports = [...directiveTargets].map(([directive, target]) => ({
    target,
    span: spanIn(tree, directive.path.span),
  }));
  const start = { start: 0, end: 0 };
  const declared = topLevelConstant(tree, name);
  if (declared === undefined) {
    return { value: { kind: 'undeclared' }, imports, start };
  }
  const checker = checkerOf(program);
  const form = checker.constantNamed(module, declared.name)?.form;
  if (form === undefined) {
    return { value: { kind: 'uncomputed' }, imports, start };
  }
  const spanOf = (path: DataPath) =>
    spanIn(tree, writtenPart(declared.declaration.initializer, path).span);
  return { value: { kind: 'computed', data: dataOf(form, checker), spanOf }, imports, start };
}

/** Whether any of `modules` has an error. */
function hasErrors(modules: ReadonlyMap<ModuleId, ModuleDiagnostics>): boolean {
  return [...modules.values()].some(({ diagnostics }) => diagnostics.some(isError));
}

/** The `live async fn main()` that `entry` declares (§17.1). */
export function mainOf(program: Program, entry: ModuleId): FunctionDeclaration | undefined {
  const entity = bindProgram(program).exportsOf(entry).get(entryFunction);
  const { tree } = programModule(program, entry);
  return entity?.kind === 'functions'
    ? entity.overloads.find((overload) =>
        isMain(overload, (declaration) => bodyOf(tree, declaration)),
      )
    : undefined;
}
