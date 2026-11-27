/** Precision is an entry per expression, independent of a field-loop pass’s static type.
 * Following a constant alias records an entry read, so edits propagate across module boundaries
 * even when both spellings round to the same Float. Ordinary stored values have no digits. */
import type { Bindings } from '../../../binder/bindings.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../syntax/expressions/index.ts';
import {
  type NumericSource,
  sameNumberSource,
  signedNumberOf,
} from '../../../syntax/expressions/literals/numbers.ts';
import { wholeBindingName } from '../../../syntax/statements/targets.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { isValueExpression } from '../../surface/body/checked-fit.ts';
import { isPrimitive } from '../../types/type/primitives.ts';
import { nameNodeOf } from '../../types/written/names/named-types.ts';

export function valueProducers(
  entries: CheckerContext['entries'],
  bindings: Bindings,
): CheckerContext['producerOf'] {
  const sources = entries.table<Expression, NumericSource | undefined, ModuleId>({
    name: 'numeric sources',
    compute: sourceAt,
    equal: sameNumberSource,
    cyclic: { standIn: () => undefined },
  });
  function sourceAt(node: Expression, module: ModuleId): NumericSource | undefined {
    const written = signedNumberOf(node);
    if (written !== undefined) {
      return written;
    }
    const name = nameNodeOf(node);
    const entity = name === undefined ? undefined : bindings.entityOf(module, name);
    if (entity?.kind !== 'variable' || entity.owner.kind !== 'VariableDeclaration') {
      return undefined;
    }
    const declaration = entity.owner;
    if (
      declaration.isMutable ||
      declaration.type !== undefined ||
      wholeBindingName(declaration) === undefined
    ) {
      return undefined;
    }
    const owner = bindings.declarationModuleOf(declaration) ?? module;
    return sources.get(unparenthesized(declaration.initializer), owner);
  }
  return (module, node, type) => {
    const pending =
      isPrimitive(type, 'Float') || isPrimitive(type, 'Int') || type.kind === 'variable';
    return {
      type,
      numeric:
        pending && isValueExpression(node) ? sources.get(unparenthesized(node), module) : undefined,
    };
  };
}
