/**
 * How a component is declared, once: its name and its props (props.ts), from which its ista is
 * generated (generate.ts) and its React view is typed (ui.ts); and how an extern the kit declares
 * is (`externOf`), generated beside its types, whose key the page spells from it (externs.ts).
 *
 * - `handWritten`: a component whose ista the kit's author writes (one that must gate what it
 *   encodes, `when`), so the generator writes none for it.
 * - `doc`: its help text, which the generator writes as the comments the LSP shows above its
 *   constructor and struct (doc-comments.ts). Every prop has its line, so none goes undocumented.
 */

import type { z } from 'zod';
import { type Bound, kindOf, type Prop } from './props.ts';

export type Props = Readonly<Record<string, Prop>>;

/** A component's help: what it shows, how it behaves (responsive changes included), where it is
 * used, anything else a caller must know, and a line per prop. Each is Markdown. */
export interface ComponentDoc<P extends Props = Props> {
  readonly shows: string;
  readonly behaves: string;
  readonly use: string;
  readonly notes?: string;
  readonly props: { readonly [K in keyof P & string]: string };
}

export interface Component<N extends string = string, P extends Props = Props> {
  readonly name: N;
  readonly props: P;
  readonly handWritten: boolean;
  readonly doc?: ComponentDoc<P>;
}

const trails = (prop: Prop) =>
  kindOf(prop) === 'nested' && (prop as { readonly trailing: boolean }).trailing;

/** Whether `bind` is optional and binds a value that may be none: both would cross as `null`. */
const optionalOfNone = ({ optional, value }: Bound) => optional && value.safeParse(null).success;

/**
 * Component `name`, its props in the order its ista constructor takes them. At most one nested prop
 * trails, declared last: the constructor's trailing block, of which a call has one.
 */
export const defineComponent = <const N extends string, const P extends Props>(
  name: N,
  props: P,
  options: { readonly handWritten?: boolean; readonly doc?: ComponentDoc<P> } = {},
): Component<N, P> => {
  const all = Object.values(props);
  const trailing = all.filter(trails).length;
  if (trailing > 1 || (trailing === 1 && !trails(all.at(-1) as Prop))) {
    throw new Error(`${name}: one nested prop at most trails, declared last (its trailing block)`);
  }
  for (const [key, prop] of Object.entries(props)) {
    if (kindOf(prop) === 'bind' && optionalOfNone(prop as Bound)) {
      throw new Error(`${name}.${key}: an optional bind can't bind a value that may be none`);
    }
  }
  return {
    name,
    props,
    handWritten: options.handWritten ?? false,
    ...(options.doc !== undefined && { doc: options.doc }),
  };
};

/** An extern the kit declares: its name, its parameters in order, and its help (Markdown). */
export interface Extern<P extends z.ZodRawShape = z.ZodRawShape> {
  readonly name: string;
  readonly params: P;
  readonly doc?: string;
}

export const externOf = <const P extends z.ZodRawShape>(
  name: string,
  params: P,
  doc?: string,
): Extern<P> => ({ name, params, ...(doc !== undefined && { doc }) });
