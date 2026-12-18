/**
 * `any(A & B)` written as a type (§8.3): a set of trait bounds, each trait's `Self` its own,
 * standing for the type of the value inside. Each operand is read as `extends` reads one, a trait,
 * a shape or a struct type's shape (reading.ts); the shapes, met into one, are taken as the traits
 * they convert to (proposal 22 Rule 1, shapes/shape-traits.ts). A value of an `any` type is
 * used through its traits with its own type known only when it runs, so every trait must be
 * object safe (types/traits/object-safety.ts), the traits a trait extends too, and no declared one
 * may be named twice in one `any(…)`, though one may name a trait another extends. Object safety
 * reads the trait's signatures, which may be the one resolving this type (`fn grow(self: Self) ->
 * any Shape`), so it is a noted check, run once the module's signatures settle
 * (types/written/resolve-type.ts); an unsafe trait still makes its `any` type, reported. It is
 * built as every `any` type is (types/algebra/index.ts `anyOf`): a set, a
 * trait bound the others imply dropped (§8.3); so a meet of two (`any(Conv<Int>) &
 * any(Conv<String>)`) may hold one trait twice, which no `any(…)` writes.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { anyOf } from '../../../types/algebra/index.ts';
import { conditionOf, mostAlternatives } from '../../../types/conditions/condition/index.ts';
import { distributedOf } from '../../../types/conditions/reading/distributed.ts';
import { writtenTraitBounds } from '../../../types/identity/trait-bound-sets.ts';
import type { Shape } from '../../../types/type/conditions/conditions.ts';
import type { TraitBound, Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { traitNameOf } from '../../../types/type/traits/trait.ts';
import { isTooLarge, resolveAnyOperand } from './reading.ts';
import { type ShapeConversion, shapeTraits } from './shapes/shape-traits.ts';
import { readingIn } from './site-reading.ts';

/**
 * The type `any` followed by `operands` denotes in `module`, their type arguments resolved by
 * `argumentType`; the error type after a report.
 */
export function resolveAnyType(
  checker: CheckerContext,
  module: ModuleId,
  operands: readonly TypeNode[],
  argumentType: (argument: TypeNode) => Type,
): Type {
  const reading = readingIn(checker, module, { resolve: argumentType });
  const declared: TraitBound[] = [];
  const shapes: { readonly shape: Shape; readonly node: TypeNode }[] = [];
  for (const node of operands) {
    // `any` takes no `|`, so its operand is one conjunction; none where its report was made.
    const [read] = distributedOf(resolveAnyOperand(reading, node));
    if (read === undefined || (read.traits.length === 0 && read.shape === undefined)) {
      return errorType;
    }
    for (const traitBound of read.traits) {
      if (!admitted(checker, module, { declared, traitBound, node })) {
        return errorType;
      }
      declared.push(traitBound);
    }
    if (read.shape !== undefined) {
      shapes.push({ shape: read.shape, node });
    }
  }
  const converted = convertedTraitBounds(checker, module, shapes);
  return converted === undefined
    ? errorType
    : anyOf([...declared, ...converted], checker.typeRules);
}

/**
 * Whether `traitBound`, written at `node`, may join `declared`; reported where it may not. Its
 * object safety is noted, to check once signatures settle.
 */
function admitted(
  checker: CheckerContext,
  module: ModuleId,
  {
    declared,
    traitBound,
    node,
  }: {
    readonly declared: readonly TraitBound[];
    readonly traitBound: TraitBound;
    readonly node: TypeNode;
  },
): boolean {
  const name = traitNameOf(traitBound.trait);
  if (
    traitBound.through === undefined &&
    writtenTraitBounds(declared).some((each) => each.trait === traitBound.trait)
  ) {
    checker.report(module, checkerDiagnostics.repeatedTrait(node.span, name));
    return false;
  }
  checker.noteCheck(module, { kind: 'objectSafe', at: node.span, traitBound });
  return true;
}

/**
 * The traits the `shapes` written, met into one, convert to; undefined after a report at the first
 * of them, naming what refuses.
 */
function convertedTraitBounds(
  checker: CheckerContext,
  module: ModuleId,
  shapes: readonly { readonly shape: Shape; readonly node: TypeNode }[],
): readonly TraitBound[] | undefined {
  const [first] = shapes;
  if (first === undefined) {
    return [];
  }
  const rules = checker.typeRules;
  const met = conditionOf(
    shapes.map(({ shape }) => ({ shape })),
    rules,
  );
  if (isTooLarge(met)) {
    checker.report(module, checkerDiagnostics.conditionTooLarge(first.node.span, mostAlternatives));
    return undefined;
  }
  const [metShape] = distributedOf(met);
  const converted =
    metShape?.shape === undefined ? ({ kind: 'empty' } as const) : shapeTraits(metShape.shape);
  if (converted.kind === 'converted') {
    return converted.traitBounds;
  }
  checker.report(module, refusal(first.node, converted));
  return undefined;
}

/** The report of a shape `any` refuses, at `node`. */
function refusal(node: TypeNode, refused: Exclude<ShapeConversion, { kind: 'converted' }>) {
  switch (refused.kind) {
    case 'entry':
      return checkerDiagnostics.entryNotConverted(node.span, refused.field, refused.namesSelf);
    case 'others':
      return checkerDiagnostics.othersNotConverted(node.span);
    case 'empty':
      return checkerDiagnostics.noFieldConverted(node.span);
    default: {
      const unhandled: never = refused;
      return unhandled;
    }
  }
}
