/**
 * What a type's printing tells its caller of the declarations it spells by name, so a tool writing
 * the text (a fix's stub and the imports it needs) reads what it names from the one printer, never
 * from a second walk over the type that could drift from what the text says.
 */

import type { TypeEntity } from '../../../binder/entities/types.ts';

/**
 * Told of each declaration a printing spells by its name (a nominal type's, an alias's, a trait's),
 * so a tool writing the text knows what it names, read from the one printer.
 */
export type Naming = (declaration: NamedDeclaration) => void;

/** A declaration a printing spells by the name it gives. */
export type NamedDeclaration = Extract<TypeEntity['declaration'], { readonly name: unknown }>;
