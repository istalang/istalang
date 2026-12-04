/**
 * What a type lacks to meet a condition (§8.1, proposal 22 Rule 2), as a `Shortfall` its asker
 * words (types/text/condition-text.ts `shortfallText`), and implication as the checker judges it
 * (`implyingAt`). Each judgment is pure; whether a type meets a trait and which goals are active on
 * the search stack is the caller's to say (`Asking`, resolution/conformance/conformance.ts), so these
 * rules sit beneath conformance without a cycle.
 *
 * - One judge of a condition (`conditionShortfall`) serves every subject that is no type argument:
 *   a shape's entry, an associated type's bound, and an exact type implication asks about. A type
 *   argument's bound is judged at its instantiation (resolution/conformance/parameter-bounds.ts),
 *   which collects its witnesses and keeps each struct goal program-wide.
 * - Only a struct type meets a shape: a struct declaration, not a shared or extern one, or an
 *   anonymous struct. Each named entry needs its field meeting its condition; the others' entry
 *   holds for every field the shape doesn't name. A concrete struct already active on the search
 *   stack for the same shape counts as meeting it (coinductive, §8.1). A type known only per
 *   instantiation meets one when its own shape implies it (`shapeGap`). A meet meets one by the
 *   fields every instance fixes (`fixedFieldTypeOf`).
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { conditionOf, conjunctionParts } from '../../conditions/condition/index.ts';
import { checkEntries } from '../../conditions/entry-rows.ts';
import { type Implying, isWithin, type ShapeGap, shapeGap } from '../../conditions/implication.ts';
import { isOneMember } from '../../fitting/member-arguments.ts';
import { sameNormalForm } from '../../identity/identity.ts';
import { constraintOn } from '../../parts/substitution.ts';
import { isOpaque } from '../../type/computed-types.ts';
import type { Condition, Conjunction, Shape, Shortfall } from '../../type/conditions.ts';
import type { FieldMember, TraitBound, Type } from '../../type/index.ts';
import { literalType } from '../../type/literals.ts';
import { askLaidOut, valueLayoutOf } from '../../type/value-guarantees.ts';
import { fixedFieldTypeOf } from '../fields/field-reads.ts';
import { recordRowOfPart } from '../fields/field-types.ts';
import { isStructType } from '../fields/struct-keys.ts';
import { knownShapeOf } from './known.ts';

/**
 * Whether `type` meets the trait `constraint` names, as the caller judges it
 * (resolution/conformance/conformance.ts), with the goals active on the search stack (`enter`) and
 * whether a search reached the depth bound (`reportEndless`).
 */
export interface Asking {
  (type: Type, constraint: TraitBound): boolean;
  /**
   * Runs `step`, what `type` lacks to meet `constraint` through its parts, with that goal marked
   * active; nothing lacking when it is reached again while still active.
   */
  readonly enter: (
    type: Type,
    constraint: TraitBound,
    step: () => string | undefined,
  ) => string | undefined;
  /** `enter` for what `type` lacks to meet `shape`. */
  readonly enterShape: (
    type: Type,
    shape: Shape,
    step: () => Shortfall | undefined,
  ) => Shortfall | undefined;
  /**
   * Whether a trait search reached the depth bound (5114), reporting it at the root use site when
   * so.
   */
  readonly reportEndless: () => boolean;
}

/**
 * What `subject` lacks to meet `condition`: nothing when it meets one of its alternatives, else
 * what it lacks for the one alternative, or for each.
 */
export function conditionShortfall(
  checker: CheckerContext,
  subject: Type,
  condition: Condition,
  asking: Asking,
): Shortfall | undefined {
  const each: Shortfall[] = [];
  for (const alternative of condition.alternatives) {
    const lacking = conjunctionShortfall(checker, subject, alternative, asking);
    if (lacking === undefined) {
      return undefined;
    }
    each.push(lacking);
  }
  const [only] = each;
  return each.length === 1 && only !== undefined ? only : { kind: 'noAlternative', each };
}

/**
 * What `subject` lacks to meet `conjunction`, in the order a message names the first: the member
 * union, the exact type, the type it is within, each trait as `meets` says, then the shape.
 */
function conjunctionShortfall(
  checker: CheckerContext,
  subject: Type,
  { memberOf, exactly, within, traits, shape }: Conjunction,
  asking: Asking,
): Shortfall | undefined {
  if (memberOf !== undefined && !isOneMember(memberOf, subject, checker.fitting)) {
    return { kind: 'notOneMember', union: memberOf };
  }
  if (exactly !== undefined && !sameNormalForm(subject, exactly)) {
    return { kind: 'notExactly', exactly };
  }
  const rules = checker.typeRules;
  if (within !== undefined && !isWithin(subject, within, rules)) {
    return { kind: 'notWithin', within };
  }
  const unmet = traits.find((trait) => !asking(subject, constraintOn(trait, subject, rules)));
  if (unmet !== undefined) {
    return { kind: 'unmetTrait', bound: unmet };
  }
  return shape && structShortfall(checker, subject, shape, asking);
}

/**
 * What `type` lacks to meet `shape` (§8.1); undefined when it meets it. Traits an entry asks for
 * are met as `meets` says, with `(type, shape)` active on the stack while its fields are checked.
 * It is judged on the type a value of it exactly is (`valueLayoutOf`), a difference as its left
 * side; a meet, which its parts only bound, by the fields every instance fixes
 * (`fixedFieldTypeOf`), since meeting the shape lets a generic write the fields it names: `T & U`,
 * both `struct { a: Int }`, meets `struct { a: Int }`, and `T & { a: 1 }` doesn't.
 */
export function structShortfall(
  checker: CheckerContext,
  type: Type,
  shape: Shape,
  asking: Asking,
): Shortfall | undefined {
  if (type.kind === 'error') {
    return undefined;
  }
  const noStruct: Shortfall = { kind: 'noStruct', subject: type };
  const entryShortfall = (
    field: string,
    value: Type,
    condition: Condition,
  ): Shortfall | undefined => {
    const lacks = conditionShortfall(checker, value, condition, asking);
    return lacks === undefined ? undefined : { kind: 'entry', field, type: value, lacks };
  };
  const known = (
    owner: Type,
    field: (name: string) => Type | undefined,
    inEveryPart: boolean,
    entries?: () => readonly FieldMember[],
  ) =>
    asking.enterShape(owner, shape, () =>
      checkEntries(shape, {
        field,
        entries: entries && (() => entries().map((member) => [member.name, member.type] as const)),
        check: (name, value, condition) =>
          value === undefined
            ? { kind: 'noField', subject: type, field: name, inEveryPart }
            : entryShortfall(name, value, condition),
      }),
    );
  const layout = valueLayoutOf(type);
  if (layout.kind === 'bounded') {
    const { meet } = layout;
    const holdsStruct = askLaidOut(
      meet,
      (part) => isStructType(part) || knownShapeOf(checker, part) !== undefined,
      (parts) => parts.some(Boolean),
    );
    if (!holdsStruct) {
      return noStruct;
    }
    if (shape.others !== undefined) {
      return { kind: 'othersUnknown', subject: type, asked: shape.others };
    }
    return known(meet, (name) => fixedFieldTypeOf(checker, meet, name), true);
  }
  const target = layout.type;
  if (isOpaque(target)) {
    const given = knownShapeOf(checker, target);
    if (given === undefined) {
      return noStruct;
    }
    const gap = shapeGap(given, shape, implyingAt(checker, asking));
    return gap && opaqueShortfall(type, target, gap);
  }
  const row = recordRowOfPart(checker, target);
  return row?.kind === 'closed'
    ? known(target, (name) => row.at(literalType(name))?.type, false, row.entries)
    : noStruct;
}

/** `gap` as what `subject`, an opaque type whose fields are read on `owner`, lacks. */
function opaqueShortfall(subject: Type, owner: Type, gap: ShapeGap): Shortfall {
  if (gap.kind === 'others') {
    return { kind: 'othersUnknown', subject, asked: gap.asked };
  }
  return gap.kind === 'missing'
    ? { kind: 'noField', subject, field: gap.field, inEveryPart: false }
    : { kind: 'entryUnknown', owner, field: gap.field, asked: gap.asked };
}

/**
 * Implication as the checker judges it (types/conditions/implication.ts): an exact type meets what
 * it is asked as it meets a condition (`conditionShortfall`), its traits by their witnesses as
 * `meets` says.
 */
export function implyingAt(checker: CheckerContext, asking: Asking): Implying {
  const rules = checker.typeRules;
  return {
    rules,
    exactMeets: (exactly, needed) =>
      conditionShortfall(checker, exactly, conditionOf(conjunctionParts(needed), rules), asking) ===
      undefined,
  };
}
