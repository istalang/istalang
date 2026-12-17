/**
 * A trait's or a shape's `extends` clause (§8.2, §8.6): the declarations whose requirements it adds
 * to its own, as `&` joins them, read once per declaration by the conditions' tables (../index.ts).
 *
 * - A clause names declared traits on a trait, declared shapes on a shape; another operand (5960) or
 *   an `or` (5955) is the clause's own error and adds nothing. A name naming nothing was reported
 *   where it is written. Reading the clause reports, once, as its table computes once.
 * - A trait's parts are read as bare trait bounds, never through a condition, which joins in what a
 *   trait extends (extended-traits.ts): reading a clause never asks the expansion it builds. Every
 *   `Self` in a clause is its declaration's own, the subject its parts share.
 * - What a trait extends through its parts is their own tables' (`withExtendedTraits`), so a cycle
 *   is the tables' (5959, at each member's clause), each member seeing the others extend nothing; a
 *   shape's, the declared shapes' table's (5839).
 * - A shape's parts meet into the shape it declares, entry by entry, each `[_]` asking the fields the
 *   others' entries don't name. A field they ask for what no struct stores is reported at the clause,
 *   as a condition no type meets is (5834), where its own entry alone doesn't: beside the emptiness
 *   every condition is judged by, a known type surely missing what an extended `[_]` asks of it
 *   (`missesTraits`).
 */

import { distinctItems } from '../../../../../../foundation/structures/equality.ts';
import type { ModuleId } from '../../../../../program/module-ids.ts';
import type {
  ShapeDeclaration,
  TraitDeclaration,
} from '../../../../../syntax/declarations/type-declarations.ts';
import { partsOf } from '../../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../../syntax/types/index.ts';
import { unparenthesizedType } from '../../../../../syntax/types/readings.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { anyOf } from '../../../../types/algebra/index.ts';
import { conditionOf, shapeOf } from '../../../../types/conditions/condition/index.ts';
import {
  distributedConjunction,
  distributedOf,
} from '../../../../types/conditions/reading/distributed.ts';
import { shapeEntryOf } from '../../../../types/conditions/reading/guarantees.ts';
import { sameTraitBound } from '../../../../types/identity/identity.ts';
import { isKnown } from '../../../../types/parts/knowing.ts';
import { resolveTraitBound } from '../../../../types/traits/trait-bounds/index.ts';
import { mayHold } from '../../../../types/type/answers.ts';
import type {
  Condition,
  Conjunction,
  Shape,
  ShapeEntry,
} from '../../../../types/type/conditions/conditions.ts';
import { parameterType, type TraitBound } from '../../../../types/type/index.ts';
import type { TypeRules } from '../../../../types/type/type-rules.ts';
import { operandOf } from '../../../../types/written/names/operand-kinds.ts';
import { writtenInOf } from '../../../../types/written/names/written-in.ts';
import { isUninhabited } from '../checks/emptiness.ts';
import { resolveShape } from '../reading.ts';
import { namedShape } from '../shapes/named-shapes.ts';
import { type Reading, readingIn } from '../site-reading.ts';
import { withExtendedTraits } from './extended-traits.ts';
import { type ClauseOperand, joinsAlternatives, operandsOf } from './operands.ts';

/** The operands joining alternatives, `A | B` and `A?`, which an `extends` doesn't take. */
const alternativeKinds: ReadonlySet<TypeNode['kind']> = new Set(['UnionType', 'OptionalType']);

/** A trait's or a shape's declaration, whose head may name what it extends. */
type ExtendingDeclaration = TraitDeclaration | ShapeDeclaration;

/**
 * What `declaration` extends, each part met as it is written: a trait's trait bounds, a shape's
 * shapes on its own `Self`. Reports the clause's own errors.
 */
function extendedParts(
  checker: CheckerContext,
  declaration: ExtendingDeclaration,
): readonly (TraitBound | Shape)[] {
  const clause = declaration.extends;
  if (clause === undefined) {
    return [];
  }
  const module = checker.moduleOf(declaration);
  if (joinsAlternatives(clause)) {
    checker.report(module, checkerDiagnostics.clauseAlternatives(clause.span, 'extends'));
    return [];
  }
  const reading = clauseReading(checker, module, declaration);
  const declared = declaration.kind === 'TraitDeclaration' ? 'trait' : 'shape';
  return partsOf(clause).flatMap((part) =>
    operandsOf(part).flatMap((operand) => extendedPart(reading, declared, operand)),
  );
}

/** What one operand of a trait's (`declared`) or a shape's clause adds; reported where it adds none. */
function extendedPart(
  reading: Reading,
  declared: 'trait' | 'shape',
  { operand: node, at }: ClauseOperand,
): readonly (TraitBound | Shape)[] {
  const { checker, module } = reading;
  if (alternativeKinds.has(unparenthesizedType(node).kind)) {
    checker.report(module, checkerDiagnostics.clauseAlternatives(at, 'extends'));
    return [];
  }
  const operand = operandOf(writtenInOf(checker, module), node);
  if (operand === undefined) {
    // A name naming nothing was reported where it is written.
    return [];
  }
  if (declared === 'trait' && operand.kind === 'trait') {
    const bound = resolveTraitBound(checker, module, operand, {
      selfOf: reading.selfOf,
      argumentType: reading.resolve,
    });
    return bound === undefined ? [] : [bound];
  }
  const named = operand.kind === 'shape' && 'declaration' in operand.written;
  if (declared === 'shape' && named) {
    return [namedShape(reading, operand.written)];
  }
  const found = operand.kind === 'shape' && !named ? 'braces' : (`a ${operand.kind}` as const);
  checker.report(module, checkerDiagnostics.extendsOtherKind(at, declared, found));
  return [];
}

/** Reading `declaration`'s clause: every `Self` in it `declaration`'s, the subject its parts share. */
function clauseReading(
  checker: CheckerContext,
  module: ModuleId,
  declaration: ExtendingDeclaration,
): Reading {
  return readingIn(checker, module, { selfOf: () => parameterType(declaration) });
}

/**
 * What `declaration` extends, transitively, each once, in its own type parameters and `Self`: its
 * parts, and what each extends.
 */
export function resolveExtendedTraits(
  checker: CheckerContext,
  declaration: TraitDeclaration,
): readonly TraitBound[] {
  const self = parameterType(declaration);
  return distinctItems(
    extendedParts(checker, declaration)
      .filter((part): part is TraitBound => 'trait' in part)
      .flatMap((bound) => withExtendedTraits(checker, bound, () => self)),
    sameTraitBound,
  ).filter((bound) => bound.trait !== declaration);
}

/**
 * The shape `declaration` declares: its own entries met with each shape it extends (the banner);
 * its fields' and clause's mistakes reported, a field the parts ask for what no struct stores at the
 * clause, where its own entry alone asks for something.
 */
export function resolveDeclaredShape(
  checker: CheckerContext,
  declaration: ShapeDeclaration,
): Shape {
  const module = checker.moduleOf(declaration);
  const own = resolveShape(readingIn(checker, module), declaration.fields);
  const extended = extendedParts(checker, declaration).filter(
    (part): part is Shape => 'entries' in part,
  );
  if (extended.length === 0) {
    return own;
  }
  const rules = checker.typeRules;
  const met = conditionOf(
    [own, ...extended].map((part) => ({ shape: part })),
    rules,
  );
  const shape = distributedOf(met)[0]?.shape ?? shapeOf([], undefined, rules);
  const storesNone = (entry: ShapeEntry | undefined) =>
    entry !== undefined && asksForNone(entry.condition, rules);
  if (
    declaration.extends !== undefined &&
    shape.entries.some((entry) => storesNone(entry) && !storesNone(shapeEntryOf(own, entry.field)))
  ) {
    checker.report(module, checkerDiagnostics.uninhabitedCondition(declaration.extends.span));
  }
  return shape;
}

/**
 * Whether no struct stores a field whose type `condition` asks for: none meets it
 * (`isUninhabited`), or every alternative fixes it to a known type surely missing its traits.
 */
function asksForNone(condition: Condition, rules: TypeRules): boolean {
  return (
    isUninhabited(condition, rules) ||
    condition.alternatives.every((alternative) =>
      distributedConjunction(alternative).every((conjunction) => missesTraits(conjunction, rules)),
    )
  );
}

/**
 * Whether the one known type `conjunction` fixes its subject to surely misses what its traits ask:
 * a nominal or a primitive type, by `exactly`, or by `within`, which no other type with values is
 * but its literals, and they meet what it meets. A trait whose arguments name a type not known yet
 * is left out. No part of the emptiness every condition is judged by (checks/emptiness.ts): a bound
 * writing `Point & Named` says nothing, as conformance tests state; only a shape's `extends` asks it,
 * where `[_]: Encodable` reaches an own `qty: Slot<Int>` (§8.6).
 */
function missesTraits({ within, exactly, traits }: Conjunction, rules: TypeRules): boolean {
  const type = exactly ?? within;
  const asked = traits.filter((bound) => bound.arguments.every(isKnown));
  return (
    type !== undefined &&
    asked.length > 0 &&
    (type.kind === 'nominal' || type.kind === 'primitive') &&
    isKnown(type) &&
    !mayHold(rules.meets(type, anyOf(asked, rules)), 'holds')
  );
}
