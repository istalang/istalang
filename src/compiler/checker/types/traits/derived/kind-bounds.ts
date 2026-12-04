/**
 * The kinds a condition implies (§9.1, §9.2): a shape's entries say the kinds of the fields they
 * name, and where no trait says a subject's kind, it holds a `DataKind` of those, else `"simple"`,
 * the kind never written. Apart from data-kind.ts, which reads what a type is known to meet
 * (../conditions/known.ts), since that reads the kinds bound here.
 */

import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import type { TraitDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { unionOf } from '../../algebra/index.ts';
import {
  conditionOf,
  conjunctionParts,
  eitherOf,
  shapeOf,
  withVariables,
} from '../../conditions/condition/index.ts';
import { guaranteedBy } from '../../conditions/reading/guarantees.ts';
import { sameNormalForm } from '../../identity/identity.ts';
import { isSimpleMark } from '../../marks/marks.ts';
import type { Condition, Conjunction } from '../../type/conditions.ts';
import type { TraitBound, Type } from '../../type/index.ts';
import { aboveBottom, simpleMark } from '../../type/mark-orders.ts';
import { marksAllowedBy } from '../trait-implication.ts';

/**
 * The marks a value meeting `conjunction` may be of; undefined where nothing bounds them. Its
 * traits allow some (../trait-implication.ts). Its shape says the kinds of the fields it names or
 * covers, a value holding kinded data at any depth being of its kind (§9.1), so it may be of any of
 * those, and simple only where every field it names may be. A shape is open, though: the fields it
 * doesn't name may hold more, so it never narrows what the traits allow, but takes simple from them
 * where a field it names can't be simple.
 */
export function marksMeeting(
  checker: CheckerContext,
  { traits, shape }: Conjunction,
): readonly Type[] | undefined {
  const byTraits = marksAllowedBy(checker, traits);
  const named = shape?.entries.map(({ condition }) => entryMarks(checker, condition)) ?? [];
  const covered = shape?.others === undefined ? [] : entryMarks(checker, shape.others);
  const maySimple = named.every((marks) => marks.some(isSimpleMark));
  if (byTraits !== undefined) {
    return maySimple ? byTraits : byTraits.filter((mark) => !isSimpleMark(mark));
  }
  if (shape === undefined) {
    return undefined;
  }
  const kinds = aboveBottom([...named.flat(), ...covered], simpleMark, sameNormalForm);
  return maySimple ? [...kinds, simpleMark] : kinds;
}

/** How kinds are bound: the program's `DataKind`, and whether only `"simple"` is. */
interface KindBinding {
  readonly checker: CheckerContext;
  readonly dataKind: TraitDeclaration;
  readonly simpleOnly: boolean;
}

/** `condition` with its entries' kinds bound, and its subject's where `bound`. */
function boundCondition(binding: KindBinding, condition: Condition, bound: boolean): Condition {
  const rules = binding.checker.typeRules;
  const kinded = eitherOf(
    condition.alternatives.map((conjunction) => {
      const { shape } = conjunction;
      const inner: Conjunction = {
        ...conjunction,
        shape:
          shape === undefined
            ? undefined
            : shapeOf(
                shape.entries.map(({ field, condition: entry }) => ({
                  field,
                  condition: boundCondition(binding, entry, true),
                })),
                shape.others && boundCondition(binding, shape.others, true),
                rules,
              ),
      };
      const kind = bound ? kindBoundOf(binding, inner) : undefined;
      return conditionOf(
        [
          ...conjunctionParts(inner),
          ...(kind === undefined ? [] : [{ kind: 'trait' as const, bound: kind }]),
        ],
        rules,
      );
    }),
    rules,
  );
  return withVariables(kinded, condition.variables, rules);
}

/**
 * The `DataKind` `conjunction` adds for its subject; none where an exact type, a union or a trait
 * says its kind already.
 */
function kindBoundOf(
  { checker, dataKind, simpleOnly }: KindBinding,
  conjunction: Conjunction,
): TraitBound | undefined {
  if (
    conjunction.exactly !== undefined ||
    conjunction.memberOf !== undefined ||
    marksAllowedBy(checker, conjunction.traits) !== undefined
  ) {
    return undefined;
  }
  const implied = simpleOnly
    ? undefined
    : marksMeeting(checker, { traits: [], shape: conjunction.shape });
  return { trait: dataKind, arguments: [unionOf(implied ?? [simpleMark], checker.typeRules)] };
}

/**
 * The marks a value of a field a shape's entry asks `condition` of may be of: an exact type's own
 * kinds, an entry known by its traits and shape those they allow, simple where nothing says more.
 */
function entryMarks(checker: CheckerContext, condition: Condition): readonly Type[] {
  const conjunction = guaranteedBy(condition);
  const marks =
    conjunction.exactly === undefined
      ? marksMeeting(checker, conjunction)
      : checker.valueKindsOf(conjunction.exactly);
  return marks === undefined || marks.length === 0 ? [simpleMark] : marks;
}

/**
 * `condition` with the kind its subject, and each field its shapes' entries ask of, is of where no
 * trait bounds it (`marksAllowedBy`), as a `DataKind` or Sendable does: a `DataKind` of the marks
 * its shape implies (`marksMeeting`), else `"simple"`, the kind never written. A shape is open, its
 * entries saying the kinds only of the fields it names, so the bound holds every other field to
 * those kinds too. Only an associated type requirement's own subject takes one: a type
 * parameter's passes through generic code. An entry asking an exact type is that type's kind, and
 * a subject one member of a union of the members' kinds. Kinds are bound inside out, so an outer
 * entry reads the kinds its inner ones are bound to. Kinds `'simple'` binds `"simple"` where no
 * trait says a kind, reading no field's kind, as where the kinds a shape implies need the bound
 * itself.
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
