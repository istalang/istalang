/**
 * A component's prop kinds. A prop is reactive (`Reactive<T>` in ista), given as the zod schema of
 * what it holds as it arrives drawn (`istalang/json`'s JSON: an `Int` a `bigint`, an enum
 * `{ _type }`, a struct an object, none `null`), so `z.output` of a prop is its drawn type with no
 * mapping of its own, unless it is `editable` (an input's value, which an edit sets), an `action` (what
 * a press does) or `nested` (components below it: a container's children, or a slot such as a card's
 * `actions`).
 *
 * - **One kind holds components,** whatever it is called, so the renderer reaches every node below
 *   one alike (its text, its events). At most one is `trailing`, declared last: the constructor's
 *   trailing block (`card("x") {[ … ]}`); the others are named parameters, empty by default.
 * - An editable or an action may be `optional` (a table's selection, a card that isn't pressable): none in
 *   ista, `null` drawn. An optional editable never holds a value that may be none itself, which would
 *   cross as the same `null` (schema.ts refuses one).
 */

import { z } from 'zod';

/** An input's value, an `Editable<T>` in ista: drawn as its value, set by an edit at its path. */
export interface Editable<T extends z.ZodType = z.ZodType, O extends boolean = boolean> {
  readonly kind: 'editable';
  readonly value: T;
  readonly optional: O;
}

/** What a press does, an `Action<E>` in ista: drawn as `true`, run by a press at its path. */
interface Pressed<O extends boolean = boolean> {
  readonly kind: 'action';
  readonly optional: O;
}

/** Components below, an `Array<Node<E>>` in ista, each drawn as its own node. */
interface Nested {
  readonly kind: 'nested';
  readonly trailing: boolean;
}

interface Optional<O extends boolean> {
  readonly optional?: O;
}

export const editable = <T extends z.ZodType, const O extends boolean = false>(
  value: T,
  { optional = false as O }: Optional<O> = {},
): Editable<T, O> => ({ kind: 'editable', value, optional });

export const action = <const O extends boolean = false>({
  optional = false as O,
}: Optional<O> = {}): Pressed<O> => ({ kind: 'action', optional });

export const nested = ({ trailing = false }: { readonly trailing?: boolean } = {}): Nested => ({
  kind: 'nested',
  trailing,
});

export type Prop = z.ZodType | Editable | Pressed | Nested;

export type Kind = 'reactive' | 'editable' | 'action' | 'nested';

/** Which kind `prop` is. */
export const kindOf = (prop: Prop): Kind => (prop instanceof z.ZodType ? 'reactive' : prop.kind);

/** Whether `prop`, an optional bind or action, was left out: it crossed as `null`. */
export const leftOut = (prop: Prop, value: unknown) =>
  value === null && !(prop instanceof z.ZodType) && 'optional' in prop && prop.optional;

/** Which kind `P` is, as a type. */
export type KindOf<P extends Prop> = P extends z.ZodType
  ? 'reactive'
  : P extends { readonly kind: infer K extends Kind }
    ? K
    : never;

/** `T`, or `null` where `P` may be left out (an optional bind or action). */
export type MaybeOf<P extends Prop, T> = P extends { readonly optional: true } ? T | null : T;
