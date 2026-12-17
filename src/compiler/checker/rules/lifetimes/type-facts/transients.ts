/**
 * The program's transients (§7.1) as static lifetimes sees them: each the global its cell is, with
 * the function whose code declares it. A transient's cell is reached only by its declaring
 * function's executions, so an async call's future holds the transients its call may reach: those
 * of its callee and of every function the callee may call (analysis/calls/given.ts, §16). Code that
 * calls what it can't see, a function value or a requirement no instance names a witness of yet,
 * may run any function, so it may reach every transient. Binding
 * lists each module's, whatever body the function they lead stands in, so finding them reads no
 * tree and checks only the bodies declaring one, for its type: as every pass of the field loops
 * around it declares it, joined. One whose cell reaches no disposable can close no cycle the rule
 * rejects, so it is left out.
 */

import { sameItems } from '../../../../../foundation/structures/equality.ts';
import { closedSets } from '../../../../../foundation/structures/graphs/closed-sets.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { bodyHolding } from '../../../contexts/passes/holding-body.ts';
import type { FlowFunction } from '../../../surface/flow/flow-ir.ts';
import type { Type } from '../../../types/type/index.ts';
import { codeFlowsOf } from '../../flow/function-code.ts';
import { type Input, inputKey, sameInput } from '../input.ts';
import { type DispatchRules, witnessesOf } from '../summaries/dispatch.ts';

/** A transient as a global, and the function whose code declares it. */
interface DeclaredTransient {
  readonly input: Input;
  readonly declaring: FunctionDeclaration | undefined;
}

/** The program's transients, and those a call of a function may reach (the banner). */
export function transientReach(
  checker: CheckerContext,
  {
    reachesDisposable,
    calleesOf,
  }: {
    readonly reachesDisposable: (type: Type) => boolean;
    /** The functions with code `caller`'s code may call. */
    readonly calleesOf: (caller: FunctionDeclaration) => readonly FunctionDeclaration[];
  },
): {
  readonly every: () => readonly Input[];
  readonly reachedBy: (callee: FunctionDeclaration) => readonly Input[];
} {
  const declared = checker.entries.table({
    name: 'lifetime transients',
    compute: (module: ModuleId) => transientsIn(checker, module, reachesDisposable),
    equal: sameItems(
      (first: DeclaredTransient, second: DeclaredTransient) =>
        first.declaring === second.declaring && sameInput(first.input, second.input),
    ),
  });
  const every = () =>
    checker.inputs.modules().flatMap((module) => declared.get(module).map(({ input }) => input));
  const reachedBy = closedSets<CheckerNote, FunctionDeclaration, FunctionDeclaration, Input>(
    checker.entries,
    {
      name: 'lifetime transients reached',
      identityOf: checker.typeKeys.identityOf,
      own: (declaration) =>
        callsUnseen(checker, codeFlowsOf(checker, declaration))
          ? every()
          : declared
              .get(checker.moduleOf(declaration))
              .flatMap(({ input, declaring }) => (declaring === declaration ? [input] : [])),
      edgesOf: calleesOf,
      targetOf: (callee) => callee,
      through: (_caller, _callee, inputs) => inputs,
      keyOf: inputKey,
      equal: sameInput,
    },
  );
  return { every, reachedBy };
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
    const declaring = checker.inputs
      .holdersOf(module, name)
      .find((holder): holder is FunctionDeclaration => holder.kind === 'FunctionDeclaration');
    return [{ input: { kind: 'global', entity, type }, declaring }];
  });
}

/**
 * Whether `flows`, a function's, its nested functions' among them, call code they can't see: a
 * function value, or a requirement no instance names a witness of yet.
 */
function callsUnseen(rules: DispatchRules, flows: readonly FlowFunction[]): boolean {
  return flows.some(({ blocks }) =>
    blocks.some(({ operations }) =>
      operations.some((operation) => {
        switch (operation.op) {
          case 'callValue':
            return true;
          case 'call':
            return (
              operation.call.kind === 'requirement' &&
              witnessesOf(rules, operation.call) === undefined
            );
          case 'make':
            return (
              operation.made.kind === 'closure' && callsUnseen(rules, [operation.made.function])
            );
          default:
            return false;
        }
      }),
    ),
  );
}
