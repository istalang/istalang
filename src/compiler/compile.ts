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

import type { SideProgramRunner } from '../definition/run/side-programs.ts';
import type { Definition } from '../definition/tables/index.ts';
import { rootCopy } from '../foundation/language/names/package-paths.ts';
import type { DataPath } from '../foundation/language/values/constant-data.ts';
import { entryFunction } from '../foundation/language/well-known/index.ts';
import { memo } from '../foundation/structures/memo/index.ts';
import { aliasReplacementsOf } from './alias-rewrites/index.ts';
import { bindProgram } from './binder/bind.ts';
import type { Checker } from './checker/check.ts';
import { dataOf } from './checker/surface/declared/constants/constant-data.ts';
import type { ConstantEvaluatorOf } from './checker/surface/declared/constants/constant-evaluator.ts';
import type { UsedCode } from './checker/surface/used-code.ts';
import { outcomeOf } from './checker/types/type/functions/futures.ts';
import { isPrimitive } from './checker/types/type/primitives.ts';
import { anyGroupingsIn } from './checker/types/written/spellings/any-grouping.ts';
import { canonicalConditionsIn } from './checker/types/written/spellings/canonical-conditions.ts';
import {
  type CheckProgramOptions,
  checkProgram,
} from './checker/wiring/program/program-checking.ts';
import { compiledByUse, diagnosticsUsedIn } from './compiled-by-use.ts';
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
import {
  type ModuleDiagnostics,
  moduleDiagnostics,
  type ProgramDiagnostics,
} from './module-diagnostics.ts';
import { optimize } from './optimizer/index.ts';
import type { ConstantReading } from './program/constant-checks.ts';
import { heldPackages } from './program/held-packages.ts';
import { type ModuleId, packageOfModule } from './program/module-ids.ts';
import { programModule } from './program/modules.ts';
import type { Program } from './program/program.ts';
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

const diagnosed = new WeakMap<Program, ReadonlyMap<ModuleId, ModuleDiagnostics>>();
const diagnosedModules = new WeakMap<Program, Map<ModuleId, ModuleDiagnostics>>();

/**
 * Every module's diagnostics from every phase, in load order. The root package's modules are
 * checked whole, and any the program names as a root, as `ista check` on a std source does
 * (project/). A dependency's or the std's are checked whole by their own package's check or tests
 * (stdlib/std-modules.test.ts): here, only the code the modules checked whole use, by a build's
 * rules, so a mistake in a dependency's code the program never uses doesn't fail a check.
 */
export function diagnose(program: Program): ReadonlyMap<ModuleId, ModuleDiagnostics> {
  return memo(
    diagnosed,
    program,
    () => new Map([...program.modules.keys()].map((id) => [id, diagnoseModule(program, id)])),
  );
}

/** One module's diagnostics from every phase, in their order (`compareDiagnostics`); an editor asks per document. */
export function diagnoseModule(program: Program, id: ModuleId): ModuleDiagnostics {
  const modules = memo(diagnosedModules, program, () => new Map<ModuleId, ModuleDiagnostics>());
  return memo(modules, id, () => {
    const inConstants = constantCheckDiagnostics(program, id);
    if (checkedWhole(program, id)) {
      const checked = checkerOf(program).diagnosticsOf(id);
      return moduleDiagnostics(program, id, [...checked, ...inConstants]);
    }
    const checked = memo(checkedElsewhere, program, () => checkedBeyondWhole(program));
    return checked(id, inConstants);
  });
}

/** Reports what checking a program's whole modules finds in another, `inConstants` beside it. */
type CheckedElsewhere = (
  id: ModuleId,
  inConstants: ReturnType<typeof constantCheckDiagnostics>,
) => ModuleDiagnostics;

const checkedElsewhere = new WeakMap<Program, CheckedElsewhere>();

/**
 * What the modules `program` checks whole use of the others. With no dependency, those are the
 * std's, no item of which is checked by rule, so what checking the whole ones reached is all there
 * is, found again after an edit only where the edit changed something. Rejected: following what they
 * use there too, which walks the whole program again on every edit, a fifth of the editor sweeps.
 */
function checkedBeyondWhole(program: Program): CheckedElsewhere {
  const checker = checkerOf(program);
  const whole = [...program.modules].filter(([id]) => checkedWhole(program, id));
  const others = [...program.modules].filter(([id]) => !checkedWhole(program, id));
  if (others.every(([, { isStd }]) => isStd)) {
    const from = whole.map(([id]) => id);
    return (id, inConstants) =>
      moduleDiagnostics(program, id, [...checker.diagnosticsReachedIn(id, from), ...inConstants]);
  }
  const used = checker.usedCode();
  used.useReachable(
    ...whole.flatMap(([, { tree }]) => tree.root.items.filter((item) => item.kind !== 'Invalid')),
  );
  const checked = used.diagnostics();
  return (id, inConstants) => diagnosticsUsedIn(program, id, { used, checked, inConstants });
}

/** Whether a check checks module `id` whole: the root package's own, and any the program names a root. */
function checkedWhole(program: Program, id: ModuleId): boolean {
  return packageOfModule(id) === rootCopy || program.roots.includes(id);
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

/**
 * A program compiled for running, or why it couldn't be, with the diagnostics of the code it uses,
 * by module: what a compile reports, and all it checks.
 */
type Compilation = { readonly diagnostics: ProgramDiagnostics } & Compiled;

/** A program's `main`, as whoever starts it needs to know it. */
export interface ProgramMain {
  /** Whether it takes the program's arguments, an `Array<String>`. */
  readonly takesArguments: boolean;
  /** Whether its outcome is a value to show: any but `Unit`'s. */
  readonly givesValue: boolean;
}

type Compiled =
  | {
      readonly kind: 'compiled';
      readonly definition: Definition;
      /** The entry's `live async fn main` (§17.1), where it declares one, which only a run needs. */
      readonly main: ProgramMain | undefined;
      /** Its interface, when asked to describe it (`ista build --interface`). */
      readonly described?: DescribedBuild;
    }
  /** Code it uses has errors. */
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
 * The Definition that runs `entry`'s `main`, when the code it uses has no errors (§17.1), as a
 * release build counts them when `build` says (`asInRelease`): code no start reaches, whoever
 * wrote it, is `ista check`'s and the editor's to report (checker/surface/used-code.ts); with `starts`, of only the starts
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
  return byUse(program, build.release === true, (used) =>
    compiledUsing(program, entry, build, used),
  );
}

/** What `lower` makes of `program`, given the code it uses (compiled-by-use.ts). */
function byUse<Made extends { readonly kind: string }>(
  program: Program,
  release: boolean,
  lower: (used: UsedCode) => Made,
) {
  const used = checkerOf(program).usedCode();
  const constantDiagnosticsOf = (id: ModuleId) => constantCheckDiagnostics(program, id);
  return compiledByUse(
    program,
    { used, release, constantDiagnosticsOf, checkedWhole: () => diagnose(program) },
    () => lower(used),
  );
}

/** What the app's checks of module `id`'s constants report. */
function constantCheckDiagnostics(program: Program, id: ModuleId) {
  return program.constantChecks.flatMap((check) =>
    check.module === id ? check.check(constantReadingOf(program, id, check.constant)) : [],
  );
}

function compiledUsing(
  program: Program,
  entry: ModuleId,
  { starts, describe }: BuildRequest,
  used: UsedCode,
): Compiled {
  // A build needs no `main`: a host starts it by key, and only `ista run` starts `main` (§17.3).
  const main = mainOf(program, entry);
  const names = starts === undefined ? undefined : { entry, written: starts };
  if (describe !== undefined) {
    const roots = { main, names, constants: describe.constants };
    return compiledDescribed(program, roots, used);
  }
  const { definition, unnamed, clashes } = lowerStarts(checkerOf(program), main, {
    names,
    used,
  });
  return (
    refusedStarts({ unnamed, clashes }) ?? {
      kind: 'compiled',
      definition: optimize(definition),
      main: programMain(program, main),
    }
  );
}

function programMain(
  program: Program,
  main: FunctionDeclaration | undefined,
): ProgramMain | undefined {
  if (main === undefined) {
    return undefined;
  }
  const checker = checkerOf(program);
  return {
    takesArguments: main.parameters.length > 0,
    givesValue: !isPrimitive(outcomeOf(checker, checker.resultOf(main)), 'Unit'),
  };
}

/** Why a build's starts can't be listed: names naming none, then keys naming several. */
function refusedStarts({
  unnamed,
  clashes,
}: Pick<ReturnType<typeof lowerStarts>, 'unnamed' | 'clashes'>): Compiled | undefined {
  if (unnamed.length > 0) {
    return { kind: 'unstartable', names: unnamed };
  }
  return clashes.length > 0 ? { kind: 'clashingStarts', clashes } : undefined;
}

/** `program` compiled from `roots` with its interface described (`compileProgram`). */
function compiledDescribed(program: Program, roots: DescribedRoots, used: UsedCode): Compiled {
  const lowered = describeProgram(checkerOf(program), roots, { used });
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
    main: programMain(program, roots.main),
    described: {
      leaves: leaves && {
        ...leaves,
        program: { ...leaves.program, definition: optimize(leaves.program.definition) },
      },
      interfaceOf: (written) => interfaceOf({ packages: heldPackages(program), written }),
    },
  };
}

/** A program's tests compiled for running (§18), or why they couldn't be. */
type TestCompilation = { readonly diagnostics: ProgramDiagnostics } & CompiledTests;

type CompiledTests =
  | { readonly kind: 'compiled'; readonly definition: Definition }
  /** Code they use has errors. */
  | { readonly kind: 'failed' }
  /** No module of the program's own declares a `@Suite` function. */
  | { readonly kind: 'noTests' };

const compiledTests = new WeakMap<Program, TestCompilation>();

/**
 * The Definition that runs every `@Suite` function of `program`'s own modules (§18). A test module
 * is used whole: it holds nothing but its tests, and a mistake in one may hide that it is a suite.
 */
export function compileTests(program: Program): TestCompilation {
  return memo(compiledTests, program, () =>
    byUse(program, false, (used): CompiledTests => {
      useTestModules(program, used);
      const checker = checkerOf(program);
      const suites = suitesOf(program, checker);
      return suites.length === 0
        ? { kind: 'noTests' }
        : { kind: 'compiled', definition: optimize(lowerTests(checker, suites, { used })) };
    }),
  );
}

function useTestModules(program: Program, used: UsedCode): void {
  const items = [...program.modules.values()].flatMap(({ tree, isTest }) =>
    isTest === true ? tree.root.items : [],
  );
  for (const item of items) {
    if (item.kind !== 'Invalid') {
      used.use(item);
    }
  }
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

/** The `live async fn main` that `entry` declares (§17.1). */
export function mainOf(program: Program, entry: ModuleId): FunctionDeclaration | undefined {
  const entity = bindProgram(program).exportsOf(entry).get(entryFunction);
  const { tree } = programModule(program, entry);
  return entity?.kind === 'functions'
    ? entity.overloads.find((overload) =>
        isMain(overload, (declaration) => bodyOf(tree, declaration)),
      )
    : undefined;
}
