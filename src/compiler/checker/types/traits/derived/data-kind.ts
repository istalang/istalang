/**
 * The `DataKind<K in Mark>` trait (proposal 8, Rule 3; §8.4): derived, never declared, met by a
 * type whose kind is one of `K`'s marks, `"simple"` where its values hold no kind
 * (properties/value-kinds.ts). Conformance meets it by this rule
 * (resolution/conformance/derived/derived-traits.ts).
 *
 * - A type parameter's values pass through generic code, and the code naming its type handles them,
 *   so a parameter is of no kind of its own. An associated type of one is named by no caller: its
 *   bounds are all that gives it a kind (`boundKindsOf`). A field a struct constraint names,
 *   `S["k"]`, is named by no caller either: its entry is all that gives it a kind, the fields that
 *   entry's own struct constraints name included (§9.1, §9.2). Where no trait says their kind,
 *   both hold a `DataKind` of the kinds their struct constraints imply, else `"simple"`
 *   (`withKindBound`), as simple is never written, so a type giving one data of another kind fails
 *   where it meets the trait or the constraint, naming the bound to widen; an associated type
 *   bounded to members instead is of their kinds, which the members say.
 * - A type known by its constraints is of the marks they allow (../constraint-implication.ts); any
 *   other is of the kinds its values hold.
 */

import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { unionOf } from '../../algebra/index.ts';
import { sameNormalForm } from '../../identity/identity.ts';
import { isSimpleMark } from '../../marks/marks.ts';
import { typeText } from '../../text/type-text.ts';
import type { ConstraintSet, EntryRule } from '../../type/fields/struct-constraint-model.ts';
import type { Constraint, Type } from '../../type/index.ts';
import { membersOf } from '../../type/index.ts';
import { aboveBottom, simpleMark } from '../../type/mark-orders.ts';
import { isWellKnownTrait } from '../../type/well-known.ts';
import { marksAllowedBy } from '../constraint-implication.ts';
import { knownConstraints, structConstraintsOn } from '../known-constraints.ts';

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
 * traits allow some (../constraint-implication.ts). Its struct constraints say the kinds of the
 * fields they name or cover, a value holding kinded data at any depth being of its kind (§9.1), so
 * it may be of any of those, and simple only where every field they name may be. A struct
 * constraint is open, though: the fields it doesn't name may hold more, so it never narrows what
 * the traits allow, but takes simple from them where a field it names can't be simple.
 */
function marksMeeting(
  checker: CheckerContext,
  { traits, structs }: ConstraintSet,
): readonly Type[] | undefined {
  const byTraits = marksAllowedBy(checker, traits);
  const named = structs.flatMap((model) =>
    model.named.map(({ rule }) => entryMarks(checker, rule)),
  );
  const covered = structs.flatMap(({ others }) =>
    others === undefined ? [] : entryMarks(checker, others),
  );
  const maySimple = named.every((marks) => marks.some(isSimpleMark));
  if (byTraits !== undefined) {
    return maySimple ? byTraits : byTraits.filter((mark) => !isSimpleMark(mark));
  }
  if (structs.length === 0) {
    return undefined;
  }
  const kinds = aboveBottom([...named.flat(), ...covered], simpleMark, sameNormalForm);
  return maySimple ? [...kinds, simpleMark] : kinds;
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
 * The traits of an associated type's or a struct constraint entry's written bounds, a `DataKind`
 * among them where no trait bounds its kind (`marksAllowedBy`), as a `DataKind` or Sendable does:
 * the marks its struct constraints imply (`marksMeeting`), else `"simple"`. A struct constraint is
 * open, its fields' entries saying the kinds only of the fields it names, so the bound holds every
 * other field to those kinds too.
 */
export function withKindBound(
  checker: CheckerContext,
  { traits, structs }: ConstraintSet,
): readonly Constraint[] {
  const entity = checker.wellKnownEntity(wellKnown.dataKind);
  if (
    entity?.kind !== 'type' ||
    entity.declaration.kind !== 'TraitDeclaration' ||
    marksAllowedBy(checker, traits) !== undefined
  ) {
    return traits;
  }
  const marks = marksMeeting(checker, { traits: [], structs }) ?? [simpleMark];
  return [...traits, { trait: entity.declaration, arguments: [unionOf(marks, checker.typeRules)] }];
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
