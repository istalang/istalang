/**
 * A component's prop kinds. A prop is reactive (`Reactive<T>` in ista), given as the zod schema of
 * what it holds as it arrives drawn (`istalang/json`'s JSON: an `Int` a `bigint`, an enum
 * `{ _type }`, none `null`), so `z.output` of a prop is its drawn type with no mapping of its own,
 * unless it is a `bind` (an input's value, which an edit sets), an `action` (what a press does) or
 * `children` (the components below, at most one such prop, the constructor's trailing block).
 */

import { z } from 'zod';

/** An input's value, a `Bind<T>` in ista: drawn as its value, set by an edit at its path. */
export interface Bound<T extends z.ZodType = z.ZodType> {
  readonly kind: 'bind';
  readonly value: T;
}

/** What a press does, an `Action<E>` in ista: drawn as `true`, run by a press at its path. */
export interface Pressed {
  readonly kind: 'action';
}

/** The components below, an `Array<Node<E>>` in ista, each drawn as its own node. */
export interface Nested {
  readonly kind: 'children';
}

export const bind = <T extends z.ZodType>(value: T): Bound<T> => ({ kind: 'bind', value });
export const action = (): Pressed => ({ kind: 'action' });
export const children = (): Nested => ({ kind: 'children' });

export type Prop = z.ZodType | Bound | Pressed | Nested;

export type Kind = 'reactive' | 'bind' | 'action' | 'children';

/** Which kind `prop` is. */
export const kindOf = (prop: Prop): Kind => (prop instanceof z.ZodType ? 'reactive' : prop.kind);

/** Which kind `P` is, as a type. */
export type KindOf<P extends Prop> = P extends z.ZodType
  ? 'reactive'
  : P extends { readonly kind: infer K extends Kind }
    ? K
    : never;
