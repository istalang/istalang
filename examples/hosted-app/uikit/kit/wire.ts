/**
 * A component's node as it crosses from its view (`istalang/json`): `_type`, then each prop as its
 * kind draws it: a reactive prop or a bind as its value, an action as `true`, children as nodes.
 */

import type { z } from 'zod';
import type { Bound, KindOf, Prop } from './props.ts';
import type { Component } from './schema.ts';

/** What a reactive prop or a bind holds, as it crosses. */
type HeldBy<P extends Prop> =
  P extends Bound<infer T> ? z.output<T> : P extends z.ZodType ? z.output<P> : never;

/** How `prop` crosses, by its kind, `Ns` being the nodes below. */
export type WireOf<P extends Prop, Ns> = {
  readonly reactive: HeldBy<P>;
  readonly bind: HeldBy<P>;
  readonly action: true;
  readonly children: Ns;
}[KindOf<P>];

/** `C`'s node, `Ns` being the nodes below. */
export type WireNode<C extends Component, Ns> = { readonly _type: C['name'] } & {
  readonly [K in keyof C['props']]: WireOf<C['props'][K], Ns>;
};
