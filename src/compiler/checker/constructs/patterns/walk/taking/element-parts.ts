/** The parts a struct, a tuple or an array value is taken apart into: its elements, its fields, and the step reaching each. */

import type { Identifier } from '../../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../../syntax/tree/positions.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { itemField } from '../../../../surface/fields/struct-items.ts';
import type { FieldStep, PartStep } from '../../../../surface/patterns/checked-steps.ts';
import { laidOutElementsOf } from '../../../../types/algebra/layout.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import type { FieldMember, Type } from '../../../../types/type/index.ts';
import { errorType } from '../../../../types/type/primitives.ts';
import { unfolded } from '../../../../types/type/recursive-types.ts';
import { namesOwnType } from '../../../../types/written/patterns/pattern-types.ts';
import { bareAliasProblem, type HeadName } from './covers.ts';
import type { ValuePart } from './parts.ts';
import type { Reporting } from './taking.ts';

/**
 * The `count` elements of `part`, laid out as a tuple of that many (`laidOutElementsOf`): a
 * recursive type unfolding to one (§4.6), a difference over one, or a meet with one among its parts,
 * at `span`; each of the error type, after a report, when it is anything else.
 */
export function elementParts<Step extends PartStep>(
  taking: Pick<Reporting, 'report' | 'context'>,
  part: ValuePart<Step | number>,
  count: number,
  span: AnchoredSpan,
): readonly ValuePart<Step | number>[] {
  const elements = laidOutElementsOf(part.type, taking.context.checker.typeRules);
  const fits = elements?.length === count;
  if (!fits && part.type.kind !== 'error') {
    taking.report(checkerDiagnostics.tupleArity(span, count, typeText(unfolded(part.type))));
  }
  return Array.from({ length: count }, (_, index) => ({
    type: (fits && elements[index]) || errorType,
    path: [...part.path, index],
  }));
}

/**
 * The fields of the struct a target at `span` takes apart: the value's own, when `named` names the
 * value's type or is absent (`struct{…}`). Undefined after a report, for an error value, or when
 * `named` names nothing, which was reported where it was written (a name missing or undeclared). A
 * target naming an enum variant could fail to match, so it is refused; a `match` case or `is`
 * takes a variant apart itself.
 */
export function structParts(
  taking: Reporting,
  name: HeadName | undefined,
  type: Type,
  span: AnchoredSpan,
): readonly FieldMember[] | undefined {
  if (!isStructHead(taking, name, type, span)) {
    return undefined;
  }
  const fields = taking.context.checker.fieldsOf(type);
  if (fields === undefined) {
    taking.report(checkerDiagnostics.notStructValue(span, typeText(type)));
  }
  return fields;
}

/**
 * Whether a struct pattern's head `name`, if written, may take a value of `type` apart: it names
 * `type`'s own struct, through no bare alias, and no variant; reported where it doesn't.
 */
export function isStructHead(
  taking: Reporting,
  name: HeadName | undefined,
  type: Type,
  span: AnchoredSpan,
): boolean {
  const resolved = name?.binding;
  const entity = resolved?.entity;
  if (entity?.kind === 'variant' || entity?.kind === 'variants') {
    taking.report(checkerDiagnostics.refutableTarget(span));
    return false;
  }
  if (type.kind === 'error' || (name !== undefined && entity === undefined)) {
    return false;
  }
  const bareAlias = bareAliasProblem(name);
  if (bareAlias !== undefined) {
    taking.report(bareAlias);
    return false;
  }
  if (name !== undefined && resolved !== undefined && !namesOwnType(resolved.type, type)) {
    taking.report(
      checkerDiagnostics.typeMismatch(name.written.span, typeText(type), name.identifier.text),
    );
    return false;
  }
  return true;
}

/** The step into the field `name` of `part`'s struct, by its name (checked-pattern.ts). */
export function structFieldStep(part: ValuePart<PartStep>, name: string): FieldStep {
  return { kind: 'field', of: part.type, name };
}

/**
 * The part of a struct value of `part` that the field `item` gives holds, among `fields`
 * (../../../../surface/fields/struct-items.ts), none known after a report; an item giving none is
 * reported, and its part has the error type.
 */
export function fieldPart<Step extends PartStep>(
  taking: Reporting,
  fields: readonly FieldMember[] | undefined,
  item: { readonly name: Identifier | undefined; readonly span: AnchoredSpan },
  part: ValuePart<Step | FieldStep>,
): { readonly index: number; readonly part: ValuePart<Step | FieldStep> } {
  const index = fields === undefined ? -1 : itemField(item.name, fields);
  const field = fields?.[index];
  if (field !== undefined && item.name !== undefined) {
    taking.context.recordField(item.name, field);
  }
  if (fields !== undefined && field === undefined) {
    const type = typeText(part.type);
    taking.report(
      item.name === undefined
        ? checkerDiagnostics.positionalNeedsOneField(item.span, type, fields.length)
        : checkerDiagnostics.unknownField(item.name.span, type, item.name.text),
    );
  }
  const path = field === undefined ? part.path : [...part.path, structFieldStep(part, field.name)];
  return { index, part: { type: field?.type ?? errorType, path } };
}
