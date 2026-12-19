/**
 * A component's node as it crosses from its view (`istalang/json`): `_type`, then each prop as its
 * kind draws it: a reactive prop or a bind as its value, an action as `true`, nested components as
 * nodes; an optional bind or action left out as `null`.
 */

import type { z } from 'zod';
import type { Bound, KindOf, OptionalOf, Prop } from './props.ts';
import type { Component } from './schema.ts';

/** What a reactive prop or a bind holds, as it crosses. */
type HeldBy<P extends Prop> =
  P extends Bound<infer T> ? z.output<T> : P extends z.ZodType ? z.output<P> : never;

/** `T`, or `null` where `P` may be left out. */
type MaybeOf<P extends Prop, T> = OptionalOf<P> extends true ? T | null : T;

/** How `prop` crosses, by its kind, `Ns` being the nodes below. */
export type WireOf<P extends Prop, Ns> = {
  readonly reactive: HeldBy<P>;
  readonly bind: MaybeOf<P, HeldBy<P>>;
  readonly action: MaybeOf<P, true>;
  readonly nested: Ns;
}[KindOf<P>];

/** `C`'s node, `Ns` being the nodes below. */
export type WireNode<C extends Component, Ns> = { readonly _type: C['name'] } & {
  readonly [K in keyof C['props']]: WireOf<C['props'][K], Ns>;
};
