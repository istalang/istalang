/**
 * The variant a pattern names (§11.3), alone, braced or called, tested before its fields are taken
 * apart. The part's enum is the expected type, so a bare variant name is enough.
 */

import type { VariantNaming } from '../../../../../binder/entities/types.ts';
import type { NominalDeclaration } from '../../../../../syntax/declarations/associated-types.ts';
import type { NamePattern } from '../../../../../syntax/patterns/index.ts';
import { lastName } from '../../../../../syntax/tree/node.ts';
import type { NamedType } from '../../../../../syntax/types/index.ts';
import type { BodyContext } from '../../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { variantNamedIn } from '../../../../surface/fields/named-variants.ts';
import type { PatternTest } from '../../../../surface/patterns/checked-tests.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import type { FieldMember, Type } from '../../../../types/type/index.ts';
import { errorType } from '../../../../types/type/primitives.ts';
import { chooseVariant } from '../../../variants/bare-variants.ts';
import type { ValuePart } from '../taking/parts.ts';
import type { Reporting } from '../taking/taking.ts';

/**
 * The variant `naming` names, written at `at`, among the variants of the part's enum; undefined
 * after a report, or for a part already in error.
 */
export function namedVariant(
  walk: Reporting,
  at: NamePattern | NamedType,
  naming: VariantNaming,
  part: ValuePart,
): VariantPart | undefined {
  const { context } = walk;
  if (part.type.kind === 'error') {
    return undefined;
  }
  const written = lastName(at.path);
  const name = written.text;
  const chosen = chooseVariant(context, { span: at.span, name: written }, naming, part.type);
  if (chosen === undefined) {
    return undefined;
  }
  const found = variantOf(context, { ...part, type: enumOf(part.type, chosen.enum) }, name);
  if (found === undefined) {
    walk.report(checkerDiagnostics.typeMismatch(at.span, name, typeText(part.type)));
  }
  return found;
}

/** The test that a part of an enum type holds its variant `name`, with that variant's fields. */
function variantOf(context: BodyContext, part: ValuePart, name: string): VariantPart | undefined {
  const found = variantNamedIn(context.checker, part.type, name);
  if (found === undefined) {
    return undefined;
  }
  return {
    test: { kind: 'variant', path: part.path, variant: found.index },
    key: name,
    fields: found.variant.fields,
    declared: found.variant.declared,
  };
}

/** `type` when it is a type of the enum `declaration`, else the error type. */
function enumOf(type: Type, declaration: NominalDeclaration): Type {
  return type.kind === 'nominal' && type.entity.declaration === declaration ? type : errorType;
}

/** The variant a struct or call pattern names: the test for it, its key among shapes, its fields. */
export interface VariantPart {
  readonly test: PatternTest;
  readonly key: string;
  /** Its fields as laid out, which its value's field indexes count (`VariantMember`). */
  readonly fields: readonly FieldMember[];
  /** Its fields as declared, which a call pattern's arguments bind by position. */
  readonly declared: readonly FieldMember[];
}
