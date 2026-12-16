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
 * (synthesized/boundary/program-interface/); and the build's own program writing every exported
 * value's leaves, lowered apart, so the module described holds none of it.
 */

import { heldHostExterns } from '../../definition/analysis/reached.ts';
import type { FunctionId } from '../../definition/table-ids.ts';
import type { Definition } from '../../definition/tables/index.ts';
import { languageModules, runtimeModule } from '../../foundation/language/well-known/index.ts';
import { jobFunctions } from '../../foundation/language/well-known/jobs.ts';
import { testingFunctions } from '../../foundation/language/well-known/testing.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { Checker } from '../checker/check.ts';
import { stdModuleId } from '../program/module-ids.ts';
import type { PackageIdentity } from '../program/program.ts';
import type { FunctionDeclaration } from '../syntax/declarations/functions.ts';
import type { Lowering } from './context.ts';
import { entryKinds, loweredEntry } from './entry-kinds.ts';
import {
  assembledInterface,
  type InterfaceOutcome,
} from './synthesized/boundary/program-interface/assemble.ts';
import {
  type ConstantLeaf,
  leavesIn,
} from './synthesized/boundary/program-interface/constant-export.ts';
import {
  constantLeavesKey,
  listConstantLeaves,
} from './synthesized/boundary/program-interface/constant-leaves.ts';
import {
  type DescribedInterface,
  declarationLocation,
  describedInterface,
  exportedConstants,
  exportedJsonsOf,
} from './synthesized/boundary/program-interface/description.ts';
import {
  type StartClash,
  type StartNames,
  startsNamed,
  type UnnamedStart,
} from './synthesized/boundary/start-names.ts';
import {
  listStart,
  type Startable,
  startableOf,
  startables,
} from './synthesized/boundary/starts.ts';
import { startDeclarationOf } from './tables/entries.ts';
import type { PendingOrder } from './tables/function-table.ts';
import { rootInstance } from './tables/instances/index.ts';
import { qualifiedNameOf } from './tables/keys/names.ts';
import { type StdLowering, stdLoweringOf } from './tables/std/std-lowering.ts';
import { DefinitionTables } from './tables/tables.ts';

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
 * The Definition of everything `main` and the program's startable functions reach (§17.3): `main` is
 * started through its start entry, as a host starts any of the others.
 */
export function lower(
  checker: Checker,
  main: FunctionDeclaration,
  options: LoweringOptions = {},
): Definition {
  return lowerProgram(checker, { main, names: undefined }, options, preparingNothing).definition;
}

/**
 * The Definition of everything the starts `names` names reach (`ista build --start`,
 * start-names.ts), `main`, where the program has one, among them only if named, or of every start
 * and `main` with no names; with those of `names` naming none, and the starts whose keys clash.
 */
export function lowerStarts(
  checker: Checker,
  main: FunctionDeclaration | undefined,
  names: StartNames | undefined,
  options: LoweringOptions = {},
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
  const started =
    main === undefined
      ? undefined
      : startableOf(lowering, { kind: 'instance', instance: rootInstance(checker, main) });
  if (main !== undefined && started === undefined) {
    unreachable("'main' can't be started; the checker should have said why.");
  }
  const every = startables(lowering);
  const named = names?.written.map((written) => ({
    text: written.text,
    ...startsNamed(lowering, { entry: names.entry, every }, written),
  }));
  const { starts, prepared } = prepare(lowering);
  const wanted = [
    ...(named === undefined
      ? every
      : inStartOrder(
          every,
          named.flatMap(({ startables: each }) => each),
        )),
    ...starts,
  ];
  const listed = withoutRepeats(wanted);
  const mainKey =
    started !== undefined && listed.some(({ key }) => key === started.key)
      ? listStart(lowering, started)
      : undefined;
  for (const startable of listed) {
    listStart(lowering, startable);
  }
  const jobServer = lowerReached(checker, tables);
  const definition = tables.finish({
    kind: 'program',
    ...(mainKey === undefined ? {} : { main: mainKey }),
    ...(jobServer === undefined ? {} : { jobServer }),
  });
  const unnamed = (named ?? []).flatMap(({ text, startables: each, reasons }) =>
    each.length === 0 ? [{ text, reasons }] : [],
  );
  return { definition, unnamed, clashes: clashesIn(checker, wanted), listed, prepared };
}

/** Nothing added to a program's lowering. */
const preparingNothing: Preparing<undefined> = () => ({ starts: [], prepared: undefined });

/** `named` in the order of `every` start of a whole build, the instances only names give last. */
function inStartOrder(
  every: readonly Startable[],
  named: readonly Startable[],
): readonly Startable[] {
  const order = new Map(every.map(({ key }, index) => [key, index]));
  const at = ({ key }: Startable) => order.get(key) ?? every.length;
  return named.toSorted((first, second) => at(first) - at(second));
}

/** The keys of `wanted` naming starts of different declarations. */
function clashesIn(checker: Checker, wanted: readonly Startable[]): readonly StartClash[] {
  const byKey = Map.groupBy(wanted, ({ key }) => key);
  return [...byKey].flatMap(([key, each]) => {
    const declarations = new Set(each.map(({ target }) => startDeclarationOf(target)));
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

/** `listed` once each, by key, in their first order. */
function withoutRepeats(listed: readonly Startable[]): readonly Startable[] {
  return [...new Map(listed.map((startable) => [startable.key, startable])).values()];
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

/** A module's interface: the build's program writing its exported values' leaves, then the interface. */
export interface DescribedModule {
  /** The leaves' program, started by `key`; none without leaves. */
  readonly leaves:
    | { readonly definition: Definition; readonly key: string; readonly location: string }
    | undefined;
  /** The interface, given what only the build has: its packages and the leaves' run's text. */
  readonly interfaceOf: (built: {
    readonly packages: ReadonlyMap<string, PackageIdentity>;
    readonly written: string | undefined;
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
              definition: lowerConstantLeaves(checker, anchor, leaves, options),
              key: constantLeavesKey,
              location: declarationLocation(lowering, anchor),
            },
      interfaceOf: (built) =>
        assembledInterface(described, { ...built, definition: optimized, held, leaves }),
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

/** The program giving `leaves` (constant-leaves.ts), standing at `anchor`. */
function lowerConstantLeaves(
  checker: Checker,
  anchor: NonNullable<DescribedInterface['anchor']>,
  leaves: readonly ConstantLeaf[],
  options: LoweringOptions,
): Definition {
  const tables = tablesOf(checker, false, options);
  listConstantLeaves({ checker, tables }, anchor, leaves);
  lowerReached(checker, tables);
  return tables.finish({ kind: 'program' });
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
  for (const startable of startables(lowering)) {
    listStart(lowering, startable);
  }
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
  lowerReached(checker, tables);
  return tables.finish(purpose);
}

/**
 * Lowers every entry referenced so far, and every entry those reference; the index of the job
 * server, which lowering asks for as it reaches an instance of `delegate`.
 */
function lowerReached(checker: Checker, tables: DefinitionTables): FunctionId | undefined {
  const jobs = jobDeclarationsOf(checker);
  const server =
    jobs === undefined
      ? undefined
      : ({ kind: 'instance', instance: rootInstance(checker, jobs.server) } as const);
  tables.lowerReached((entry) => {
    const delegates = entry.kind === 'instance' && entry.instance.declaration === jobs?.delegate;
    if (delegates && server !== undefined) {
      tables.index(server);
    }
    return loweredEntry({ checker, tables }, entry);
  });
  return server === undefined ? undefined : tables.numbered(server);
}

/** The runtime module's `delegate` and the job server serving what it queues; none without it. */
function jobDeclarationsOf(
  checker: Checker,
): { readonly delegate: FunctionDeclaration; readonly server: FunctionDeclaration } | undefined {
  const runtime = stdModuleId(runtimeModule);
  if (!checker.program.modules.has(runtime)) {
    return undefined;
  }
  const declared = (name: string): FunctionDeclaration =>
    checker.topLevelFunctions(runtime, name)[0] ??
    unreachable(`The runtime module declares no '${name}'.`);
  return { delegate: declared(jobFunctions.delegate), server: declared(jobFunctions.server) };
}
