/**
 * How a type's printing serves text written into source rather than read in a message: it tells
 * its caller of the declarations it spells by name, so a tool writing the text (a fix's stub and
 * the imports it needs) reads what it names from the one printer, never from a second walk over
 * the type that could drift from what the text says; and it spells a type parameter by a fresh
 * name where the text declares two of one name, which a message tells apart by primes no source
 * writes.
 */

import type { TypeEntity } from '../../../binder/entities/types.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';

/** How printing serves text written into source (the banner). */
export interface Writing {
  /** Told of each declaration the text spells by its name. */
  readonly naming?: Naming | undefined;
  /** The name each of these type parameters takes in the text, in place of its own. */
  readonly renamed?: ReadonlyMap<TypeBinder, string> | undefined;
}

/**
 * Told of each declaration a printing spells by its name (a nominal type's, an alias's, a trait's),
 * so a tool writing the text knows what it names, read from the one printer.
 */
type Naming = (declaration: NamedDeclaration) => void;

/** A declaration a printing spells by the name it gives. */
export type NamedDeclaration = Extract<TypeEntity['declaration'], { readonly name: unknown }>;
