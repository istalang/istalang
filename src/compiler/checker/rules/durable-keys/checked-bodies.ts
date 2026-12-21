/**
 * The checked body a nested function is checked in, which its type is read from to key it (index.ts):
 * an annotation is checked on its own, a field's default with the defaults of the fields it is
 * among (§5.2), and anything else with the outermost declaration holding it.
 */

import type { ModuleId } from '../../../program/module-ids.ts';
import { fieldsFunctionOf } from '../../../syntax/declarations/field-defaults.ts';
import type { DeclaredField } from '../../../syntax/declarations/fields.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import { fieldPlaceAmong, isKeyed, type Keyed, type Nested } from './keyed-nodes.ts';

/** What finding a nested function's checked body reads of a checked program. */
type BodyReading = Pick<
  CheckerContext,
  'inputs' | 'bodyOf' | 'defaultsOf' | 'constantBodyOf' | 'annotations' | 'contextConstants'
>;

/**
 * The checked body `nested` is checked in: the innermost annotation's holding it, else its
 * outermost caller's: a function's body or defaults, a constant's initializer, or the defaults of
 * the fields a field's default is among.
 */
export function bodyHolding(
  checker: BodyReading,
  module: ModuleId,
  nested: Nested,
): CheckedBody | undefined {
  const holders = checker.inputs.holdersOf(module, nested);
  const annotation = holders.find((holder) => holder.kind === 'Annotation');
  if (annotation?.kind === 'Annotation') {
    return checker.annotations.bodyOf(module, annotation);
  }
  const tree = checker.inputs.treeOf(module);
  const root = holders.findLast((holder): holder is Keyed => isKeyed(tree, holder));
  switch (root?.kind) {
    case 'VariableDeclaration':
      return checker.constantBodyOf(root);
    case 'ContextConstantDeclaration':
      return checker.contextConstants.bodyOf(root);
    case 'DeclaredField':
      return fieldDefaults(checker, module, root);
    case 'FunctionDeclaration': {
      const inDefault = holders.some(
        (holder) => holder.kind === 'Parameter' && root.parameters.some((each) => each === holder),
      );
      return inDefault ? checker.defaultsOf(root) : checker.bodyOf(root);
    }
    default:
      return undefined;
  }
}

/** The checked defaults of the fields `field` is among (§5.2). */
function fieldDefaults(
  checker: BodyReading,
  module: ModuleId,
  field: DeclaredField,
): CheckedBody | undefined {
  const { owner, variant } = fieldPlaceAmong(checker.inputs.holdersOf(module, field)) ?? {};
  const fields =
    owner?.kind === 'EnumDeclaration'
      ? variant && fieldsFunctionOf(owner, variant)
      : owner && fieldsFunctionOf(owner);
  return fields === undefined ? undefined : checker.defaultsOf(fields);
}
