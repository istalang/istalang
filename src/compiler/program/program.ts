/**
 * A program: the modules reachable from its roots, each parsed and with its imports resolved
 * (§13.1). This is the loading core's entry, and it declares the one seam loading depends on.
 *
 * - A `ModuleLoader` turns the string in an import into that module: its identity, which is its
 *   canonical name, its label, and a way to read its text. Whoever runs the compiler passes in its
 *   loaders (files on disk, the std modules, an editor's open documents, a database), so the core
 *   does no I/O and imposes no path syntax; each loader owns the syntax it accepts.
 * - Finding a module and reading it are separate on purpose. Many imports name one module, and
 *   ambiguity is decided from identities alone, so the core reads a module only when it loads it,
 *   once per build, and builds its SourceText itself; no loader has to cache or invalidate.
 * - A module's id is its canonical path (module-ids.ts). Two paths that name the same module
 *   (`'./a'` from one file, `'../a'` from another) must yield the same id: that is how the core
 *   loads each module once and follows cycles. What a Program answers of a module is in modules.ts.
 * - The core keeps the one rule of the language about paths: a path names exactly one module. When
 *   no loader finds one, or several do, the import is a diagnostic on its string and is left out of
 *   `imports`. Loading is total over whatever loaders return; a `read` that throws (the system
 *   refusing a file) propagates to the app, which reports it.
 * - A Program is immutable. Building one with the previous snapshot reuses each tree whose text is
 *   unchanged, by identity, and parses an edited module keeping the nodes of every segment the edit
 *   left alike (parser/incremental/reuse.ts). Everything derived is memoized on those identities,
 *   so an edit re-derives only what it touched, and no cache is invalidated by hand. A std module's
 *   tree is reused by every program of the process holding its text (`stdTrees`).
 * - Loading, meaning scanning, parsing and resolving, belongs here: discovering a module's imports
 *   needs its tree. The coordinator (compile.ts) takes over from a Program.
 */

import type { SideProgramRunner } from '../../definition/run/side-programs.ts';
import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
import { noMounts, type PackageMounts } from '../../foundation/language/names/import-paths.ts';
import type { CopyPath } from '../../foundation/language/names/package-paths.ts';
import type { LanguageModule } from '../../foundation/language/well-known/index.ts';
import { createSourceText, type SourceText } from '../../foundation/text/source-text.ts';
import { parse, scan } from '../parser/parse.ts';
import {
  isModuleDirective,
  type ModuleDirective,
} from '../syntax/declarations/module-directives.ts';
import type { StringLiteral } from '../syntax/expressions/literals/literals.ts';
import type { SyntaxTree } from '../syntax/tree/index.ts';
import { type AnchoredSpan, diagnosticIn } from '../syntax/tree/positions.ts';
import type { ConstantCheck } from './constant-checks.ts';
import { programDiagnostics } from './diagnostics.ts';
import { isStdModuleId, type ModuleId } from './module-ids.ts';
import type { StdLiterals } from './std-literals.ts';

/** A module a loader found, not yet read. */
export interface LocatedModule {
  /**
   * The module's identity and canonical name, which compiled code qualifies its declarations with
   * (§13.1), such as `/pkg/purchase/approve` or `/std/time`. Unlike the label it never depends on
   * where the toolchain runs, so a compiled program's identity doesn't.
   */
  readonly id: ModuleId;
  /** How diagnostics name the module, such as its path from the working directory. */
  readonly label: string;
  /** Whether the module is a test module (§18): a file ending in `.test.ista`. */
  readonly isTest?: boolean;
  /**
   * The module's text. The core calls it once, when it loads the module; if it throws, so does the
   * build.
   */
  readonly read: () => string;
}

/** The module an import's path names, as written in `importer`; `undefined` when it names none. */
export type ModuleLoader = (path: string, importer: ModuleId) => LocatedModule | undefined;

export interface ProgramModule {
  readonly id: ModuleId;
  /**
   * Whether the toolchain ships the module (§19.2), as its `/std` id says: its externs are the
   * runtime's, not a host's.
   */
  readonly isStd: boolean;
  /** Whether the module is a test module (`LocatedModule.isTest`). */
  readonly isTest: boolean;
  readonly tree: SyntaxTree;
  /** The target of each import or re-export that resolves to one module. */
  readonly directiveTargets: ReadonlyMap<ModuleDirective, ModuleId>;
  /** Problems loading this module's imports; the tree carries the syntax diagnostics. */
  readonly diagnostics: readonly Diagnostic[];
}

export interface Program {
  readonly stdLiterals: StdLiterals;
  readonly roots: readonly ModuleId[];
  /**
   * The std modules the language refers to (foundation/language/well-known/index.ts), as the app
   * supplied them.
   */
  readonly roles: Readonly<Partial<Record<LanguageModule, ModuleId>>>;
  /** Every module reachable from the roots, in load order. */
  readonly modules: ReadonlyMap<ModuleId, ProgramModule>;
  /** The app's checks of its modules' constants (constant-checks.ts). */
  readonly constantChecks: readonly ConstantCheck[];
  /**
   * The modules an app reads as data, without running code, as a package's manifest and its lock
   * are: their constants call no function (§13.2).
   */
  readonly dataModules: ReadonlySet<ModuleId>;
  /**
   * What runs the code a build runs as it compiles (definition/run/side-programs.ts): a
   * constant's call (§5.1), the interface's leaves; none for an app that runs nothing, whose
   * constants' calls are reported as needing one.
   */
  readonly sideRunner: SideProgramRunner | undefined;
  /** The mounts of each package copy the program holds, which its loaders resolved imports by. */
  readonly mounts: PackageMounts;
  /**
   * The package each package copy is a copy of, by copy path (`/lib/forms`), which tells two copies
   * of one package apart where a message names both.
   */
  readonly packages: ReadonlyMap<CopyPath, PackageIdentity>;
}

/** A package, as its manifest names it: `github.com/owner/forms`, `1.7.0`. */
export interface PackageIdentity {
  readonly name: string;
  readonly version: string;
}

export interface ProgramOptions {
  readonly stdLiterals: StdLiterals;
  /** The modules to start from, located by the app that names them. */
  readonly roots: readonly LocatedModule[];
  /**
   * Every loader is asked for every path; a path two of them answer with different modules is
   * ambiguous (§13.1). When two answer with the same module, the first answer is used, so a loader
   * that should win, such as an editor's open documents, goes first.
   */
  readonly loaders: readonly ModuleLoader[];
  /**
   * The std modules referenced by language constructs, loaded as roots under their assigned
   * identities.
   */
  readonly roles?: Readonly<Partial<Record<LanguageModule, LocatedModule>>>;
  /** Checks of modules' constants beside the language's own, reported with each module's. */
  readonly constantChecks?: readonly ConstantCheck[];
  /** The modules the app reads as data (`Program.dataModules`), none by default. */
  readonly dataModules?: readonly ModuleId[];
  /** What runs the code the build runs as it compiles (`Program.sideRunner`); none by default. */
  readonly sideRunner?: SideProgramRunner | undefined;
  /** The mounts its packages' manifests give (module-ids.ts), none by default. */
  readonly mounts?: PackageMounts;
  /** The package each package copy is a copy of, none by default. */
  readonly packages?: ReadonlyMap<CopyPath, PackageIdentity>;
}

/**
 * Each std module's tree as last built, which any program holding that text takes: a process builds
 * several with nothing between them (a manifest's, a lockfile's, the project's own), each holding
 * the std, whose text is the toolchain's. It holds one tree per std module.
 */
const stdTrees = new Map<ModuleId, SyntaxTree>();

/** Loads the modules reachable from the roots, reusing what an edit left alike of `previous`. */
export function buildProgram(options: ProgramOptions, previous?: Program): Program {
  const modules = new Map<ModuleId, ProgramModule>();
  const roles = Object.entries(options.roles ?? {});
  const queue = [...options.roots, ...roles.map(([, module]) => module)];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const { id, label, read, isTest = false } = next;
    if (!modules.has(id)) {
      const source = createSourceText(label, read());
      const before = previous?.modules.get(id)?.tree;
      const tree =
        reusableTree(before, source) ??
        reusableTree(stdTrees.get(id), source) ??
        parse(source, scan(source), before);
      if (isStdModuleId(id)) {
        stdTrees.set(id, tree);
      }
      const { directiveTargets, diagnostics, found } = resolveImports(tree, id, options.loaders);
      modules.set(id, {
        id,
        isStd: isStdModuleId(id),
        isTest,
        tree,
        directiveTargets,
        diagnostics,
      });
      queue.push(...found);
    }
  }
  return {
    roots: [...new Set(options.roots.map(({ id }) => id))],
    stdLiterals: options.stdLiterals,
    roles: Object.fromEntries(roles.map(([role, { id }]) => [role, id])),
    modules,
    constantChecks: options.constantChecks ?? [],
    dataModules: new Set(options.dataModules),
    sideRunner: options.sideRunner,
    mounts: options.mounts ?? noMounts,
    packages: options.packages ?? new Map(),
  };
}

function reusableTree(tree: SyntaxTree | undefined, source: SourceText): SyntaxTree | undefined {
  const unchanged = tree?.source.text === source.text && tree.source.path === source.path;
  return unchanged ? tree : undefined;
}

interface ResolvedImports extends Pick<ProgramModule, 'directiveTargets' | 'diagnostics'> {
  /** The modules the imports named, to load next. */
  readonly found: readonly LocatedModule[];
}

function resolveImports(
  tree: SyntaxTree,
  importer: ModuleId,
  loaders: readonly ModuleLoader[],
): ResolvedImports {
  const directiveTargets = new Map<ModuleDirective, ModuleId>();
  const diagnostics: Diagnostic[] = [];
  const found: LocatedModule[] = [];
  for (const item of tree.root.items) {
    if (isModuleDirective(item)) {
      const located = locateImport(item.path, importer, loaders);
      if ('code' in located) {
        diagnostics.push(diagnosticIn(tree, located));
      } else {
        directiveTargets.set(item, located.id);
        found.push(located);
      }
    }
  }
  return { directiveTargets, diagnostics, found };
}

/** The one module a path names, or the diagnostic explaining why it names none or several. */
function locateImport(
  { span, value }: StringLiteral,
  importer: ModuleId,
  loaders: readonly ModuleLoader[],
): LocatedModule | Diagnostic<AnchoredSpan> {
  const answers = loaders.flatMap((load) => load(value, importer) ?? []);
  const distinct = answers.filter(
    (answer, index) => answers.findIndex(({ id }) => id === answer.id) === index,
  );
  const [only, ...others] = distinct;
  if (only === undefined) {
    return programDiagnostics.unresolvedImport(span, value);
  }
  if (others.length > 0) {
    const labels = distinct.map(({ label }) => label);
    return programDiagnostics.ambiguousImport(span, value, labels);
  }
  return only;
}
