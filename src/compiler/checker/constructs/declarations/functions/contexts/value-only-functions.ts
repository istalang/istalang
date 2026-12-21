/**
 * Local functions named only as values (§6.1, "Inferring"): a local `fn` writing no clause that no
 * call names but in its own body infers a context of its own, as a module's function does, so
 * where it is passed its value carries that context, which fits an expected function type giving
 * each field it holds (§6.4). A local function called directly leaves what its calls need to the
 * function around it instead: a call through its name, a value's, fills no context, so that
 * function's context is what provides them.
 *
 * It is read off the syntax and the names it binds, before its body is checked: a local function
 * is used only after it, in the block holding it (§6.4), so the calls naming it stand there. Only
 * a function's body holds one, its passes recording each context it infers
 * (contexts/body/context-records.ts); a constant's value or a parameter's default holds none.
 */

import type { ModuleId } from '../../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import { nodesUnder } from '../../../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { functionBodyOn } from '../../../../contexts/passes/holding-body.ts';

/** Whether `declaration`, of `module`, is a local function inferring a context of its own. */
export function infersOwnContext(
  checker: Pick<CheckerContext, 'inputs' | 'bindings'>,
  module: ModuleId,
  declaration: FunctionDeclaration,
): boolean {
  const { inputs } = checker;
  if (!declaration.isLocal || declaration.using !== undefined) {
    return false;
  }
  // From the declaration out to its item: the block holding it next.
  const holders = inputs.holdersOf(module, declaration);
  const [, block] = holders;
  if (block === undefined || functionBodyOn(holders) === undefined) {
    return false;
  }
  const tree = inputs.treeOf(module);
  const ownBody = inputs.bodyOf(module, declaration);
  const own = new Set(ownBody === undefined ? [] : nodesUnder(tree, ownBody));
  return !nodesUnder(tree, block).some((node) => {
    if (node.kind !== 'Call' || own.has(node) || node.callee.kind !== 'Identifier') {
      return false;
    }
    const entity = checker.bindings.entityOf(module, node.callee);
    return entity?.kind === 'variable' && entity.owner === declaration;
  });
}
