/**
 * Where a place is, as places (index.ts) locate it, and loading or writing the value there: a
 * Definition place, or steps past a switch the place's own values decide (`switched`), the field a
 * key of several names names (keyed-fields.ts) or the `any` member a union value's variant holds a
 * narrowed member in (members/held-steps.ts), each case reaching its place and the steps past it,
 * a value loaded from a case converted into the place's type, one written into a case's own.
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
import type { TypedValue } from '../../context.ts';
import { fittedIn } from '../../functions/fits/index.ts';
import type { HeldPath } from '../../values/members/held-steps.ts';
import { onEachMember } from '../../values/variant-values.ts';
import type { FlowWriter } from '../writer.ts';
import { eachKeyedField, type KeyedField } from './keyed-fields.ts';

/**
 * Where a place is: a Definition place (`place`), whether behind a handle; or `path` past the place
 * in `within` that a switch at the time of each access picks (`eachCase`).
 */
export type Location =
  | { readonly kind: 'place'; readonly place: DefinitionPlace; readonly behind: boolean }
  | {
      readonly kind: 'switched';
      readonly within: Location;
      readonly path: readonly PlaceStep[];
      readonly eachCase: (span: AnchoredSpan, visit: (each: SwitchedCase) => void) => void;
    };

/** A case of a switched place: the steps from what it is within to its place, and its type. */
interface SwitchedCase {
  readonly steps: readonly PlaceStep[];
  readonly type: Type;
}

type SwitchedLocation = Extract<Location, { readonly kind: 'switched' }>;

/** Steps past the field of the struct at `within` that `keyed`'s key value names. */
export function keyedLocation(
  writer: FlowWriter,
  within: Location,
  keyed: KeyedField,
): SwitchedLocation {
  return {
    kind: 'switched',
    within,
    path: [],
    eachCase: (span, visit) =>
      eachKeyedField(writer.context, keyed, span, (field, position) =>
        visit({ steps: [{ kind: 'field', field: position }], type: field.type }),
      ),
  };
}

/**
 * Steps past `member`, which the union value at `within` holds in the `any` member its variant
 * says (`held`): the union loaded and switched on, the variants no case names never running.
 */
export function heldLocation(
  writer: FlowWriter,
  within: Location,
  {
    held,
    member,
  }: { readonly held: Extract<HeldPath, { kind: 'byVariant' }>; readonly member: Type },
): SwitchedLocation {
  const { union, cases } = held;
  const caseOf = (variant: Type) => cases.find((each) => sameNormalForm(each.variant, variant));
  return {
    kind: 'switched',
    within,
    path: [],
    eachCase: (span, visit) => {
      const on = loadAt(writer, within, union, span);
      onEachMember(writer.context, { register: on, type: union }, span, {
        each: (variant) =>
          visit({
            steps: caseOf(variant)?.steps ?? unreachable('A case never runs.'),
            type: member,
          }),
        runs: (variant) => caseOf(variant) !== undefined,
      });
      writer.context.code.letGo([on], span);
    },
  };
}

/**
 * Runs `visit` at the place of each case of the switched place `located`, with the type held there:
 * the case's own, or past steps every case shares, the one type `located` holds.
 */
function eachSwitchedPlace(
  { location, type }: Located & { readonly location: SwitchedLocation },
  span: AnchoredSpan,
  visit: (inner: Location, type: Type) => void,
): void {
  const { within, path, eachCase } = location;
  eachCase(span, (each) =>
    visit(deeper(within, [...each.steps, ...path]), path.length === 0 ? each.type : type),
  );
}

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
    case 'switched':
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
  if (location.kind === 'switched') {
    const dst = code.allocate(tables.types.reference(type));
    eachSwitchedPlace({ location, type }, span, (inner, held) => {
      const value = { register: loadAt(writer, inner, held, span), type: held };
      const src = code.take(fittedIn(writer.context, value, type, span), span);
      code.emit({ kind: 'move', span, dst, src });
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

/**
 * Writes `value` converted into the type held at the place `located`: its own type, or for a
 * switched place each case's, so a value of a key's joined type goes into each field as that field.
 */
export function writeFitted(
  writer: FlowWriter,
  { location, type }: Located,
  value: TypedValue,
  span: AnchoredSpan,
): void {
  if (location.kind !== 'switched') {
    writeAt(writer, { location, type }, fittedIn(writer.context, value, type, span), span);
    return;
  }
  // Each case writes the value converted into its own type, so none moves it out.
  writer.context.code.pin(value.register);
  eachSwitchedPlace({ location, type }, span, (inner, held) =>
    writeFitted(writer, { location: inner, type: held }, value, span),
  );
}

/** Writes `value` at the place `located`: behind a handle, into its value as it stands now. */
export function writeAt(
  writer: FlowWriter,
  located: Located,
  value: Register,
  span: AnchoredSpan,
): void {
  const { location } = located;
  if (location.kind === 'switched') {
    // Each case writes the value, so none moves it out.
    writer.context.code.pin(value);
    eachSwitchedPlace({ location, type: located.type }, span, (inner, type) =>
      writeAt(writer, { location: inner, type }, value, span),
    );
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
