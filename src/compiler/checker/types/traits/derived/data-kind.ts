/**
 * The `DataKind<K: Persistence>` trait (proposal 23, Rule 8; §8.4): derived, never declared, met
 * by a type whose kinds are within `K`, simple data, holding no kind (properties/value-kinds.ts),
 * meeting every one. Conformance meets it by this rule
 * (resolution/conformance/derived/derived-traits.ts).
 *
 * - A type parameter's values pass through generic code, and the code naming its type handles them,
 *   so a parameter is of no kind of its own. An associated type of one is named by no caller: its
 *   bounds are all that gives it a kind (`boundKindsOf`). A field a struct constraint names,
 *   `S["k"]`, is named by no caller either: its entry is all that gives it a kind, the fields that
 *   entry's own struct constraints name included (§9.1, §9.2). Where no trait says their kind,
 *   both hold a `DataKind` of the kinds their struct constraints imply, else `DataKind<Never>`
 *   (kind-bounds.ts), as simple is never written, so a type giving one data of another kind fails
 *   where it meets the trait or the trait bound, naming the bound to widen; an associated type
 *   bounded to members instead is of their kinds, which the members say.
 * - A type known by its trait bounds is of the marks they allow (../trait-implication.ts); any
 *   other is of the kinds its values hold.
 * - A `DataKind` is met by a type parameter, or a type holding one (`W<U>`), only through the
 *   parameter's own bounds (§8.1), as Sendable is: the data rule reads its values as simple, since
 *   the code naming its type handles them, but an argument may be of any kind, so code bounding
 *   another's kind by its own unbounded parameter would hand live data to code judged simple.
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { unionOf } from '../../algebra/index.ts';
import { isWithin } from '../../conditions/implication.ts';
import { guaranteedBy } from '../../conditions/reading/guarantees.ts';
import { unionStoodFor } from '../../conditions/reading/open-bounds.ts';
import { openKeysIn } from '../../parts/type-parts.ts';
import { handledView, typesHeld } from '../../properties/value-walk.ts';
import type { TraitLack } from '../../type/conditions/shortfalls.ts';
import { isSimpleKind, simpleKind } from '../../type/functions/code-kinds.ts';
import type { TraitBound, Type } from '../../type/index.ts';
import { knownOf } from '../conditions/known.ts';
import { marksMeeting } from './kind-bounds.ts';

/**
 * The kinds the values of `type`, a type known by its trait bounds, may hold: those its bounds
 * allow (`boundMarksOf`); none where none bounds them, as a type parameter's pass
 * through. One bounded to members (`type Mode in Persistence`) is one of them, of their kinds.
 */
export function boundKindsOf(checker: CheckerContext, type: Type): Type {
  const members = type.kind === 'associated' ? unionStoodFor(type, checker.fitting) : undefined;
  if (members !== undefined) {
    return checker.valueKindsOf(members);
  }
  return boundMarksOf(checker, type) ?? simpleKind;
}

/**
 * Whether the values of `type`, a type known by its trait bounds, may be of a kind once it is
 * instantiated: unless its members, or its bounds, allow simple data alone. An unbounded type
 * parameter's may be of whatever kind its argument is.
 */
export function mayBeOfKind(checker: CheckerContext, type: Type): boolean {
  const members = unionStoodFor(type, checker.fitting);
  if (members !== undefined) {
    return !isSimpleKind(checker.valueKindsOf(members));
  }
  const marks = boundMarksOf(checker, type);
  return marks === undefined || !isSimpleKind(marks);
}

/**
 * The kinds a value of `type`, a type known by its trait bounds, may hold, `Never` for simple data
 * alone (proposal 23, Rule 8); undefined where nothing bounds them.
 */
function boundMarksOf(checker: CheckerContext, type: Type): Type | undefined {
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
  const bounded = boundMarksOf(checker, type);
  const parameters = bounded === undefined ? parametersHeld(checker, type) : [];
  const unbounded = parameters.find((parameter) => boundMarksOf(checker, parameter) === undefined);
  if (unbounded !== undefined) {
    return { kind: 'kindUnbounded', wanted, parameter: unbounded };
  }
  const marks =
    bounded ??
    unionOf(
      [
        checker.valueKindsOf(type),
        ...parameters.map((parameter) => boundMarksOf(checker, parameter) ?? simpleKind),
      ],
      checker.typeRules,
    );
  return isWithin(marks, wanted, checker.typeRules)
    ? undefined
    : { kind: 'kindNotAmong', wanted, held: marks };
}

/** The type parameters a value of `type` holds, at any depth, each once. */
function parametersHeld(checker: CheckerContext, type: Type): readonly Type[] {
  return openKeysIn(type).length === 0
    ? []
    : typesHeld(handledView(checker), type).filter((part) => part.kind === 'parameter');
}
