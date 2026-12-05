/**
 * The compiler's coordinator: from a loaded Program onward, the one module that knows the order of
 * the phases. Loading itself (scanning, parsing, resolving imports) belongs to program/, because
 * finding a module's imports needs its tree. Each phase knows only its own input and output; apps
 * ask this module for results.
 *
 * Results are derived from an immutable Program and memoized on it, so asking twice costs nothing
 * and a new snapshot simply derives afresh. Diagnostics come back for every module, keyed by the
 * module's id, clean ones included, because an editor addresses documents by that id and needs to
 * know which to clear.
 */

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
import { type Checker, checkProgram } from './checker/check.ts';
import { dataOf } from './checker/surface/declared/constant-data.ts';
import type { WrittenIn } from './checker/types/written/names/written-in.ts';
import { anyGroupingsIn } from './checker/types/written/spellings/any-grouping.ts';
import { canonicalConditionsIn } from './checker/types/written/spellings/canonical-conditions.ts';
import { lower, lowerTests, type Suite } from './lowering/lower.ts';
import type { ConstantReading } from './program/constant-checks.ts';
import type { ModuleId } from './program/module-ids.ts';
import { programModule } from './program/modules.ts';
import type { Program } from './program/program.ts';
import { literalDiagnostics } from './program/std-literals.ts';
import { isMain } from './syntax/declarations/function-roles.ts';
import type { FunctionDeclaration } from './syntax/declarations/functions.ts';
import { writtenPart } from './syntax/expressions/literals/written-parts.ts';
import { topLevelConstant } from './syntax/statements/top-level-constants.ts';
import { spanIn } from './syntax/tree/positions.ts';
import type { AnyGroupings } from './syntax/types/any-types.ts';
import type { CanonicalConditions } from './syntax/types/canonical-conditions.ts';

export interface ModuleDiagnostics {
  readonly source: SourceText;
  /** Sorted by position; a related location may stand in another module. */
  readonly diagnostics: readonly Diagnostic<Span, ModuleId>[];
}

const diagnosed = new WeakMap<Program, ReadonlyMap<ModuleId, ModuleDiagnostics>>();
const diagnosedModules = new WeakMap<Program, Map<ModuleId, ModuleDiagnostics>>();

/**
 * Every module's diagnostics from every phase, in load order. A module the toolchain ships is
 * checked once, by its own tests (stdlib/std-modules.test.ts), rather than by every compile: what
 * a program uses of it is still checked, lazily, when lowering reads it.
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
    const { tree, diagnostics, isStd } = programModule(program, id);
    return {
      source: tree.source,
      diagnostics: [
        ...tree.diagnostics,
        ...literalDiagnostics(tree, program.stdLiterals),
        ...diagnostics,
        ...bindProgram(program).diagnosticsOf(id),
        ...(isStd ? [] : checkProgram(program).diagnosticsOf(id)),
        ...program.constantChecks.flatMap((check) =>
          check.module === id ? check.check(constantReadingOf(program, id, check.constant)) : [],
        ),
      ].sort(compareDiagnostics),
    };
  });
}

/**
 * How each bare `any` of module `id` groups its names, where they resolved (§8.3): what `ista fmt`
 * and an editor's formatting hand the formatter, which can't ask the checker.
 */
export function anyGroupingsOf(program: Program, id: ModuleId): AnyGroupings {
  return anyGroupingsIn(writtenInProgram(program, id));
}

/** How each condition of module `id` is spelled canonically, where its names resolved (decision 23). */
function canonicalConditionsOf(program: Program, id: ModuleId): CanonicalConditions {
  return canonicalConditionsIn(writtenInProgram(program, id));
}

/** Where module `id`'s written nodes are read: its tree, and its names as the program binds them. */
function writtenInProgram(program: Program, id: ModuleId): WrittenIn {
  return { bindings: bindProgram(program), tree: programModule(program, id).tree, module: id };
}

/** Every spelling decision refers to the original syntax nodes, so comment placement and formatting share one tree. */
export function formattingOf(program: Program, id: ModuleId) {
  return {
    anyGroupings: anyGroupingsOf(program, id),
    conditions: canonicalConditionsOf(program, id),
    replacements: aliasReplacementsOf(program, id),
    module: id,
  };
}

/** A program compiled for running, or why it couldn't be. */
type Compilation =
  | { readonly kind: 'compiled'; readonly definition: Definition }
  /** Some module has errors; `diagnose` lists them. */
  | { readonly kind: 'failed' }
  /** The entry module declares no `live async fn main()` (§17.1). */
  | { readonly kind: 'noMain' };

const compiled = new WeakMap<Program, Map<ModuleId, Compilation>>();

/** The Definition that runs `entry`'s `main`, when the program has no errors (§17.1). */
export function compileProgram(program: Program, entry: ModuleId): Compilation {
  const byEntry = memo(compiled, program, () => new Map<ModuleId, Compilation>());
  return memo(byEntry, entry, () => compile(program, entry));
}

function compile(program: Program, entry: ModuleId): Compilation {
  if (hasErrors(program)) {
    return { kind: 'failed' };
  }
  const main = mainOf(program, entry);
  if (main === undefined) {
    return { kind: 'noMain' };
  }
  return { kind: 'compiled', definition: lower(checkProgram(program), main) };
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
    if (hasErrors(program)) {
      return { kind: 'failed' };
    }
    const checker = checkProgram(program);
    const suites = suitesOf(program, checker);
    return suites.length === 0
      ? { kind: 'noTests' }
      : { kind: 'compiled', definition: lowerTests(checker, suites) };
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
  const checker = checkProgram(program);
  const form = checker.constantNamed(module, declared.name)?.form;
  if (form === undefined) {
    return { value: { kind: 'uncomputed' }, imports, start };
  }
  const spanOf = (path: DataPath) =>
    spanIn(tree, writtenPart(declared.declaration.initializer, path).span);
  return { value: { kind: 'computed', data: dataOf(form, checker), spanOf }, imports, start };
}

/** Whether any module of `program` has an error. */
function hasErrors(program: Program): boolean {
  return [...diagnose(program).values()].some(({ diagnostics }) => diagnostics.some(isError));
}

/** The `live async fn main()` that `entry` declares (§17.1). */
export function mainOf(program: Program, entry: ModuleId): FunctionDeclaration | undefined {
  const entity = bindProgram(program).exportsOf(entry).get(entryFunction);
  return entity?.kind === 'functions' ? entity.overloads.find(isMain) : undefined;
}
