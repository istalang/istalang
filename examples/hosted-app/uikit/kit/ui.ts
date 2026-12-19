/**
 * A component's React side, beside its schema: its view, given its props as drawn (each prop by its
 * kind: a value, an input's value and its edit, a press, the children drawn), the line of text it
 * reads as (tests read drawings as text), and, for an input, the errors it shows. Errors are derived
 * from the props the view draws (`required`, `min`, `max`), never sent by the view's ista: a checking
 * button can't be pressed while any input of its drawing shows one (`Blocked`).
 */

import { createContext, type ReactNode } from 'react';
import type { z } from 'zod';
import type { Bound, Nested, Pressed, Prop } from './props.ts';
import type { Component } from './schema.ts';
import type { WireNode } from './wire.ts';

/** An input's value as drawn, and handing on an edit of it, which settles once the view drew it. */
export interface Edited<T> {
  readonly value: T;
  readonly edit: (value: T) => Promise<unknown>;
}

/** A child drawn, keyed by its path. */
export interface Child {
  readonly path: string;
  readonly element: ReactNode;
}

/** How a view is given `prop`. */
export type DrawnOf<P extends Prop> =
  P extends Bound<infer T>
    ? Edited<z.output<T>>
    : P extends Pressed
      ? () => void
      : P extends Nested
        ? readonly Child[]
        : P extends z.ZodType
          ? z.output<P>
          : never;

/** What `C`'s view is given: its props as drawn, and the errors it shows. */
export type Drawn<C extends Component> = {
  readonly [K in keyof C['props']]: DrawnOf<C['props'][K]>;
} & { readonly errors: readonly string[] };

/** `C`'s node as it crosses; its children aren't read here. */
export type NodeOf<C extends Component> = WireNode<C, readonly unknown[]>;

export interface Ui<C extends Component> {
  readonly component: C;
  readonly view: (props: Drawn<C>) => ReactNode;
  /** The node as one line of text: empty for one that reads as nothing (a container). */
  readonly text: (node: NodeOf<C>, errors: readonly string[]) => string;
  readonly errors?: (node: NodeOf<C>) => readonly string[];
}

/** `component`'s React side. */
export const uiOf = <C extends Component>(
  component: C,
  parts: Omit<Ui<C>, 'component'>,
): Ui<C> => ({
  component,
  ...parts,
});

/** Whether an input of the drawing shows an error, which keeps a checking button from a press. */
export const Blocked = createContext(false);
