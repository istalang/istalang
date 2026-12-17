/**
 * The program's transients (§7.1) as static lifetimes sees them, each the global its cell is, and
 * which of them an async call's future holds (analysis/calls/given.ts, §16).
 *
 * - **A future holds the cells active around its execution.** A transient's cell is shared by
 *   every call nested in the outermost call of its function, and an execution keeps the cells
 *   visible where it started. So a future holds a transient when its call is made inside a call of
 *   the transient's function (the function making it may be run from there), or when its callee may
 *   call that function: both read off one reach per function, closed over the calls its code makes
 *   (call-graph.ts).
 * - **What can't be placed holds everything.** Code calling what it can't see may run any function;
 *   a nested function or a constant may run inside any call; a transient declared outside a
 *   function's own code (in a lambda, a local function or a field default) belongs to no function
 *   the graph knows. Each of these counts as holding, or being held by, every future.
 * - Binding lists each module's transients, whatever body the function they lead stands in, so
 *   finding them reads no tree and checks only the bodies declaring one, for its type: as every pass
 *   of the field loops around it declares it, joined. One whose cell reaches no disposable can close
 *   no cycle the rule rejects, so it is left out.
 */

import { sameItems } from '../../../../../foundation/structures/equality.ts';
import { closedSets } from '../../../../../foundation/structures/graphs/closed-sets.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { bodyHolding } from '../../../contexts/passes/holding-body.ts';
import type { Type } from '../../../types/type/index.ts';
import type { CallsMade } from '../call-graph.ts';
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

/** Which transients a future holds (the banner). */
export function transientReach(
  checker: CheckerContext,
  {
    reachesDisposable,
    callsOf,
  }: {
    readonly reachesDisposable: (type: Type) => boolean;
    readonly callsOf: (caller: FunctionDeclaration) => CallsMade;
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
  const { identityOf } = checker.typeKeys;
  const declared = checker.entries.table({
    name: 'lifetime transients',
    compute: (module: ModuleId) => transientsIn(checker, module, reachesDisposable),
    equal: sameItems(
      (first: DeclaredTransient, second: DeclaredTransient) =>
        first.declaring === second.declaring && sameInput(first.input, second.input),
    ),
  });
  const reached = closedSets<CheckerNote, FunctionDeclaration, FunctionDeclaration, Reached>(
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
  /** Whether a call of `from` may run `to`. */
  const mayRun = (from: FunctionDeclaration, to: FunctionDeclaration) =>
    reached(from).some((item) => item.kind === 'unseen' || item.function === to);
  return {
    heldByFuture: (running, callees) =>
      checker.inputs.modules().flatMap((module) =>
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
