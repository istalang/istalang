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
 *   others' entries don't name. A field they ask for what no type with values meets, as `[_]:
 *   Encodable` of an own `qty: Slot<Int>`, is reported at the clause, as any condition no type meets
 *   is (5834), where its own entry alone doesn't ask for that.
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
import { conditionOf, shapeOf } from '../../../../types/conditions/condition/index.ts';
import { distributedOf } from '../../../../types/conditions/reading/distributed.ts';
import { shapeEntryOf } from '../../../../types/conditions/reading/guarantees.ts';
import { sameTraitBound } from '../../../../types/identity/identity.ts';
import { resolveTraitBound } from '../../../../types/traits/trait-bounds/index.ts';
import type { Shape, ShapeEntry } from '../../../../types/type/conditions/conditions.ts';
import { parameterType, type TraitBound } from '../../../../types/type/index.ts';
import { type Operand, operandOf } from '../../../../types/written/names/operand-kinds.ts';
import { writtenInOf } from '../../../../types/written/names/written-in.ts';
import { isUninhabited } from '../checks/emptiness.ts';
import { resolveShape } from '../reading.ts';
import { namedShape } from '../shapes/named-shapes.ts';
import { type Reading, readingIn } from '../site-reading.ts';
import { withExtendedTraits } from './extended-traits.ts';
import { joinsAlternatives, operandsOf } from './operands.ts';

/** The operands joining alternatives, `A | B` and `A?`, which an `extends` doesn't take. */
const alternativeKinds: ReadonlySet<TypeNode['kind']> = new Set(['UnionType', 'OptionalType']);

/** A trait's or a shape's declaration, whose head may name what it extends. */
type ExtendingDeclaration = TraitDeclaration | ShapeDeclaration;

/**
 * What a clause's operand adds, as `take` reads it: a trait bound on a trait, a shape on a shape;
 * undefined for an operand of another kind, which the clause doesn't take.
 */
type PartTaking<Part> = (reading: Reading, operand: Operand) => readonly Part[] | undefined;

/** What `declaration` extends, each part as `take` reads it. Reports the clause's own errors. */
function extendedParts<Part>(
  checker: CheckerContext,
  declaration: ExtendingDeclaration,
  take: PartTaking<Part>,
): readonly Part[] {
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
    operandsOf(part).flatMap(({ operand: node, at }) => {
      if (alternativeKinds.has(unparenthesizedType(node).kind)) {
        checker.report(module, checkerDiagnostics.clauseAlternatives(at, 'extends'));
        return [];
      }
      const operand = operandOf(writtenInOf(checker, module), node);
      if (operand === undefined) {
        // A name naming nothing was reported where it is written.
        return [];
      }
      const taken = take(reading, operand);
      if (taken === undefined) {
        checker.report(module, checkerDiagnostics.extendsOtherKind(at, declared, kindOf(operand)));
        return [];
      }
      return taken;
    }),
  );
}

/** How a report names an operand of a kind a clause doesn't take. */
function kindOf(operand: Operand): 'a trait' | 'a shape' | 'a type' | 'braces' {
  if (operand.kind === 'shape') {
    return 'declaration' in operand.written ? 'a shape' : 'braces';
  }
  return `a ${operand.kind}`;
}

/** A trait's part: a declared trait, as a bare bound (the banner); none after a report. */
const traitPart: PartTaking<TraitBound> = (reading, operand) => {
  if (operand.kind !== 'trait') {
    return;
  }
  const bound = resolveTraitBound(reading.checker, reading.module, operand, {
    selfOf: reading.selfOf,
    argumentType: reading.resolve,
  });
  return bound === undefined ? [] : [bound];
};

/** A shape's part: a declared shape, on the extending shape's `Self`. */
const shapePart: PartTaking<Shape> = (reading, operand) =>
  operand.kind === 'shape' && 'declaration' in operand.written
    ? [namedShape(reading, operand.written)]
    : undefined;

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
    extendedParts(checker, declaration, traitPart).flatMap((bound) =>
      withExtendedTraits(checker, bound, () => self),
    ),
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
  const extended = extendedParts(checker, declaration, shapePart);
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
    entry !== undefined && isUninhabited(entry.condition, rules);
  if (
    declaration.extends !== undefined &&
    shape.entries.some((entry) => storesNone(entry) && !storesNone(shapeEntryOf(own, entry.field)))
  ) {
    checker.report(module, checkerDiagnostics.uninhabitedCondition(declaration.extends.span));
  }
  return shape;
}
