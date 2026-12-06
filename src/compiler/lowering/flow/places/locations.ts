/**
 * Where a place is, as places (index.ts) locate it, and loading or writing the value there: a
 * Definition place, or steps past a switch the place's own values decide (`switched`), the field a
 * key of several names names (keyed-fields.ts) or the `any` member a union value's variant holds a
 * narrowed member in (members/held-steps.ts). A switched place is data, what it switches on and
 * each member's case, so a load is the union switch `eachVariant` writes, each case's value
 * converted into the place's type, and a write is `onEachMember`'s, converted into each case's own.
 */

import type {
  Place as DefinitionPlace,
  PlaceStep,
} from '../../../../definition/instructions/places.ts';
import type { Register } from '../../../../definition/operands.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Type, UnionType } from '../../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { TypedValue } from '../../context.ts';
import { fittedIn } from '../../functions/fits/index.ts';
import { type HeldPath, heldCaseOf } from '../../values/members/held-steps.ts';
import { eachVariant, onEachMember } from '../../values/variant-values.ts';
import type { FlowWriter } from '../writer.ts';
import { fieldNamedBy, type KeyedField, keyUnion } from './keyed-fields.ts';

/**
 * Where a place is: a Definition place (`place`), whether behind a handle; or `path` past the place
 * in `within` that a switch on `on` picks at each access, a member's case reaching it (`caseOf`).
 */
export type Location =
  | { readonly kind: 'place'; readonly place: DefinitionPlace; readonly behind: boolean }
  | {
      readonly kind: 'switched';
      readonly within: Location;
      readonly path: readonly PlaceStep[];
      readonly on: SwitchSubject;
      readonly caseOf: (member: Type) => SwitchedCase | undefined;
    };

/** What a switched place switches on: a value, or the union value at its `within` as it stands. */
type SwitchSubject =
  | { readonly kind: 'value'; readonly value: TypedValue<UnionType> }
  | { readonly kind: 'within'; readonly union: UnionType };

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
  { on, key }: KeyedField,
  span: AnchoredSpan,
): SwitchedLocation {
  return {
    kind: 'switched',
    within,
    path: [],
    on: { kind: 'value', value: keyUnion(key, span) },
    caseOf: (member) => {
      const [field, position] = fieldNamedBy(writer.context, on, member, span);
      return { steps: [{ kind: 'field', field: position }], type: field.type };
    },
  };
}

/**
 * Steps past `member`, which the union value at `within` holds in the `any` member its variant
 * says (`held`): the union loaded and switched on, the variants no case names never running.
 */
export function heldLocation(
  within: Location,
  {
    held,
    member,
  }: { readonly held: Extract<HeldPath, { kind: 'byVariant' }>; readonly member: Type },
): SwitchedLocation {
  const { union, cases } = held;
  return {
    kind: 'switched',
    within,
    path: [],
    on: { kind: 'within', union },
    caseOf: (variant) => {
      const found = heldCaseOf(cases, variant);
      return found && { steps: found.steps, type: member };
    },
  };
}

/** The cases of a switched place, as `eachVariant` and `onEachMember` take them. */
interface SwitchedCases {
  readonly placeOf: (member: Type) => Located;
  readonly runs: (member: Type) => boolean;
}

/**
 * Runs `use` with the value the switched place `located` switches on, loaded where it is the one
 * at `within`, and the place of each member's case with the type held there: the case's own, or
 * past steps every case shares, the one type `located` holds, since those steps were read off that
 * type (places/index.ts) and so reach one layout whichever case runs.
 */
function overSwitch<Result>(
  writer: FlowWriter,
  { location, type }: Located & { readonly location: SwitchedLocation },
  span: AnchoredSpan,
  use: (subject: TypedValue<UnionType>, cases: SwitchedCases) => Result,
): Result {
  const { within, path, on, caseOf } = location;
  const placeOf = (member: Type): Located => {
    const each = caseOf(member) ?? unreachable('A case never runs.');
    return {
      location: deeper(within, [...each.steps, ...path]),
      type: path.length === 0 ? each.type : type,
    };
  };
  const runs = (member: Type) => caseOf(member) !== undefined;
  if (on.kind === 'value') {
    return use(on.value, { placeOf, runs });
  }
  const subject = { register: loadAt(writer, within, on.union, span), type: on.union };
  const result = use(subject, { placeOf, runs });
  writer.context.code.letGo([subject.register], span);
  return result;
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

/** The place of the value in `cell`. */
export function cellPlace(cell: Register): Location {
  return { kind: 'place', place: cellRooted(cell), behind: false };
}

/** The place of the value behind `handle`, the cell a shared struct's handle is. */
export function handlePlace(handle: Register): Location {
  return { kind: 'place', place: cellRooted(handle), behind: true };
}

/** The Definition place of the value in the cell `cell`. */
function cellRooted(cell: Register): DefinitionPlace {
  return { root: { kind: 'cell', register: cell }, path: [] };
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
    return overSwitch(writer, { location, type }, span, (subject, { placeOf, runs }) =>
      eachVariant(writer.context, subject, span, {
        result: type,
        runs,
        each: (member) => {
          const inner = placeOf(member);
          const loaded = {
            register: loadAt(writer, inner.location, inner.type, span),
            type: inner.type,
          };
          return fittedIn(writer.context, loaded, type, span);
        },
      }),
    );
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
 * A value of the place's own type fits it with no conversion.
 */
export function writeAt(
  writer: FlowWriter,
  { location, type }: Located,
  value: TypedValue,
  span: AnchoredSpan,
): void {
  if (location.kind === 'place') {
    storeAt(writer, location, fittedIn(writer.context, value, type, span), span);
    return;
  }
  // Each case writes the value converted into its own type, so none moves it out.
  writer.context.code.pin(value.register);
  overSwitch(writer, { location, type }, span, (subject, { placeOf, runs }) =>
    onEachMember(writer.context, subject, span, {
      runs,
      each: (member) => writeAt(writer, placeOf(member), value, span),
    }),
  );
}

/** Writes `value` at `location`: behind a handle, into its value as it stands now. */
function storeAt(
  writer: FlowWriter,
  location: Extract<Location, { readonly kind: 'place' }>,
  value: Register,
  span: AnchoredSpan,
): void {
  const { code } = writer.context;
  const { place } = location;
  if (place.root.kind === 'register' && place.path.length === 0) {
    code.letGo([place.root.register], span);
    code.emit({ kind: 'move', span, dst: place.root.register, src: code.take(value, span) });
  } else {
    code.emit({ kind: 'store', span, place, value: code.take(value, span) });
  }
}
