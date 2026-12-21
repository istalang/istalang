/**
 * Where each annotation the toolchain reads (`known`, the annotation model's) means something
 * (§5.5): the place each may stand at, as an annotation's check reads its place (index.ts).
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import { namesTypeParameter } from '../../../binder/entities/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type {
  AnnotationPlace,
  CheckedAnnotation,
  Known,
} from '../../surface/declared/annotations/checked-annotation.ts';
import { typesIn } from '../../surface/declared/constants/form-types.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { FieldMember } from '../../types/type/index.ts';

/** A place as its annotations' check reads it: a field's with the type it is declared with. */
export type Placed =
  | Exclude<AnnotationPlace, { readonly kind: 'field' }>
  | { readonly kind: 'field'; readonly field: FieldMember };

/**
 * What a placement reads beyond the place: whether a type has a default, where the item stands, and
 * which of the toolchain's annotations it carries beside.
 */
export interface PlaceFacts {
  readonly maySkip: (field: FieldMember) => boolean;
  /** Whether the item is the std's. */
  readonly isStd: boolean;
  /** Whether the item carries `name` too, where it means something. */
  readonly carries: (name: Known) => boolean;
}

/**
 * Where each annotation means something: `'elsewhere'` when `place` is no place for it, a
 * diagnostic at its span when the place is right but the item can't take it, else nothing.
 * Annotations the toolchain doesn't read (`any`) mean something to tools on fields, functions,
 * struct and enum declarations and constants, extern ones included (a host reads a role's title
 * there).
 */
export const placements: Record<
  Known | 'any',
  (
    place: Placed,
    facts: PlaceFacts,
  ) => 'elsewhere' | ((at: AnchoredSpan) => Diagnostic<AnchoredSpan>) | undefined
> = {
  jsonName: (place) => (place.kind === 'field' ? undefined : 'elsewhere'),
  jsonSkip: (place, { maySkip }) => {
    if (place.kind !== 'field') {
      return 'elsewhere';
    }
    return maySkip(place.field)
      ? undefined
      : (at) => checkerDiagnostics.skippedWithoutDefault(at, typeText(place.field.type));
  },
  jsonBigInt: (place) => {
    if (place.kind !== 'field') {
      return 'elsewhere';
    }
    return place.field.type.kind === 'primitive' && place.field.type.name === 'Int'
      ? undefined
      : (at) => checkerDiagnostics.bigIntNotInt(at, typeText(place.field.type));
  },
  waypoint: (place) => {
    if (place.kind !== 'statement') {
      return 'elsewhere';
    }
    return place.waits ? undefined : (at) => checkerDiagnostics.waypointWithoutWait(at);
  },
  suite: functionOnly,
  warn: functionOnly,
  blocksRelease: (place, { carries }) =>
    place.kind === 'function' && carries('warn')
      ? undefined
      : (at) => checkerDiagnostics.blocksReleaseWithoutWarn(at),
  onEmpty: (place) => (place.kind === 'alias' ? undefined : 'elsewhere'),
  onUnmet: (place) => (place.kind === 'trait' ? undefined : 'elsewhere'),
  mustUse: (place) =>
    (place.kind === 'struct' && !place.isExtern) || place.kind === 'enum' ? undefined : 'elsewhere',
  aliasFor: functionOnly,
  holds: (place, { isStd }) => {
    if (place.kind !== 'struct') {
      return 'elsewhere';
    }
    return place.isExtern && isStd ? undefined : (at) => checkerDiagnostics.holdsOutsideStd(at);
  },
  keeps: (place, { isStd }) => {
    if (place.kind !== 'function') {
      return 'elsewhere';
    }
    return isStd ? undefined : (at) => checkerDiagnostics.keepsOutsideStd(at);
  },
  unboundedSize: (place, { isStd }) => {
    if (place.kind !== 'struct') {
      return 'elsewhere';
    }
    return place.isExtern && isStd
      ? undefined
      : (at) => checkerDiagnostics.unboundedSizeOutsideStd(at);
  },
  takes: (place, context) => stdFunctionOnly(place, context, 'Takes'),
  sends: (place, context) => stdFunctionOnly(place, context, 'Sends'),
  // The compiler answers it for every declared struct and enum, so no declaration writes its own.
  typeName: () => 'elsewhere',
  any: (place) =>
    place.kind === 'field' ||
    place.kind === 'function' ||
    place.kind === 'struct' ||
    place.kind === 'enum' ||
    place.kind === 'constant'
      ? undefined
      : 'elsewhere',
};

function functionOnly(place: Placed): 'elsewhere' | undefined {
  return place.kind === 'function' ? undefined : 'elsewhere';
}

/** Where `@<name>`, a claim about natives, stands: on a function of the std alone. */
function stdFunctionOnly(place: Placed, { isStd }: PlaceFacts, name: string) {
  if (place.kind !== 'function') {
    return 'elsewhere';
  }
  return isStd
    ? undefined
    : (at: AnchoredSpan) => checkerDiagnostics.stdFunctionClaimOutsideStd(at, name);
}

/** How a diagnostic names `place`. */
export function placeText(place: Placed): string {
  switch (place.kind) {
    case 'field':
      return 'a field';
    case 'function':
      return 'a function';
    case 'constant':
      return place.isExtern ? 'an extern constant' : 'a constant';
    case 'struct':
      return place.isExtern ? 'an extern struct' : 'a struct declaration';
    case 'enum':
      return 'an enum declaration';
    case 'trait':
      return 'a trait';
    case 'shape':
      return 'a shape';
    case 'alias':
      return 'a type alias';
    case 'statement':
      return 'a statement';
    case 'other':
      return place.description;
    default: {
      const unhandled: never = place;
      return unhandled;
    }
  }
}

/**
 * A field or function annotation is shared by all its instances. A callback can mention a
 * declaration parameter only inside its code, even when its signature is already concrete.
 */
export function instanceDependent(
  checker: CheckerContext,
  module: ModuleId,
  annotation: CheckedAnnotation,
): boolean {
  if (typesIn(annotation.form).some((part) => openKeysIn(part).length > 0)) {
    return true;
  }
  // A type test such as `1 is T` can read T without making any value or call of type T.
  // Inspect bound references in the deferred code, ignoring parameters it declares itself.
  const nodes = nodesUnder(checker.inputs.treeOf(module), annotation.node);
  if (!nodes.some((node) => node.kind === 'Lambda')) {
    return false;
  }
  const declaredHere = new Set(nodes.filter((node) => node.kind === 'TypeBinder'));
  return nodes.some((node) => {
    const bound = node.kind === 'Identifier' ? checker.bindings.entityOf(module, node) : undefined;
    return (
      bound?.kind === 'self' || (namesTypeParameter(bound) && !declaredHere.has(bound.declaration))
    );
  });
}
