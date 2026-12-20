/**
 * Struct declaration nodes. A shared and an extern struct each have their own kind, not a flag, so
 * a consumer never meets a combination the syntax can't produce (index.ts).
 */

import type { Annotatable } from '../items.ts';
import type { ModifierWord } from '../tokens/words/modifiers.ts';
import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import type { AssociatedType } from './associated-types.ts';
import type { TypeParameters } from './binders.ts';
import type { DeclaredField, FieldSpread } from './fields.ts';
import type { Declaration, DeclarationPart, Documented } from './index.ts';
import type { Implementing } from './type-declarations.ts';

/**
 * What a struct's declaration holds, shared or not: its name, type parameters, fields (§5.2),
 * associated types and what its head asserts it meets.
 */
interface StructOf<Kind extends string>
  extends NodeOf<Kind>,
    Annotatable,
    Documented,
    Implementing {
  readonly name: Identifier;
  readonly typeParameters: TypeParameters;
  readonly fields: readonly (DeclaredField | Invalid)[];
  /** `...S`, the fields of a struct type spread among its own; one at most. */
  readonly spread?: FieldSpread;
  readonly associatedTypes: readonly AssociatedType[];
}

/** `struct Pair: …`: a value type made of its fields (§5.2). */
export type StructDeclaration = StructOf<'StructDeclaration'>;

/**
 * `shared struct Inbox<T>: …`: its values are handles to a cell holding its fields, built with
 * `new` and read through with `*` and `->` (§5.4), so its type has no fields of its own.
 */
export type SharedStructDeclaration = StructOf<'SharedStructDeclaration'>;

/** A struct a program declares with its fields, shared or not. */
export type DeclaredStruct = StructDeclaration | SharedStructDeclaration;

/** Whether `declaration` declares a struct with its fields, shared or not. */
export function isDeclaredStruct(
  declaration: Declaration | DeclarationPart,
): declaration is DeclaredStruct {
  return declaration.kind === 'StructDeclaration' || declaration.kind === 'SharedStructDeclaration';
}

/**
 * `extern sendable struct Queue<T>`: a struct the host implements, a handle of the kind `handle`
 * says, or a value when it says none (§17.2). Its body, if any, holds only associated types, since
 * its fields are the host's (`type Mode = K`).
 */
export interface ExternStructDeclaration
  extends NodeOf<'ExternStructDeclaration'>,
    Annotatable,
    Documented,
    Implementing {
  readonly handle: ModifierWord<'handle'> | undefined;
  readonly name: Identifier;
  readonly typeParameters: TypeParameters;
  /** Fields written in its body, each an error the parser reports, kept for tools to see. */
  readonly fields: readonly (DeclaredField | Invalid)[];
  readonly associatedTypes: readonly AssociatedType[];
}
