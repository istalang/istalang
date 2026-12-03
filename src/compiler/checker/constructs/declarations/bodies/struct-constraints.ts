/**
 * A type match pattern's struct constraints (§8.1): `struct { title: String, [_] is FormNode }`
 * after `is`, resolved where it is written into what it asks of a struct's fields
 * (resolution/type-matches/struct-constraint.ts). A binder's shape is a condition's instead
 * (type-parameters/conditions/resolve.ts); this model goes when type matches read conditions.
 *
 * - A constraint is open: it states the fields its entries name, in name order as every struct's
 *   fields are (§5.2), and what every other field must be (`others`), or nothing.
 * - An entry's rule is exact (`title: String`, after aliases) or the constraints a field's type
 *   meets (`meta is struct { tag: String } & Sendable`). Its traits are resolved as `any` takes
 *   them, `Self` the trait's own, since each field it constrains is its own type: they are applied
 *   to a field's type where one is checked (`constraintOn`). They are kept as written: where no
 *   trait says its kind, a reader adds a `DataKind` of the kinds its own struct constraints imply,
 *   else `"simple"` (`shapeOfStructModel`, `withKindBounds`), as a binder's condition does (§9.2),
 *   so resolving a bound never derives a kind that may read the bound itself (`next: Self.Child`).
 *   No caller names the field's type in generic code, so a field holding data of another kind fails
 *   where its struct meets the constraint, naming the bound to widen.
 * - A struct constraint is a shape, never a type: braces are one only where `fieldsKindOf` says.
 *   One `[_]` entry at most is reported here, where the constraint is resolved.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import { isMissingName } from '../../../../syntax/tree/node.ts';
import type { FieldEntry, FieldsNode } from '../../../../syntax/types/conditions.ts';
import { bareOperandOf, writtenBounds, writtenShape } from '../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { type ConstraintSite, resolveConstraint } from '../../../types/traits/constraints/index.ts';
import { inFieldOrder } from '../../../types/type/fields/field-order.ts';
import type {
  ConstraintSet,
  EntryRule,
  StructConstraintModel,
} from '../../../types/type/fields/struct-constraint-model.ts';
import type { TraitBound } from '../../../types/type/index.ts';
import { parameterType } from '../../../types/type/index.ts';

/**
 * The constraints `nodes` write after `is`, resolved in `module`, each trait's `Self` standing
 * for what `selfOf` says: its own by default, as `any` takes it.
 */
function resolveConstraintSet(
  checker: CheckerContext,
  module: ModuleId,
  nodes: readonly TypeNode[],
  selfOf: ConstraintSite['selfOf'] = parameterType,
): ConstraintSet {
  const traits: TraitBound[] = [];
  const structs: StructConstraintModel[] = [];
  const tree = checker.inputs.treeOf(module);
  for (const node of nodes) {
    const shape = writtenShape(tree, node);
    if (shape === undefined) {
      const trait = resolveConstraint(checker, module, node, { keyword: 'is', selfOf });
      traits.push(...(trait === undefined ? [] : [trait]));
    } else {
      structs.push(resolveStructConstraint(checker, module, shape));
    }
  }
  return { traits, structs };
}

export function resolveStructConstraint(
  checker: CheckerContext,
  module: ModuleId,
  node: FieldsNode,
): StructConstraintModel {
  const entries = node.entries.filter((entry) => entry.kind === 'FieldEntry');
  const others = entries.filter((entry) => entry.field.kind === 'OtherFields');
  for (const extra of others.slice(1)) {
    checker.report(module, checkerDiagnostics.severalOtherFields(extra.field.span));
  }
  const named = entries.flatMap((entry) =>
    entry.field.kind === 'Identifier' && !isMissingName(entry.field)
      ? [{ name: entry.field.text, rule: entryRule(checker, module, entry) }]
      : [],
  );
  const [other] = others;
  return {
    named: inFieldOrder(named),
    others: other === undefined ? undefined : entryRule(checker, module, other),
  };
}

function entryRule(checker: CheckerContext, module: ModuleId, entry: FieldEntry): EntryRule {
  const type = writtenEntryType(entry);
  if (type !== undefined) {
    return { kind: 'type', type: checker.resolveType(module, type) };
  }
  return {
    kind: 'meets',
    ...resolveConstraintSet(checker, module, writtenBounds(entry.condition)),
  };
}

/** A shape entry's `: T`; undefined for an entry written with `is` bounds instead. */
function writtenEntryType(entry: FieldEntry): TypeNode | undefined {
  return bareOperandOf(entry.condition);
}
