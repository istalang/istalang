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
 * A build describing its interface lowers through here too
 * (synthesized/boundary/program-interface/described-program.ts), as a side program does
 * (synthesized/side-programs/side-lowering.ts): each over the tables (`tablesOf`) and the worklist
 * (`lowerReached`) every lowering shares.
 */

import type { FunctionId } from '../../definition/table-ids.ts';
import type { Definition } from '../../definition/tables/index.ts';
import { languageModules } from '../../foundation/language/well-known/index.ts';
import { testingFunctions } from '../../foundation/language/well-known/testing.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { CheckedConstant, Checker } from '../checker/check.ts';
import type { CheckedClean } from '../checker/surface/declared/constants/constant-evaluator.ts';
import { qualifiedNameOf } from '../checker/surface/qualified-names.ts';
import type { ModuleId } from '../program/module-ids.ts';
import type { FunctionDeclaration } from '../syntax/declarations/functions.ts';
import { runtimeFunctionsOf } from './calls/runtime-functions.ts';
import type { Lowering } from './context.ts';
import { type DeclaredTypes, declaredTypesOf, LoweredMistake } from './declared-types.ts';
import { entryKinds, loweredEntry } from './entry-kinds.ts';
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
import type { PendingOrder } from './tables/function-table.ts';
import { type EntryKeys, entryKeysOf } from './tables/instances/entry-keys.ts';
import { ownerInstance, ownerModule, rootInstance } from './tables/instances/index.ts';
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
  /**
   * Where given, whether everything checked so far holds no error, asked before a declaration is
   * named by its key and as each body is read, before it is written: a side program lowered while
   * its program is checked stops at a mistake (`cleanCodeOnly`), as a build, lowering only a program
   * checked clean, never meets one.
   */
  readonly checkedClean?: CheckedClean | undefined;
}

/**
 * The tables of `checker`'s program, a test build's functions' slots `rebindable` (§18), taking over
 * the entries `std` kept for the build.
 */
export function tablesOf(
  checker: Checker,
  rebindable: boolean,
  { std = stdLoweringOf(checker.program), order, fold = true, checkedClean }: LoweringOptions,
): DefinitionTables {
  const kept = std.of({ rebindable });
  return new DefinitionTables(checker, {
    rebindable,
    identities: entryKinds,
    kept,
    fold,
    ...(order === undefined ? {} : { order }),
    ...(checkedClean === undefined ? {} : cleanCodeOnly(checker, checkedClean)),
  });
}

/**
 * What a lowering reads of `checker` and names entries by, giving a declaration's key and a body only
 * once `checkedClean` says everything checked holds no error, and a constant only with its value,
 * else stopping lowering there (`LoweredMistake`), before any of the body reading it is written: a
 * constant with none failed, its own call's failure reported.
 *
 * A key is asked for first, before any body: a call's argument may hold a lambda of a constant
 * declared twice (4005), whose two declarations no key tells apart.
 */
function cleanCodeOnly(
  checker: Checker,
  checkedClean: CheckedClean,
): { readonly declared: DeclaredTypes; readonly keys: EntryKeys } {
  const declared = declaredTypesOf(checker);
  const keys = entryKeysOf(checker);
  const cleanModules = new Map<ModuleId, boolean>();
  const valued = (constant: CheckedConstant | undefined) => {
    if (constant !== undefined && constant.form === undefined) {
      throw new LoweredMistake('A constant lowered code reads has no value.');
    }
    return constant;
  };
  return {
    declared: {
      ...declared,
      bodyOf: (owner) => {
        const body = declared.bodyOf(owner);
        if (!checkedClean(ownerModule(checker, owner), ownerInstance(owner)?.declaration)) {
          throw new LoweredMistake('A body lowered holds a mistake checking reported.');
        }
        return body;
      },
      constantOf: (declaration) => valued(declared.constantOf(declaration)),
      constantNamed: (module, name) => valued(declared.constantNamed(module, name)),
      writtenConstantOf: (declaration) => valued(declared.writtenConstantOf(declaration)),
    },
    keys: {
      ...keys,
      declaration: (declaration) => {
        const module = checker.moduleOf(declaration);
        if (!memo(cleanModules, module, () => checkedClean(module))) {
          throw new LoweredMistake('A declaration named stands in a module holding a mistake.');
        }
        return keys.declaration(declaration);
      },
    },
  };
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
export interface ProgramRoots {
  readonly main: FunctionDeclaration | undefined;
  /** Every start of a whole build when undefined. */
  readonly names: StartNames | undefined;
}

/** A program's lowering, its Definition and what it listed, with what `prepare` gave. */
export interface LoweredProgram<Prepared> {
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
export type Preparing<Prepared> = (lowering: Lowering) => {
  readonly starts: readonly Startable[];
  readonly prepared: Prepared;
};

/**
 * A program's lowering, of every start or only those `roots` names, with what `prepare` adds:
 * `main`, where the program has one, among the starts only if named.
 */
export function lowerProgram<Prepared>(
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
  lowerFromStarts(lowering, wanted);
  const jobServer = lowerReached(checker, tables, (lowerEntry) =>
    tables.lowerFieldDefaults(lowerEntry),
  );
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
 * one way every build lowers, so a rule of what a build starts holds in each.
 */
function lowerFromStarts(
  lowering: { readonly checker: Checker; readonly tables: DefinitionTables },
  starts: readonly Startable[],
): void {
  for (const startable of starts) {
    listStart(lowering, startable);
  }
  lowerReached(lowering.checker, lowering.tables);
}

/**
 * Lowers what `reach` reaches, every entry referenced so far and every entry those reference
 * unless told; the index of the job server, which lowering asks for as it reaches an instance of
 * `delegate`.
 */
export function lowerReached(
  checker: Checker,
  tables: DefinitionTables,
  reach: DefinitionTables['lowerReached'] = (lowerEntry) => tables.lowerReached(lowerEntry),
): FunctionId | undefined {
  const runtime = runtimeFunctionsOf(checker);
  const server =
    runtime === undefined
      ? undefined
      : ({ kind: 'instance', instance: rootInstance(checker, runtime.jobServer) } as const);
  reach((entry) => {
    const delegates = entry.kind === 'instance' && entry.instance.declaration === runtime?.delegate;
    if (delegates && server !== undefined) {
      tables.index(server);
    }
    return loweredEntry({ checker, tables }, entry);
  });
  return server === undefined ? undefined : tables.numbered(server);
}
