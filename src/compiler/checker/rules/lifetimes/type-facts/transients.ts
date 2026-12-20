/**
 * The program's transients (§7.1) as static lifetimes sees them, each the global its cell is, and
 * which of them an async call's future holds (analysis/calls/given.ts, §16).
 *
 * - **A future holds the cells active around its execution.** A transient's cell is shared by
 *   every call nested in the outermost call of its function, and an execution keeps the cells
 *   visible where it started. So a future holds a transient when its call is made inside a call of
 *   the transient's function (the function making it may be run from there), or when its callee may
 *   call that function: both read off one reach per function, closed over the calls its code makes
 *   (call-graph/edges.ts).
 * - **Code calling what it can't see** may run what the program hands such code
 *   (call-graph/edges.ts `handedOn`), and what that reaches: no function only ever called by name.
 *   Code names only functions of the modules it sees, at any depth, so only those seeing a
 *   function's module are asked.
 * - **Only a transient its program may load counts.** Code runs only beside the modules some
 *   module seeing it also sees (its program's entry, at any depth), so a transient of a module no
 *   module loads beside the future's is never active around it, whatever it is handed: a module
 *   checks alike alone and in a project of unrelated ones (test/corpus-isolation.sweep.test.ts).
 * - **What can't be placed holds everything.** A nested function or a constant may run inside any
 *   call; a transient declared outside a function's own code (in a lambda, a local function or a
 *   field default) belongs to no function the graph knows. Each of these counts as holding, or being
 *   held by, every future.
 * - Binding lists each module's transients, whatever body the function they lead stands in, so
 *   finding them reads no tree and checks only the bodies declaring one, for its type: as every pass
 *   of the field loops around it declares it, joined. One whose cell reaches no disposable can close
 *   no cycle the rule rejects, so it is left out.
 */

import { sameItems, sameMembers } from '../../../../../foundation/structures/equality.ts';
import { closedSets } from '../../../../../foundation/structures/graphs/closed-sets.ts';
import { nodesReachedFrom } from '../../../../../foundation/structures/graphs/reachable.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { bodyHolding } from '../../../contexts/passes/holding-body.ts';
import { modulesSeenFrom } from '../../../resolution/choosing/argument-homes.ts';
import type { Type } from '../../../types/type/index.ts';
import type { CallsMade } from '../call-graph/edges.ts';
import { type Input, sameInput } from '../input.ts';

/** A transient as a global, and the function whose own code declares it, if one does. */
interface DeclaredTransient {
  readonly input: Input;
  readonly declaring: FunctionDeclaration | undefined;
}

/** What a function's calls reach: the functions, itself among them, or code it can't see. */
type Reached =
  | { readonly kind: 'function'; readonly function: FunctionDeclaration }
  | { readonly kind: 'unseen' };

const unseenCode: Reached = { kind: 'unseen' };

/** What a call of each function reaches, at any depth: the functions it may run, and unseen code. */
function callsReached(
  checker: CheckerContext,
  callsOf: (caller: FunctionDeclaration) => CallsMade,
): (caller: FunctionDeclaration) => readonly Reached[] {
  const { identityOf } = checker.typeKeys;
  return closedSets<CheckerNote, FunctionDeclaration, FunctionDeclaration, Reached>(
    checker.entries,
    {
      name: 'lifetime calls reached',
      identityOf,
      own: (caller) => [
        { kind: 'function', function: caller },
        ...(callsOf(caller).unseen ? [unseenCode] : []),
      ],
      edgesOf: (caller) => callsOf(caller).callees,
      targetOf: (callee) => callee,
      through: (_caller, _callee, items) => items,
      keyOf: (item) => (item.kind === 'unseen' ? 'unseen' : String(identityOf(item.function))),
    },
  );
}

/** Which transients a future holds (the banner). */
export function transientReach(
  checker: CheckerContext,
  {
    reachesDisposable,
    callsOf,
    handedIn,
  }: {
    readonly reachesDisposable: (type: Type) => boolean;
    readonly callsOf: (caller: FunctionDeclaration) => CallsMade;
    /**
     * What `module`'s code hands to code that may run it unseen (call-graph/edges.ts `handedOn`).
     */
    readonly handedIn: (module: ModuleId) => readonly FunctionDeclaration[];
  },
): {
  /**
   * The transients a future holds, its call made by `running`'s code to `callees`; every one
   * where either is unknown.
   */
  readonly heldByFuture: (
    running: FunctionDeclaration | undefined,
    callees: readonly FunctionDeclaration[] | undefined,
  ) => readonly Input[];
} {
  const declared = checker.entries.table({
    name: 'lifetime transients',
    compute: (module: ModuleId) => transientsIn(checker, module, reachesDisposable),
    equal: sameItems(
      (first: DeclaredTransient, second: DeclaredTransient) =>
        first.declaring === second.declaring && sameInput(first.input, second.input),
    ),
  });
  const reached = callsReached(checker, callsOf);
  /** The functions a call of `from` may run where it calls what it names. */
  const runs = (from: FunctionDeclaration) =>
    reached(from).flatMap((item) => (item.kind === 'function' ? [item.function] : []));
  const runsNamed = (from: FunctionDeclaration, to: FunctionDeclaration) =>
    reached(from).some((item) => item.kind === 'function' && item.function === to);
  const { seen, loadedBeside } = moduleLoads(checker);
  const runsUnseen = unseenRuns(checker, { handedIn, runs, seen });
  /** Whether a call of `from` may run `to`. */
  const mayRun = (from: FunctionDeclaration, to: FunctionDeclaration) =>
    runsNamed(from, to) || (reached(from).some((item) => item.kind === 'unseen') && runsUnseen(to));
  return {
    heldByFuture: (running, callees) =>
      loadedWith(running).flatMap((module) =>
        declared
          .get(module)
          .filter(
            ({ declaring }) =>
              running === undefined ||
              callees === undefined ||
              declaring === undefined ||
              mayRun(declaring, running) ||
              callees.some((callee) => mayRun(callee, declaring)),
          )
          .map(({ input }) => input),
      ),
  };

  /** The modules whose transients may be active where `running`'s code runs; every one unknown. */
  function loadedWith(running: FunctionDeclaration | undefined): readonly ModuleId[] {
    return running === undefined
      ? checker.inputs.modules()
      : [...loadedBeside(checker.moduleOf(running))];
  }
}

/** What each function's calls reach, closed over the calls its code makes (`Reached`). */
function callsReached(
  checker: CheckerContext,
  callsOf: (caller: FunctionDeclaration) => CallsMade,
): (from: FunctionDeclaration) => readonly Reached[] {
  const { identityOf } = checker.typeKeys;
  return closedSets<CheckerNote, FunctionDeclaration, FunctionDeclaration, Reached>(
    checker.entries,
    {
      name: 'lifetime calls reached',
      identityOf,
      own: (caller) => [
        { kind: 'function', function: caller },
        ...(callsOf(caller).unseen ? [unseenCode] : []),
      ],
      edgesOf: (caller) => callsOf(caller).callees,
      targetOf: (callee) => callee,
      through: (_caller, _callee, items) => items,
      keyOf: (item) => (item.kind === 'unseen' ? 'unseen' : String(identityOf(item.function))),
    },
  );
}

/**
 * Which modules each module sees, at any depth, itself included (`seen`), and which a program
 * loading a module may load beside it: those every module seeing it sees (`loadedBeside`).
 */
function moduleLoads(checker: CheckerContext): {
  readonly seen: (module: ModuleId) => ReadonlySet<ModuleId>;
  readonly loadedBeside: (module: ModuleId) => ReadonlySet<ModuleId>;
} {
  const seen = checker.entries.table({
    name: 'lifetime modules seen',
    compute: (module: ModuleId): ReadonlySet<ModuleId> =>
      nodesReachedFrom([module], (each: ModuleId) => modulesSeenFrom(checker, each)),
    equal: sameMembers,
  });
  const loadedBeside = checker.entries.table({
    name: 'lifetime modules loaded beside',
    compute: (module: ModuleId): ReadonlySet<ModuleId> =>
      new Set(
        checker.inputs
          .modules()
          .filter((each) => seen.get(each).has(module))
          .flatMap((each) => [...seen.get(each)]),
      ),
    equal: sameMembers,
  });
  return {
    seen: (module) => seen.get(module),
    loadedBeside: (module) => loadedBeside.get(module),
  };
}

/**
 * Whether code nobody sees may run a function: one of what some module seeing its module hands on
 * (`handedIn`) runs it, at any depth (`runs`), read off one set per module (the banner).
 */
function unseenRuns(
  checker: CheckerContext,
  {
    handedIn,
    runs,
    seen,
  }: {
    readonly handedIn: (module: ModuleId) => readonly FunctionDeclaration[];
    readonly runs: (from: FunctionDeclaration) => readonly FunctionDeclaration[];
    readonly seen: (module: ModuleId) => ReadonlySet<ModuleId>;
  },
): (to: FunctionDeclaration) => boolean {
  const run = checker.entries.table({
    name: 'lifetime functions run unseen',
    compute: (module: ModuleId): ReadonlySet<FunctionDeclaration> =>
      new Set(handedIn(module).flatMap(runs)),
    equal: sameMembers,
  });
  // Only a module seeing `to`'s, at any depth, may hand on what runs it: asking no other spares
  // reading every std function's code for a user's (25-46s against 3s on data-rule.test.ts).
  return (to) => {
    const home = checker.moduleOf(to);
    return checker.inputs
      .modules()
      .some((module) => seen(module).has(home) && run.get(module).has(to));
  };
}

/** The transients `module` declares whose cells `reachesDisposable` says may reach a disposable. */
function transientsIn(
  checker: CheckerContext,
  module: ModuleId,
  reachesDisposable: (type: Type) => boolean,
): readonly DeclaredTransient[] {
  return checker.bindings.transientsOf(module).flatMap((entity): readonly DeclaredTransient[] => {
    const { name } = entity;
    const written = bodyHolding(checker, module, name)?.declaredTypeOf(name);
    const type = written === undefined ? undefined : checker.cellOf(written);
    if (type === undefined || !reachesDisposable(type)) {
      return [];
    }
    const functions = checker.inputs
      .holdersOf(module, name)
      .filter((holder) => holder.kind === 'FunctionDeclaration' || holder.kind === 'Lambda');
    const [only] = functions;
    const declaring =
      functions.length === 1 && only?.kind === 'FunctionDeclaration' ? only : undefined;
    return [{ input: { kind: 'global', entity, type }, declaring }];
  });
}
