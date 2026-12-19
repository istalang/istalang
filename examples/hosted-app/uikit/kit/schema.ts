/**
 * How a component is declared, once: its name and its props (props.ts), from which its ista is
 * generated (generate.ts) and its React view is typed (ui.ts).
 *
 * - `handWritten`: a component whose ista the kit's author writes (one that must gate what it
 *   encodes, `when`), so the generator writes none for it.
 */

import { kindOf, type Prop } from './props.ts';

export type Props = Readonly<Record<string, Prop>>;

export interface Component<N extends string = string, P extends Props = Props> {
  readonly name: N;
  readonly props: P;
  readonly handWritten: boolean;
}

/**
 * Component `name`, its props in the order its ista constructor takes them. Its children, if any,
 * are one prop and the last: the constructor's trailing block, of which a call has one.
 */
export const defineComponent = <const N extends string, const P extends Props>(
  name: N,
  props: P,
  options: { readonly handWritten?: boolean } = {},
): Component<N, P> => {
  const kinds = Object.values(props).map(kindOf);
  const nested = kinds.filter((kind) => kind === 'children').length;
  if (nested > 1 || (nested === 1 && kinds.at(-1) !== 'children')) {
    throw new Error(`${name}: its children are one prop, declared last (its trailing block)`);
  }
  return { name, props, handWritten: options.handWritten ?? false };
};
