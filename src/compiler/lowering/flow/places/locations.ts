/**
 * Where a place is, as places (index.ts) locate it, and loading or writing the value there: a
 * Definition place, or steps past a switch the place's own values decide, the field a key of
 * several names names (keyed-fields.ts) or the `any` member a union value's variant holds a
 * narrowed member in (members/held-steps.ts), each case reaching its place and the steps past it.
 */

import type {
  Place as DefinitionPlace,
  PlaceStep,
} from '../../../../definition/instructions/places.ts';
import type { Register } from '../../../../definition/operands.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { sameNormalForm } from '../../../checker/types/identity/identity.ts';
import type { Type } from '../../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { HeldPath } from '../../values/members/held-steps.ts';
import { onEachMember } from '../../values/variant-values.ts';
import type { FlowWriter } from '../writer.ts';
import { eachKeyedField, type KeyedField } from './keyed-fields.ts';

/**
 * Where a place is: a Definition place (`place`), whether behind a handle; steps past the field of
 * `within` a key's value names; or steps past the member the union value at `within` holds in the
 * `any` member its variant says (`HeldPath`).
 */
export type Location =
  | { readonly kind: 'place'; readonly place: DefinitionPlace; readonly behind: boolean }
  | {
      readonly kind: 'keyed';
      readonly within: Location;
      readonly keyed: KeyedField;
      readonly path: readonly PlaceStep[];
    }
  | ({ readonly within: Location; readonly path: readonly PlaceStep[] } & Extract<
      HeldPath,
      { readonly kind: 'byVariant' }
    >);

/** A place located, and the type of the value it holds. */
export interface Located {
  readonly location: Location;
  readonly type: Type;
}
/** `location`, `steps` deeper. */
export function deeper(location: Location, steps: readonly PlaceStep[]): Location {
  switch (location.kind) {
    case 'place':
      return {
        ...location,
        place: { ...location.place, path: [...location.place.path, ...steps] },
      };
    case 'keyed':
    case 'byVariant':
      return { ...location, path: [...location.path, ...steps] };
    default: {
      const unhandled: never = location;
      return unhandled;
    }
  }
}

/** The place of the value in `cell`, behind a handle or not. */
export function cellPlace(cell: Register, behind = false): Location {
  return { kind: 'place', place: { root: { kind: 'cell', register: cell }, path: [] }, behind };
}

/** A fresh register owning another holder of the value of `type` at `location`, as it stands now. */
export function loadAt(
  writer: FlowWriter,
  location: Location,
  type: Type,
  span: AnchoredSpan,
): Register {
  const { code, tables } = writer.context;
  if (location.kind === 'keyed') {
    return unreachable('A field a key of several names is loaded only by a read.');
  }
  if (location.kind === 'byVariant') {
    const dst = code.allocate(tables.types.reference(type));
    eachHeld(writer, location, span, (inner) => {
      code.emit({
        kind: 'move',
        span,
        dst,
        src: code.take(loadAt(writer, inner, type, span), span),
      });
    });
    return dst;
  }
  const { place } = location;
  if (place.root.kind === 'register' && place.path.length === 0) {
    return code.copy(place.root.register, span);
  }
  const dst = code.allocate(tables.types.reference(type));
  code.emit({ kind: 'load', span, dst, place });
  return dst;
}

/** Writes `value` at `location`: behind a handle, into its value as it stands now. */
export function writeAt(
  writer: FlowWriter,
  location: Location,
  value: Register,
  span: AnchoredSpan,
): void {
  if (location.kind === 'keyed') {
    // Each case writes the value, so none moves it out.
    writer.context.code.pin(value);
    eachKeyedField(writer.context, location.keyed, span, (_, position) =>
      writeAt(
        writer,
        deeper(location.within, [{ kind: 'field', field: position }, ...location.path]),
        value,
        span,
      ),
    );
    return;
  }
  if (location.kind === 'byVariant') {
    // Each case writes the value, so none moves it out.
    writer.context.code.pin(value);
    eachHeld(writer, location, span, (inner) => writeAt(writer, inner, value, span));
    return;
  }
  const { code } = writer.context;
  const { place } = location;
  if (place.root.kind === 'register' && place.path.length === 0) {
    code.letGo([place.root.register], span);
    code.emit({ kind: 'move', span, dst: place.root.register, src: code.take(value, span) });
  } else {
    code.emit({ kind: 'store', span, place, value: code.take(value, span) });
  }
}

/**
 * Switches on the variant of the union value at `location.within`, each `any` member that may hold
 * the member running `visit` at the member's place there, the others never running.
 */
function eachHeld(
  writer: FlowWriter,
  location: Extract<Location, { readonly kind: 'byVariant' }>,
  span: AnchoredSpan,
  visit: (inner: Location) => void,
): void {
  const { code } = writer.context;
  const { within, union, cases, path } = location;
  const on = loadAt(writer, within, union, span);
  const caseOf = (variant: Type) => cases.find((each) => sameNormalForm(each.variant, variant));
  onEachMember(writer.context, { register: on, type: union }, span, {
    each: (variant) =>
      visit(
        deeper(within, [...(caseOf(variant)?.steps ?? unreachable('A case never runs.')), ...path]),
      ),
    runs: (variant) => caseOf(variant) !== undefined,
  });
  code.letGo([on], span);
}
