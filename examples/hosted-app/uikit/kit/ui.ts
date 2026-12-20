/**
 * A component's React side, beside its schema: its view, given its props as drawn (each prop by its
 * kind: a value, an input's value and its edit, a press, the nested components drawn), and the line
 * of text it reads as (tests read drawings as text). The kit decides nothing about a value: an input
 * shows the `error` its view's ista gives it.
 */

import type { ReactNode } from 'react';
import type { KindOf, MaybeOf, Prop } from './props.ts';
import type { Component, Props } from './schema.ts';
import type { HeldBy, WireNode, WireOf } from './wire.ts';

/** An input's value as drawn, and handing on an edit of it, which settles once the view drew it. */
export interface Edited<T> {
  readonly value: T;
  readonly edit: (value: T) => Promise<unknown>;
}

/** A nested component drawn, keyed by its path, with the node it draws, as it crossed: its
 * component's name, which a container may read (an actions row finds its primary button) by
 * narrowing it to that component's node. */
export interface Child {
  readonly path: string;
  readonly node: { readonly _type: string };
  readonly element: ReactNode;
}

/** How a view is given `prop`, by its kind: what crosses, with what a person does to it. */
type DrawnOf<P extends Prop> = {
  readonly reactive: WireOf<P, never>;
  readonly editable: MaybeOf<P, Edited<HeldBy<P>>>;
  readonly action: MaybeOf<P, () => void>;
  readonly nested: readonly Child[];
}[KindOf<P>];

/** A group of props as drawn (a component's, or a group several components spread). */
export type DrawnProps<P extends Props> = { readonly [K in keyof P]: DrawnOf<P[K]> };

/** What `C`'s view is given: its props as drawn. */
export type Drawn<C extends Component> = DrawnProps<C['props']>;

/** `C`'s node as it crosses; what is nested in it isn't read here. */
type NodeOf<C extends Component> = WireNode<C, readonly unknown[]>;

export interface Ui<C extends Component> {
  readonly component: C;
  readonly view: (props: Drawn<C>) => ReactNode;
  /** The node as one line of text: empty for one that reads as nothing (a container). */
  readonly text: (node: NodeOf<C>) => string;
}

/** `component`'s React side. */
export const uiOf = <C extends Component>(
  component: C,
  parts: Omit<Ui<C>, 'component'>,
): Ui<C> => ({
  component,
  ...parts,
});
