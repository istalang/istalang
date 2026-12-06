/**
 * The kinds a condition implies (§9.1, §9.2): a shape's entries say the kinds of the fields they
 * name, and where no trait says a subject's kind, it holds a `DataKind` of those, else `DataKind<Never>`,
 * simple being never written. Apart from data-kind.ts, which reads what a type is known to meet
 * (../conditions/known.ts), since that reads the kinds bound here.
 */

import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { unionOf } from '../../algebra/index.ts';
import { conditionChanged, shapeConditionsMapped } from '../../conditions/condition/index.ts';
import {
  guaranteedBy,
  holdingTypeOf,
  relationBoundOf,
} from '../../conditions/reading/guarantees.ts';
import type { Condition, Conjunction } from '../../type/conditions/conditions.ts';
import { simpleKind } from '../../type/functions/code-kinds.ts';
import type { TraitBound, Type } from '../../type/index.ts';
import type { Trait } from '../../type/traits/trait.ts';
import { marksAllowedBy } from '../trait-implication.ts';

/**
 * The kinds a value meeting `conjunction` may hold, simple data always allowed (proposal 23, Rule
 * 8); undefined where nothing bounds them. A type it is exactly, or within, says them: a value
 * within a type is a value of it. Else its traits allow some (../trait-implication.ts), and its
 * shape says the kinds of the fields it names or covers, a value holding kinded data at any depth
 * being of its kind (§9.1). A shape is open, though: the fields it doesn't name may hold more, so
 * it never narrows what the traits allow.
 */
export function marksMeeting(checker: CheckerContext, conjunction: Conjunction): Type | undefined {
  const { traits, shape } = conjunction;
  const typed = holdingTypeOf(conjunction);
  if (typed !== undefined) {
    return checker.valueKindsOf(typed);
  }
  const byTraits = marksAllowedBy(checker, traits);
  if (byTraits !== undefined || shape === undefined) {
    return byTraits;
  }
  const named = shape.entries.map(({ condition }) => entryMarks(checker, condition));
  const covered = shape.others === undefined ? [] : [entryMarks(checker, shape.others)];
  return unionOf([...named, ...covered], checker.typeRules);
}

/** How kinds are bound: the program's `DataKind`, and whether only simple data is. */
interface KindBinding {
  readonly checker: CheckerContext;
  readonly dataKind: Trait;
  readonly simpleOnly: boolean;
}

/** `condition` with its entries' kinds bound, and its subject's where `bound`. */
function boundCondition(binding: KindBinding, condition: Condition, bound: boolean): Condition {
  const rules = binding.checker.typeRules;
  return conditionChanged(
    condition,
    (conjunction) => {
      const inner: Conjunction = {
        ...conjunction,
        shape:
          conjunction.shape &&
          shapeConditionsMapped(
            conjunction.shape,
            (entry) => boundCondition(binding, entry, true),
            rules,
          ),
      };
      const kind = bound ? kindBoundOf(binding, inner) : undefined;
      return kind === undefined ? inner : { ...inner, traits: [...inner.traits, kind] };
    },
    rules,
  );
}

/**
 * The `DataKind` `conjunction` adds for its subject; none where a type it is exactly or within, a
 * union or a trait says its kind already.
 */
function kindBoundOf(
  { checker, dataKind, simpleOnly }: KindBinding,
  conjunction: Conjunction,
): TraitBound | undefined {
  if (
    relationBoundOf(conjunction) !== undefined ||
    marksAllowedBy(checker, conjunction.traits) !== undefined
  ) {
    return undefined;
  }
  const implied = simpleOnly
    ? undefined
    : marksMeeting(checker, { traits: [], variables: [], shape: conjunction.shape });
  return { trait: dataKind, arguments: [implied ?? simpleKind] };
}

/** The kinds a value of a field a shape's entry asks `condition` of may hold; none where nothing says. */
function entryMarks(checker: CheckerContext, condition: Condition): Type {
  return marksMeeting(checker, guaranteedBy(condition)) ?? simpleKind;
}

/**
 * `condition` with the kind its subject, and each field its shapes' entries ask of, is of where no
 * trait bounds it (`marksAllowedBy`), as a `DataKind` or Sendable does: a `DataKind` of the marks
 * its shape implies (`marksMeeting`), else `DataKind<Never>`, simple being never written. A shape is open, its
 * entries saying the kinds only of the fields it names, so the bound holds every other field to
 * those kinds too. Only an associated type requirement's own subject takes one: a type
 * parameter's passes through generic code. An entry asking a type it is exactly or within is that
 * type's kind, and a subject one member of a union of the members' kinds. Kinds are bound inside
 * out, so an outer entry reads the kinds its inner ones are bound to. Kinds `'simple'` binds
 * `DataKind<Never>` where no trait says a kind, reading no field's kind, as where the kinds a shape
 * implies need the bound itself.
 */
export function withKindBounds(
  checker: CheckerContext,
  condition: Condition,
  { subject, kinds }: KindBounding,
): Condition {
  const entity = checker.wellKnownEntity(wellKnown.dataKind);
  if (entity?.kind !== 'type' || entity.declaration.kind !== 'TraitDeclaration') {
    return condition;
  }
  const binding: KindBinding = {
    checker,
    dataKind: entity.declaration,
    simpleOnly: kinds === 'simple',
  };
  return boundCondition(binding, condition, subject === 'requirement');
}

/** Whose subject's kind a condition binds, an associated type requirement's or none, and how kinds are read. */
export interface KindBounding {
  readonly subject: 'none' | 'requirement';
  readonly kinds: 'implied' | 'simple';
}
