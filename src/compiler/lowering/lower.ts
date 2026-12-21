/**
 * Lowering's entry: a checked program, compiled into a Definition (docs/arch/definition.md).
 *
 * Lowering starts from `main`, or from a test program's suites (§18), and compiles every entry it
 * reaches, through a worklist (tables/tables.ts), each by its kind's row of the kind table
 * (entry-kinds.ts), and the runtime's loop serving jobs once it reaches `delegate` (§14), as the
 * program's job server. Lowering runs only on a program the checker accepted, so it reports
 * nothing; anything it can't lower is a bug in an earlier phase and throws.
 *
 * An entry only the std decides is taken over from a program over the same std lowered before
 * (tables/std/std-lowering.ts), kept per process unless a caller passes the kept entries to read.
 * Which entry is lowered next is the caller's to choose too (`LoweringOptions.order`).
 *
 * A build describing its interface (`ista build --interface`, proposal 26 §7) lowers through here
 * too (`describeProgram`): the constants it exports walked before the starts are listed, so each
 * function they hold is listed as a start whatever the build names; then the interface described
 * (synthesized/boundary/program-interface/); and the build's side program writing every exported
 * value's leaves, lowered apart, so the module described holds none of it.
 *
 * A side program (`lowerSideProgram`, synthesized/side-calls.ts) is lowered here too, as every program is: the
 * closed calls a build runs, each a start of its own, in a Definition beside the program's.
 */

import { heldHostExterns } from '../../definition/analysis/host-externs.ts';
import type { SideProgram } from '../../definition/runs/side-programs.ts';
import type { FunctionId } from '../../definition/table-ids.ts';
import type { Definition } from '../../definition/tables/index.ts';
import { languageModules } from '../../foundation/language/well-known/index.ts';
import { testingFunctions } from '../../foundation/language/well-known/testing.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { Checker } from '../checker/check.ts';
import type { FunctionInstance } from '../checker/surface/calls/witness-closing/index.ts';
import { qualifiedNameOf } from '../checker/surface/qualified-names.ts';
import type { PackageIdentity } from '../program/program.ts';
import type { FunctionDeclaration } from '../syntax/declarations/functions.ts';
import { runtimeFunctionsOf } from './calls/runtime-functions.ts';
import type { Lowering } from './context.ts';
import { entryKinds, loweredEntry } from './entry-kinds.ts';
import {
  assembledInterface,
  type InterfaceOutcome,
} from './synthesized/boundary/program-interface/assemble.ts';
import { leavesIn } from './synthesized/boundary/program-interface/constant-export.ts';
import { leavesRequest } from './synthesized/boundary/program-interface/constant-leaves.ts';
import {
  describedInterface,
  exportedConstants,
  exportedJsonsOf,
} from './synthesized/boundary/program-interface/description.ts';
import { declarationLocation } from './synthesized/boundary/program-interface/locations.ts';
import {
  type StartClash,
  type StartNames,
  startsNamed,
  type UnnamedStart,
} from './synthesized/boundary/starts/start-names.ts';
import {
  listStart,
  type Startable,
  startableOf,
  startables,
} from './synthesized/boundary/starts/starts.ts';
import { listSideCalls, type SideRequest } from './synthesized/side-calls.ts';
import type { PendingOrder } from './tables/function-table.ts';
import { rootInstance } from './tables/instances/index.ts';
import { type StdLowering, stdLoweringOf } from './tables/std/std-lowering.ts';
import { DefinitionTables, declarationListed, type ListedStart } from './tables/tables.ts';

/**
 * What a caller may choose of a lowering: the std lowering to take entries over from, the
 * process's by default; the order entries are lowered in, which a Definition never shows; and
 * whether instances fold (tables/folding/), which only a test comparing the two builds turns off.
 */
export interface LoweringOptions {
  readonly std?: StdLowering;
  readonly order?: PendingOrder;
  readonly fold?: boolean;
}

/**
 * The tables of `checker`'s program, a test build's functions' slots `rebindable` (§18), taking over
 * the entries `std` kept for the build.
 */
function tablesOf(
  checker: Checker,
  rebindable: boolean,
  { std = stdLoweringOf(checker.program), order, fold = true }: LoweringOptions,
): DefinitionTables {
  const kept = std.of({ rebindable });
  return new DefinitionTables(checker, {
    rebindable,
    identities: entryKinds,
    kept,
    fold,
    ...(order === undefined ? {} : { order }),
  });
}

/**
 * The Definition of everything the starts `names` names reach (`ista build --start`,
 * start-names.ts), `main`, where the program has one, among them only if named, or of every start
 * and `main` with no names; with those of `names` naming none, and the starts whose keys clash.
 */
export function lowerStarts(
  checker: Checker,
  main: FunctionDeclaration | undefined,
  { names, ...options }: LoweringOptions & { readonly names?: StartNames | undefined } = {},
): Pick<LoweredProgram<undefined>, 'definition' | 'unnamed' | 'clashes'> {
  return lowerProgram(checker, { main, names }, options, preparingNothing);
}

/** The functions a program's lowering starts from: `main`, and the starts `names` names. */
interface ProgramRoots {
  readonly main: FunctionDeclaration | undefined;
  /** Every start of a whole build when undefined. */
  readonly names: StartNames | undefined;
}

/** A program's lowering, its Definition and what it listed, with what `prepare` gave. */
interface LoweredProgram<Prepared> {
  readonly definition: Definition;
  /** Those of the start names naming none. */
  readonly unnamed: readonly UnnamedStart[];
  readonly clashes: readonly StartClash[];
  /** The starts listed, in their order. */
  readonly listed: readonly Startable[];
  readonly prepared: Prepared;
}

/**
 * What a caller adds to a program's lowering before it lists the starts: more starts to list,
 * whatever `names` names, and what it keeps of the lowering.
 */
type Preparing<Prepared> = (lowering: Lowering) => {
  readonly starts: readonly Startable[];
  readonly prepared: Prepared;
};

/**
 * A program's lowering, of every start or only those `roots` names, with what `prepare` adds:
 * `main`, where the program has one, among the starts only if named.
 */
function lowerProgram<Prepared>(
  checker: Checker,
  { main, names }: ProgramRoots,
  options: LoweringOptions,
  prepare: Preparing<Prepared>,
): LoweredProgram<Prepared> {
  const tables = tablesOf(checker, false, options);
  const lowering = { checker, tables };
  const mainStart =
    main === undefined
      ? undefined
      : startableOf(lowering, { kind: 'instance', instance: rootInstance(checker, main) });
  if (main !== undefined && mainStart === undefined) {
    unreachable("'main' can't be started; the checker should have said why.");
  }
  const every = startables(lowering);
  const named = names?.written.map((text) => ({
    text,
    ...startsNamed(lowering, { entry: names.entry, every }, text),
  }));
  const { starts, prepared } = prepare(lowering);
  const wanted = [
    ...(named === undefined ? every : named.flatMap(({ startables: each }) => each)),
    ...starts,
  ];
  const mainKey =
    mainStart !== undefined && wanted.some(({ key }) => key === mainStart.key)
      ? mainStart.key
      : undefined;
  const jobServer = lowerFromStarts(lowering, wanted);
  const definition = tables.finish({
    kind: 'program',
    ...(mainKey === undefined ? {} : { main: mainKey }),
    ...(jobServer === undefined ? {} : { jobServer }),
  });
  const unnamed = (named ?? []).flatMap(({ text, startables: each, reasons }) =>
    each.length === 0 ? [{ text, reasons }] : [],
  );
  const listed = tables.listedStarts();
  return {
    definition,
    unnamed,
    clashes: clashesIn(checker, listed),
    listed: listed.flatMap(({ started }) => startableListed(lowering, started)),
    prepared,
  };
}

/** Nothing added to a program's lowering. */
const preparingNothing: Preparing<undefined> = () => ({ starts: [], prepared: undefined });

/** What a function's start listed as `started` is to a host; none for the leaves'. */
function startableListed(
  lowering: Lowering,
  started: ListedStart['started'],
): readonly Startable[] {
  return started.kind === 'start'
    ? [
        startableOf(lowering, started.target) ??
          unreachable('A start was listed for what no host can start.'),
      ]
    : [];
}

/** The keys of `listed` naming starts of different declarations. */
function clashesIn(checker: Checker, listed: readonly ListedStart[]): readonly StartClash[] {
  const byKey = Map.groupBy(listed, ({ row }) => row.key);
  return [...byKey].flatMap(([key, each]) => {
    const declarations = new Set(each.map(({ started }) => declarationListed(started)));
    return declarations.size < 2
      ? []
      : [
          {
            key,
            functions: [...declarations].map((declaration) =>
              qualifiedNameOf(checker, declaration),
            ),
          },
        ];
  });
}

/** What a program's interface asks of it: its roots, and the constants exported by name. */
export interface DescribedRoots extends ProgramRoots {
  /** By qualified name or name alone (`exportedConstants`). */
  readonly constants: readonly string[];
}

/** A program lowered with its interface still to describe (`describeProgram`). */
export interface DescribedProgram {
  readonly definition: Definition;
  /** Those of the start names naming none. */
  readonly unnamed: readonly UnnamedStart[];
  readonly clashes: readonly StartClash[];
  /** Those of the constant names naming none. */
  readonly unnamedConstants: readonly string[];
  /**
   * The interface of the module `optimized` is, the optimized `definition`, whose host externs it
   * lists: the one input every extern listed and every start's reach reads.
   */
  readonly describedAt: (optimized: Definition) => DescribedModule;
}

/** A module's interface: the build's side program writing its exported values' leaves, then the interface. */
export interface DescribedModule {
  /** The side program writing the leaves, and where it stands; none without leaves. */
  readonly leaves: { readonly program: SideProgram; readonly location: string } | undefined;
  /** The interface, given what only the build has: its packages and each leaf's JSON text. */
  readonly interfaceOf: (built: {
    readonly packages: ReadonlyMap<string, PackageIdentity>;
    readonly written: readonly string[] | undefined;
  }) => InterfaceOutcome;
}

/**
 * The Definition `lowerStarts` gives, with the top-level constants `roots.constants` names
 * exported: each function they hold is listed as a start; its interface described once the module
 * is optimized.
 */
export function describeProgram(
  checker: Checker,
  roots: DescribedRoots,
  options: LoweringOptions = {},
): DescribedProgram {
  const lowered = lowerProgram(checker, roots, options, (pass) => {
    const exported = exportedConstants(pass, roots.constants);
    const starts = exported.functions.flatMap((target) => {
      const startable = startableOf(pass, target);
      return startable === undefined ? [] : [startable];
    });
    return { starts, prepared: { lowering: pass, exported } };
  });
  const { lowering, exported } = lowered.prepared;
  const describedAt = (optimized: Definition): DescribedModule => {
    const held = heldHostExterns(optimized);
    const described = describedInterface(lowering, { listed: lowered.listed, held, exported });
    const leaves = exportedJsonsOf(described).flatMap(leavesIn);
    const { anchor } = described;
    return {
      leaves:
        anchor === undefined || leaves.length === 0
          ? undefined
          : {
              program: lowerSideProgram(checker, leavesRequest(lowering, anchor, leaves), options),
              location: declarationLocation(lowering, anchor),
            },
      interfaceOf: (built) =>
        assembledInterface(described, { ...built, definition: optimized, leaves }),
    };
  };
  return {
    definition: lowered.definition,
    unnamed: lowered.unnamed,
    clashes: lowered.clashes,
    unnamedConstants: exported.unnamed,
    describedAt,
  };
}

/** The side program running `request`'s calls (synthesized/side-calls.ts), each a start of its own. */
function lowerSideProgram(
  checker: Checker,
  request: SideRequest,
  options: LoweringOptions = {},
): SideProgram {
  const { definition, listed } = lowerApart(checker, options, (apart) =>
    listSideCalls(apart, request),
  );
  return { definition, keys: listed };
}

/**
 * The Definition of everything `instance` reaches, apart from the program and listing no start:
 * the code a constant's call runs at build time, lowered while the program is still checked
 * (orm-foundations design §2).
 */
export function lowerInstance(
  checker: Checker,
  instance: FunctionInstance,
  options: LoweringOptions = {},
): Definition {
  return lowerApart(checker, options, ({ tables }) => {
    tables.index({ kind: 'instance', instance });
  }).definition;
}

/**
 * A program lowered apart from the one a build starts, what `list` asks for and what it reaches:
 * a side program's calls (`lowerSideProgram`), or a constant's call (`lowerInstance`).
 */
function lowerApart<Listed>(
  checker: Checker,
  options: LoweringOptions,
  list: (lowering: { readonly checker: Checker; readonly tables: DefinitionTables }) => Listed,
): { readonly definition: Definition; readonly listed: Listed } {
  const tables = tablesOf(checker, false, options);
  const listed = list({ checker, tables });
  lowerReached(checker, tables);
  return { definition: tables.finish({ kind: 'program' }), listed };
}

/** A `@Suite` function (§18), with the title its annotation gives. */
export interface Suite {
  readonly title: string;
  readonly declaration: FunctionDeclaration;
}

/**
 * The Definition of a program's tests (§18): everything its `suites` and the testing module's
 * listing and running of their tests reach, which every test's instance starts from, and the
 * starts a whole build lists, so code under test reads a function's key (`runtime.keyOf`) as the
 * build a host runs gives it.
 */
export function lowerTests(
  checker: Checker,
  suites: readonly Suite[],
  options: LoweringOptions = {},
): Definition {
  const tables = tablesOf(checker, true, options);
  const lowering = { checker, tables };
  const indexOf = (declaration: FunctionDeclaration) =>
    tables.index({ kind: 'instance', instance: rootInstance(checker, declaration) });
  const runner = (name: string) =>
    checker.languageFunctions(languageModules.testing, name)[0] ??
    unreachable(`The testing module declares no '${name}'.`);
  const purpose = {
    kind: 'tests',
    list: indexOf(runner(testingFunctions.list)),
    run: indexOf(runner(testingFunctions.run)),
    suites: suites.map(({ title, declaration }) => ({ title, function: indexOf(declaration) })),
  } as const;
  lowerFromStarts(lowering, startables(lowering));
  return tables.finish(purpose);
}

/**
 * Lists `starts`, then lowers everything reached from them and from what was asked for before: the
 * one way every build lowers, so a rule of what a build starts holds in each; the job server's
 * index (`lowerReached`).
 */
function lowerFromStarts(
  lowering: { readonly checker: Checker; readonly tables: DefinitionTables },
  starts: readonly Startable[],
): FunctionId | undefined {
  for (const startable of starts) {
    listStart(lowering, startable);
  }
  return lowerReached(lowering.checker, lowering.tables);
}

/**
 * Lowers every entry referenced so far, and every entry those reference; the index of the job
 * server, which lowering asks for as it reaches an instance of `delegate`.
 */
function lowerReached(checker: Checker, tables: DefinitionTables): FunctionId | undefined {
  const runtime = runtimeFunctionsOf(checker);
  const server =
    runtime === undefined
      ? undefined
      : ({ kind: 'instance', instance: rootInstance(checker, runtime.jobServer) } as const);
  tables.lowerReached((entry) => {
    const delegates = entry.kind === 'instance' && entry.instance.declaration === runtime?.delegate;
    if (delegates && server !== undefined) {
      tables.index(server);
    }
    return loweredEntry({ checker, tables }, entry);
  });
  return server === undefined ? undefined : tables.numbered(server);
}
