/**
 * Lowering's entry: a checked program, compiled into a Definition (docs/arch/definition.md).
 *
 * Lowering starts from `main`, or from a test program's suites (§18), and compiles every entry it
 * reaches, through a worklist (tables/tables.ts), each by its kind's row of the kind table
 * (entry-kinds.ts), and the runtime's loop serving jobs once it reaches `delegate` (§14), as the
 * program's job server. Lowering reads only code the checker accepted, checked beforehand or as
 * lowering names it (checked-reading.ts), so it reports nothing; anything else it can't
 * lower is a bug in an earlier phase and throws.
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
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { Checker } from '../checker/check.ts';
import type { CheckedClean } from '../checker/surface/declared/constants/constant-evaluator.ts';
import { qualifiedNameOf } from '../checker/surface/qualified-names.ts';
import type { UsedCode } from '../checker/surface/used-code.ts';
import type { FunctionDeclaration } from '../syntax/declarations/functions.ts';
import type { SyntaxNode } from '../syntax/tree/index.ts';
import { runtimeFunctionsOf } from './calls/runtime-functions.ts';
import { cleanCodeOnly, unlessMistaken, usedCodeOnly } from './checked-reading.ts';
import type { Lowering } from './context.ts';
import { LoweredMistake } from './declared-types.ts';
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
import { unreadStarts } from './synthesized/boundary/starts/unread-starts.ts';
import { type LoweredEntry, startDeclarationOf } from './tables/entries.ts';
import type { PendingOrder } from './tables/function-table.ts';
import { ownerNode, rootInstance } from './tables/instances/index.ts';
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
  /**
   * Where given, the code this lowering uses, each declaration checked as it is first named
   * (`usedCodeOnly`), as a build lowers one. An entry holding a mistake is left unwritten and the
   * rest lowered, so one build finds every mistake in what it uses; the lowering then stops
   * (`LoweredMistake`) before its tables are finished.
   */
  readonly used?: UsedCode | undefined;
}

/**
 * The tables of `checker`'s program, a test build's functions' slots `rebindable` (§18), taking over
 * the entries `std` kept for the build.
 */
export function tablesOf(
  checker: Checker,
  rebindable: boolean,
  { std = stdLoweringOf(checker.program), order, fold = true, checkedClean, used }: LoweringOptions,
): DefinitionTables {
  const kept = std.of({ rebindable });
  return new DefinitionTables(checker, {
    rebindable,
    identities: entryKinds,
    kept,
    fold,
    ...(order === undefined ? {} : { order }),
    ...(checkedClean === undefined ? {} : cleanCodeOnly(checker, checkedClean)),
    ...(used === undefined ? {} : usedCodeOnly(checker, used)),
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
  const { used } = options;
  const tables = tablesOf(checker, false, options);
  const lowering = { checker, tables };
  if (main !== undefined && names === undefined) {
    used?.use(main);
  }
  const mainStart =
    main === undefined
      ? undefined
      : startableOf(lowering, { kind: 'instance', instance: rootInstance(checker, main) });
  const unread = used === undefined ? new Set() : unreadStarts(checker, names, used);
  const isMistaken = used !== undefined && (names !== undefined || used.holdsMistake());
  if (main !== undefined && mainStart === undefined && !isMistaken && !unread.has(main)) {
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
  lowerFromStarts(lowering, wanted, { used });
  const jobServer = lowerReached(checker, tables, {
    reach: (lowerEntry) => tables.lowerFieldDefaults(lowerEntry),
    used,
  });
  if (unread.size > 0) {
    throw new LoweredMistake("A mistake hides whether something is a start, or a start's key.");
  }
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
 * listing and running of their tests reach, which every test's instance starts from. Of the starts
 * a whole build lists, it lists those the tests reach, so code under test reads the key of any
 * function it holds (`runtime.keyOf`) as the build a host runs gives it; a start no test reaches is
 * code they don't use.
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
  const { used } = options;
  const lowered = new Set<SyntaxNode>();
  const reach: DefinitionTables['lowerReached'] = (lowerEntry) =>
    tables.lowerReached((entry) => {
      const node = codeOfEntry(entry);
      if (node !== undefined) {
        lowered.add(node);
      }
      return lowerEntry(entry);
    });
  lowerReached(checker, tables, { reach, used });
  // Listing a start reaches what reads its arguments and writes its outcome, which may reach others.
  let unlisted = startables(lowering);
  for (let reached = unlisted; reached.length > 0; ) {
    reached = unlisted.filter(({ target }) => lowered.has(startDeclarationOf(target)));
    unlisted = unlisted.filter((each) => !reached.includes(each));
    lowerFromStarts(lowering, reached, { used, reach });
  }
  return tables.finish(purpose);
}

/** The declaration whose code `entry` runs, a lambda's the one holding it; none for one written for no code. */
function codeOfEntry(entry: LoweredEntry): SyntaxNode | undefined {
  switch (entry.kind) {
    case 'instance':
      return entry.instance.declaration;
    case 'nested':
      return ownerNode(entry.nested.owner);
    default:
      return undefined;
  }
}

/**
 * Lists `starts`, then lowers everything reached from them and from what was asked for before: the
 * one way every build lowers, so a rule of what a build starts holds in each.
 */
function lowerFromStarts(
  lowering: { readonly checker: Checker; readonly tables: DefinitionTables },
  starts: readonly Startable[],
  reaching: Reaching,
): void {
  reaching.used?.use(...starts.map(({ target }) => startDeclarationOf(target)));
  for (const startable of starts) {
    listStart(lowering, startable);
  }
  lowerReached(lowering.checker, lowering.tables, reaching);
}

/** How what is reached is lowered. */
interface Reaching {
  /** Every entry referenced so far, and every one those reference, unless told. */
  readonly reach?: DefinitionTables['lowerReached'];
  readonly used?: UsedCode | undefined;
}

/**
 * Lowers what `reach` reaches, every entry referenced so far and every entry those reference
 * unless told; the index of the job server, which lowering asks for as it reaches an instance of
 * `delegate`.
 */
export function lowerReached(
  checker: Checker,
  tables: DefinitionTables,
  { reach = (lowerEntry) => tables.lowerReached(lowerEntry), used }: Reaching = {},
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
    return used === undefined
      ? loweredEntry({ checker, tables }, entry)
      : unlessMistaken(used, () => loweredEntry({ checker, tables }, entry));
  });
  if (used?.holdsMistake() === true) {
    throw new LoweredMistake('Code a build uses holds a mistake.');
  }
  return server === undefined ? undefined : tables.numbered(server);
}
