/**
 * The type of a function's hidden `__context` (§6.3, proposal 24): the struct of its context, derived
 * from the parameter the parser added (parser/grammar/declarations/implicit-contexts.ts) wherever it
 * is needed, never stored. It is what the function's `using` clause writes, with `__caller: Caller?`
 * beside its fields where the body reads `__caller` (§6.1), the prelude's `Caller` given here rather
 * than written, since a module may name another `Caller`.
 *
 * A clause naming a type parameter has fields only an instantiation decides, so nothing can be put
 * beside them: such a function reading `__caller` is reported, its context the parameter alone.
 */

import { callerParameter, wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { Parameter } from '../../../../syntax/expressions/closures/parameters.ts';
import { parentOf } from '../../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { bindsCaller } from '../../../surface/declared/parameters.ts';
import { optionalOf } from '../../../types/algebra/index.ts';
import { anonymousStructType } from '../../../types/type/fields/anonymous-structs.ts';
import type { FieldMember, Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { clauseContext } from '../../../types/written/context-clauses.ts';

/** The type of `node`, a function's `__context` (the banner). */
export function contextStructOf(checker: CheckerContext, module: ModuleId, node: Parameter): Type {
  const owner = parentOf(checker.inputs.treeOf(module), node);
  const using = owner !== undefined && 'using' in owner ? owner.using : undefined;
  const written =
    using === undefined
      ? undefined
      : clauseContext({ checker, module }, using, (shape) => checker.resolveType(module, shape));
  const caller: readonly FieldMember[] = bindsCaller(node)
    ? [{ name: callerParameter, type: callerType(checker) }]
    : [];
  if (written === undefined) {
    return anonymousStructType(node, caller);
  }
  if (written.kind !== 'anonymous' || caller.length === 0) {
    if (caller.length > 0 && written.kind !== 'error') {
      checker.report(module, checkerDiagnostics.callerBesideOpenContext(node.span));
    }
    return written;
  }
  return anonymousStructType(node, [...written.fields, ...caller]);
}

/** `Caller?`, the prelude's `Caller` (§6.1). */
function callerType(checker: Pick<CheckerContext, 'wellKnownType' | 'typeRules'>): Type {
  return optionalOf(checker.wellKnownType(wellKnown.caller) ?? errorType, checker.typeRules);
}
