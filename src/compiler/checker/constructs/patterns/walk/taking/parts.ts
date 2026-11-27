/**
 * The parts of a value a pattern takes apart (§11.3, §4.5): each part's type, and the steps
 * leading to it from the whole value, which lowering reads along: a struct's field by its name, a
 * tuple's element or a variant's field by position.
 *
 * - A tuple pattern takes a tuple of exactly its size; a struct pattern a struct value, its own
 *   type named or taken with `struct{…}`, as a `struct{…}` literal takes the expected type (§5.2).
 *   A name names the value's type as a type pattern's does
 *   (types/written/patterns/pattern-types.ts): through an alias, and a generic struct without its
 *   arguments, which the value has.
 * - A part of a value already in error has the error type, so each mistake is reported once.
 */

import type { Diagnostic } from '../../../../../../foundation/diagnostics/diagnostic.ts';
import type { Identifier } from '../../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../../syntax/tree/positions.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import type { PartStep } from '../../../../surface/patterns/checked-steps.ts';
import type { AlgebraRules } from '../../../../types/algebra/algebra-rules.ts';
import { meetOf } from '../../../../types/algebra/index.ts';
import { sameNormalForm } from '../../../../types/identity/identity.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { outerLayoutOf } from '../../../../types/type/computed-types.ts';
import type { Type } from '../../../../types/type/index.ts';
import type { PatternType } from '../../../../types/written/patterns/pattern-types.ts';

/**
 * A part of a value being taken apart: its type, and the steps to it from the whole value; `Step`
 * narrows them where nothing reads an array's items or tests a member (taking.ts).
 */
export interface ValuePart<Step extends PartStep = PartStep> {
  /** What the value at `path` may be: its own type, less what earlier cases or a selection took. */
  readonly type: Type;
  readonly path: readonly Step[];
  /**
   * The value's own type at `path`, when `type` holds only some of its values (`ownTypeOf`): what
   * tests are judged against and what lowering reads the value as, while what binds has `type`.
   */
  readonly own?: Type | undefined;
}

/**
 * `part` as a pattern or target takes it apart into its elements, fields or items: of its type as
 * `outerLayoutOf` says, a difference as its left side (proposal 21, Rule 6).
 */
export function takenApart<Step extends PartStep>(part: ValuePart<Step>): ValuePart<Step> {
  return { ...part, type: outerLayoutOf(part.type) };
}

/** The type of the value at `part`'s path, as tested and laid out (`ValuePart.own`). */
export function ownTypeOf(part: ValuePart): Type {
  return part.own ?? part.type;
}

/** `part` as tests take it: of its own type, whatever earlier cases left of it. */
export function testedPart(part: ValuePart): ValuePart {
  return { type: ownTypeOf(part), path: part.path };
}

/**
 * `part` known to hold only values of `covered` too (Rule 14.4): what it may be met with `covered`,
 * its own type kept, so later tests are still judged against it.
 */
export function narrowedTo(part: ValuePart, covered: Type, rules: AlgebraRules): ValuePart {
  return knownAs(part.path, meetOf(part.type, covered, rules), ownTypeOf(part));
}

/** The part at `path` that may be `type`, of the type `own`. */
export function knownAs<Step extends PartStep>(
  path: readonly Step[],
  type: Type,
  own: Type,
): ValuePart<Step> {
  return type === own || sameNormalForm(type, own) ? { type: own, path } : { type, path, own };
}

/**
 * Why a pattern naming `entity`, as `name` at `span`, doesn't name `type`, the value's own: a
 * generic alias names no one type, and anything else names another type than the value's.
 */
export function otherTypeNamed(
  named: PatternType,
  { span, name }: { readonly span: AnchoredSpan; readonly name: Identifier },
  type: Type,
): Diagnostic<AnchoredSpan> {
  return named.kind === 'genericAlias'
    ? checkerDiagnostics.genericAliasPattern(span, name.text)
    : checkerDiagnostics.typeMismatch(span, typeText(type), name.text);
}
