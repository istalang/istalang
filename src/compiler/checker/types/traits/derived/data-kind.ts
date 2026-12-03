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
 *   (kind-bounds.ts), as simple is never written, so a type giving one data of another kind fails
 *   where it meets the trait or the constraint, naming the bound to widen; an associated type
 *   bounded to members instead is of their kinds, which the members say.
 * - A type known by its constraints is of the marks they allow (../trait-implication.ts); any
 *   other is of the kinds its values hold.
 */

import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { guaranteedBy, unionStoodFor } from '../../conditions/reading/guarantees.ts';
import { sameNormalForm } from '../../identity/identity.ts';
import { isSimpleMark } from '../../marks/marks.ts';
import { typeText } from '../../text/type-text.ts';
import type { TraitBound, Type } from '../../type/index.ts';
import { membersOf } from '../../type/index.ts';
import { aboveBottom, simpleMark } from '../../type/mark-orders.ts';
import { isWellKnownTrait } from '../../type/well-known.ts';
import { knownOf } from '../conditions/known.ts';
import { marksMeeting } from './kind-bounds.ts';

/**
 * The kinds the values of `type`, a type known by its constraints, may hold: the marks its bounds
 * allow but `"simple"` (`boundMarksOf`); none where none bounds them, as a type parameter's pass
 * through. One bounded to members (`type Mode in Persistence`) is one of them, of their kinds.
 */
export function boundKindsOf(checker: CheckerContext, type: Type): readonly Type[] {
  const members = type.kind === 'associated' ? unionStoodFor(type, checker.fitting) : undefined;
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
  const members = unionStoodFor(type, checker.fitting);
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
  return marksMeeting(checker, guaranteedBy(knownOf(checker, type)));
}

/**
 * Whether `constraint` is `DataKind<"simple">`, an associated type's or a struct constraint entry's
 * bound where none is written.
 */
export function isSimpleKindBound(checker: CheckerContext, constraint: TraitBound): boolean {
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
  constraint: TraitBound,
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
