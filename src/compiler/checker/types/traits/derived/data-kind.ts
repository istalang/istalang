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
 *   where it meets the trait or the trait bound, naming the bound to widen; an associated type
 *   bounded to members instead is of their kinds, which the members say.
 * - A type known by its trait bounds is of the marks they allow (../trait-implication.ts); any
 *   other is of the kinds its values hold.
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { guaranteedBy } from '../../conditions/reading/guarantees.ts';
import { unionStoodFor } from '../../conditions/reading/open-bounds.ts';
import { sameNormalForm } from '../../identity/identity.ts';
import type { TraitLack } from '../../type/conditions/shortfalls.ts';
import { isSimpleKind, simpleKind } from '../../type/functions/code-kinds.ts';
import type { TraitBound, Type } from '../../type/index.ts';
import { membersOf } from '../../type/index.ts';
import { aboveBottom } from '../../type/mark-orders.ts';
import { knownOf } from '../conditions/known.ts';
import { marksMeeting } from './kind-bounds.ts';

/**
 * The kinds the values of `type`, a type known by its trait bounds, may hold: the marks its bounds
 * allow but `"simple"` (`boundMarksOf`); none where none bounds them, as a type parameter's pass
 * through. One bounded to members (`type Mode in Persistence`) is one of them, of their kinds.
 */
export function boundKindsOf(checker: CheckerContext, type: Type): readonly Type[] {
  const members = type.kind === 'associated' ? unionStoodFor(type, checker.fitting) : undefined;
  if (members !== undefined) {
    return checker.valueKindsOf(members);
  }
  return aboveBottom(boundMarksOf(checker, type) ?? [], simpleKind, sameNormalForm);
}

/**
 * Whether the values of `type`, a type known by its trait bounds, may be of a kind once it is
 * instantiated: unless its members, or its bounds, allow simple data alone. An unbounded type
 * parameter's may be of whatever kind its argument is.
 */
export function mayBeOfKind(checker: CheckerContext, type: Type): boolean {
  const members = unionStoodFor(type, checker.fitting);
  if (members !== undefined) {
    return checker.valueKindsOf(members).length > 0;
  }
  const marks = boundMarksOf(checker, type);
  return marks === undefined || marks.some((mark) => !isSimpleKind(mark));
}

/**
 * The marks a value of `type`, a type known by its trait bounds, may be of, `"simple"` among them
 * where it may be simple; undefined where nothing bounds them.
 */
function boundMarksOf(checker: CheckerContext, type: Type): readonly Type[] | undefined {
  return marksMeeting(checker, guaranteedBy(knownOf(checker, type)));
}

/** What `type` lacks to meet `traitBound`, a `DataKind<K>`; undefined when nothing. */
export function lackedKind(
  checker: CheckerContext,
  type: Type,
  traitBound: TraitBound,
): TraitLack | undefined {
  const [wanted] = traitBound.arguments;
  if (wanted === undefined) {
    return undefined;
  }
  const allowed = membersOf(wanted);
  const held = checker.valueKindsOf(type);
  const marks = boundMarksOf(checker, type) ?? (held.length === 0 ? [simpleKind] : held);
  return marks.every((mark) => allowed.some((each) => sameNormalForm(each, mark)))
    ? undefined
    : { kind: 'kindNotAmong', wanted, held: marks };
}
