/**
 * Targets as written (§4.5): what an assignment's target takes its value apart into, and which
 * targets name no variable, so the binder, the checker and lowering read one destructuring. What
 * declares targets is in declared-targets.ts.
 */

import { isUnnamed } from '../../../foundation/language/names/naming.ts';
import { isPlace } from '../expressions/access/places.ts';
import type { Expression } from '../expressions/index.ts';
import { unparenthesized } from '../expressions/index.ts';
import { itemName, itemValue, type StructLiteral } from '../expressions/structs/index.ts';
import { unparenthesizedPattern } from '../patterns/readings.ts';
import type { SyntaxTree } from '../tree/index.ts';
import type { Identifier } from '../tree/node.ts';
import type { AnchoredSpan } from '../tree/positions.ts';
import { ancestorsOf } from '../tree/traversal.ts';
import type { VariableDeclaration } from './index.ts';

/**
 * What a target takes its value apart into, as written (§4.5): a tuple's elements, or a struct's
 * items, each a target of its own. A declaration's targets are patterns and an assignment's are
 * expressions, but both read as one of these, which the checker takes apart by one walk. Only an
 * assignment's target is a struct's, the literal it is written as, a pattern's struct being taken
 * apart by its pattern's own walk.
 */
export type Destructuring<Target> =
  | { readonly kind: 'tuple'; readonly elements: readonly Target[]; readonly span: AnchoredSpan }
  | {
      readonly kind: 'struct';
      readonly literal: StructLiteral;
      /** The literal's items, each with its target as the reader prepared it. */
      readonly items: readonly FieldTarget<Target>[];
    };

/** A struct target's item: the field it names, none when positional (§5.2), and its target. */
export interface FieldTarget<Target> {
  readonly name: Identifier | undefined;
  readonly span: AnchoredSpan;
  readonly target: Target;
}

/**
 * What an assignment's target takes its value apart into, each part without its parentheses;
 * undefined for a target naming one place. A struct target's item takes the field it gives as a
 * literal's item does, and the shorthand `first` assigns the variable `first`.
 */
export function destructuringOf(target: Expression): Destructuring<Expression> | undefined {
  const bare = unparenthesized(target);
  switch (bare.kind) {
    case 'Tuple':
      return { kind: 'tuple', elements: bare.elements.map(unparenthesized), span: bare.span };
    case 'StructLiteral':
      return {
        kind: 'struct',
        literal: bare,
        items: bare.items.flatMap((item) =>
          item.kind === 'FieldInitializer' || item.kind === 'PositionalInitializer'
            ? [{ name: itemName(item), span: item.span, target: unparenthesized(itemValue(item)) }]
            : [],
        ),
      };
    default:
      return undefined;
  }
}

/**
 * What may stand left of `=` (§7.1, §4.5): a place, or a tuple or struct literal made of targets,
 * parenthesized or not; a struct's positional value needs the parentheses (§5.2).
 */
export function isTarget(target: Expression): boolean {
  const bare = unparenthesized(target);
  const itemsOnly =
    bare.kind !== 'StructLiteral' ||
    bare.items.every(
      (item) => item.kind === 'FieldInitializer' || item.kind === 'PositionalInitializer',
    );
  if (!itemsOnly) {
    return false;
  }
  return destructures(bare) ? targetParts(bare).every(isTarget) : isPlace(bare);
}

/**
 * Whether an assignment's target takes its value apart, a tuple or struct literal of targets,
 * parenthesized or not, rather than naming one place (§4.5).
 */
export function destructures(target: Expression): boolean {
  return destructuringOf(target) !== undefined;
}

/** An assignment to `_` discards its value (§4.5, §16). */
export function isUnnamedTarget(target: Expression): boolean {
  const bare = unparenthesized(target);
  return bare.kind === 'Identifier' && isUnnamed(bare.text);
}

/**
 * The targets a destructuring target is made of, each without its parentheses: a tuple's
 * elements, or the values of a struct literal's items; none for a place.
 */
export function targetParts(target: Expression): readonly Expression[] {
  const destructuring = destructuringOf(target);
  switch (destructuring?.kind) {
    case 'tuple':
      return destructuring.elements;
    case 'struct':
      return destructuring.items.map((item) => item.target);
    default:
      return [];
  }
}

/** Whether `node` is `target`, or a target `target` takes apart into at any depth (§4.5). */
export function takesApartInto(target: Expression, node: Expression): boolean {
  const bare = unparenthesized(target);
  return bare === node || targetParts(bare).some((part) => takesApartInto(part, node));
}

/**
 * A declaration binding the entire initializer to one name. Parentheses preserve that binding
 * (§4.5).
 */
export function wholeBindingName({ targets }: VariableDeclaration): Identifier | undefined {
  const only = targets.length === 1 ? targets[0] : undefined;
  const pattern = only && unparenthesizedPattern(only);
  return pattern?.kind === 'NamePattern' &&
    pattern.path.length === 1 &&
    pattern.typeArguments.length === 0
    ? pattern.path[0]
    : undefined;
}

/**
 * Whether `place` is written whole by an `=` assignment in `tree`: one of its targets, or a part of
 * a destructuring one, never read first, as `x op= v` reads its target (§10.2).
 */
export function writtenWhole(tree: SyntaxTree, place: Expression): boolean {
  const assignment = ancestorsOf(tree, place).find((node) => node.kind === 'Assignment');
  return (
    assignment?.kind === 'Assignment' &&
    assignment.operator === '=' &&
    assignment.targets.some((target) => placesWritten(target).includes(place))
  );
}

/** The places `target` writes: itself unparenthesized, or those of each part it takes apart. */
function placesWritten(target: Expression): readonly Expression[] {
  return destructures(target)
    ? targetParts(target).flatMap(placesWritten)
    : [unparenthesized(target)];
}
