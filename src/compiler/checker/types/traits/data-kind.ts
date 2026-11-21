/**
 * The `DataKind<K in Mark>` trait (proposal 8, Rule 3; §8.4): derived, never declared, met by a
 * type whose kind is one of `K`'s marks, `"simple"` where its values hold no kind
 * (properties/value-kinds.ts). Conformance meets it by this rule
 * (resolution/conformance/derived-traits.ts).
 *
 * - A type parameter's values pass through generic code, and the code naming its type handles them,
 *   so a parameter is of no kind of its own. An associated type of one is named by no caller: its
 *   bounds are all that gives it a kind (`boundKindsOf`). An associated type's bounds hold
 *   `DataKind<"simple">` where none is written (`withKindBound`), as simple is never written, so a
 *   type giving it data of a kind fails where it meets the trait, naming the bound to widen; one
 *   bounded to members instead is of their kinds, which the members say. A field a struct
 *   constraint names, `S["k"]`, is named by no caller either: its entry is all that gives it a
 *   kind, the fields that entry's own struct constraints name included (§9.1, §9.2).
 * - A type known by its constraints is of the marks they allow (constraint-implication.ts); any
 *   other is of the kinds its values hold.
 */

import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { isSimpleMark } from '../marks/function-kinds.ts';
import { typeText } from '../text/type-text.ts';
import type { Constraint, Type } from '../type/index.ts';
import { membersOf } from '../type/index.ts';
import { aboveBottom, simpleMark } from '../type/mark-orders.ts';
import type { ConstraintSet, EntryRule } from '../type/struct-constraint-model.ts';
import { isWellKnownTrait } from '../type/well-known.ts';
import { marksAllowedBy, marksInEvery } from './constraint-implication.ts';
import { knownConstraints, structConstraintsOn } from './known-constraints.ts';

/**
 * The kinds the values of `type`, a type known by its constraints, may hold: the marks its bounds
 * allow but `"simple"` (`boundMarksOf`); none where none bounds them, as a type parameter's pass
 * through. One bounded to members (`type Mode in Persistence`) is one of them, of their kinds.
 */
export function boundKindsOf(checker: CheckerContext, type: Type): readonly Type[] {
  const members = type.kind === 'associated' ? checker.fitting.memberUnionOf(type) : undefined;
  if (members !== undefined) {
    return checker.valueKindsOf(members);
  }
  return aboveBottom(boundMarksOf(checker, type) ?? [], simpleMark, sameNormalForm);
}

/**
 * Whether the values of `type`, a type known by its constraints, may be of a kind once it is
 * instantiated: unless its members, or its bounds, allow simple data alone. An unbounded type
 * parameter's may be of whatever kind its argument is.
 */
export function mayBeOfKind(checker: CheckerContext, type: Type): boolean {
  const members = checker.fitting.memberUnionOf(type);
  if (members !== undefined) {
    return checker.valueKindsOf(members).length > 0;
  }
  const marks = boundMarksOf(checker, type);
  return marks === undefined || marks.some((mark) => !isSimpleMark(mark));
}

/**
 * The marks a value of `type`, a type known by its constraints, may be of, `"simple"` among them
 * where it may be simple; undefined where nothing bounds them.
 */
function boundMarksOf(checker: CheckerContext, type: Type): readonly Type[] | undefined {
  return marksMeeting(checker, {
    traits: knownConstraints(checker, type),
    structs: structConstraintsOn(checker, type),
  });
}

/**
 * The marks a value meeting `constraints` may be of; undefined where nothing bounds them. Its
 * traits allow some (constraint-implication.ts); each struct constraint makes it of the marks its
 * fields' entries may be of, a value holding kinded data at any depth being of its kind (§9.1),
 * simple only where every field it names may be, the fields `[_]` covers being possibly none. The
 * value meets them all, so it is of the marks every one allows.
 */
function marksMeeting(
  checker: CheckerContext,
  constraints: ConstraintSet,
): readonly Type[] | undefined {
  const byTraits = marksAllowedBy(checker, constraints.traits);
  return marksInEvery([
    ...(byTraits === undefined ? [] : [byTraits]),
    ...constraints.structs.map(({ named, others }) => {
      const each = named.map(({ rule }) => entryMarks(checker, rule));
      const simple = each.every((marks) => marks.some(isSimpleMark)) ? [simpleMark] : [];
      const covered = others === undefined ? [] : entryMarks(checker, others);
      const kinds = aboveBottom([...each.flat(), ...covered], simpleMark, sameNormalForm);
      return [...kinds, ...simple];
    }),
  ]);
}

/**
 * The marks a value of a field a struct constraint's entry `rule` asks may be of: an exact type's
 * own kinds, an entry known by its constraints those they allow, simple where nothing says more.
 */
function entryMarks(checker: CheckerContext, rule: EntryRule): readonly Type[] {
  const marks =
    rule.kind === 'type' ? checker.valueKindsOf(rule.type) : marksMeeting(checker, rule);
  return marks === undefined || marks.length === 0 ? [simpleMark] : marks;
}

/**
 * An associated type's or a struct constraint entry's written bounds, `DataKind<"simple">` among
 * them where none is written.
 */
export function withKindBound(
  checker: CheckerContext,
  bounds: readonly Constraint[],
): readonly Constraint[] {
  const entity = checker.wellKnownEntity(wellKnown.dataKind);
  if (entity?.kind !== 'type' || entity.declaration.kind !== 'TraitDeclaration') {
    return bounds;
  }
  const trait = entity.declaration;
  return bounds.some((each) => isWellKnownTrait(checker, each.trait, wellKnown.dataKind))
    ? bounds
    : [...bounds, { trait, arguments: [simpleMark] }];
}

/**
 * Whether `constraint` is `DataKind<"simple">`, an associated type's or a struct constraint entry's
 * bound where none is written.
 */
export function isSimpleKindBound(checker: CheckerContext, constraint: Constraint): boolean {
  const [marks] = constraint.arguments;
  return (
    marks !== undefined &&
    isSimpleMark(marks) &&
    isWellKnownTrait(checker, constraint.trait, wellKnown.dataKind)
  );
}

/**
 * What `type` lacks to meet `constraint`, a `DataKind<K>`, in words a diagnostic finishes ("it
 * needs …"); undefined when nothing.
 */
export function lackedKind(
  checker: CheckerContext,
  type: Type,
  constraint: Constraint,
): string | undefined {
  const [wanted] = constraint.arguments;
  if (wanted === undefined) {
    return undefined;
  }
  const allowed = membersOf(wanted);
  const held = checker.valueKindsOf(type);
  const marks = boundMarksOf(checker, type) ?? (held.length === 0 ? [simpleMark] : held);
  return marks.every((mark) => allowed.some((each) => sameNormalForm(each, mark)))
    ? undefined
    : `a kind among ${typeText(wanted)}, not ${marks.map(typeText).join(' | ')}`;
}
