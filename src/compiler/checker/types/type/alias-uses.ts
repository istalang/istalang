/**
 * A spelling accompanies the value type an expression denotes. A declared alias, a shape named as a
 * context, an associated type and keyof have names tools can show. Written operators keep their operands when reduction
 * can erase the names a literal denotes. Their text uses the reduced type's ordinary precedence.
 * Folding and display use named spellings. Exact relations and layout read the value alone.
 *
 * Invariant: every path rebuilding a type keeps its spelling, its arguments rebuilt alike
 * (`mappedAsWritten`). A type `match` use no case matches is `Never` (§4.6), told apart from any
 * other `Never` only by the alias it is spelled through, which an alias's `@OnEmpty` hint names
 * (rules/annotations/hints/): a rebuild dropping it, a substitution, an instantiation reducing a
 * generic body's use, or a call's argument list, silently loses the hint.
 */

import { mappedItems } from '../../../../foundation/structures/equality.ts';
import type { SharedStructDeclaration } from '../../../syntax/declarations/structs.ts';
import type {
  ShapeDeclaration,
  TypeAliasDeclaration,
} from '../../../syntax/declarations/type-declarations.ts';
import type { Type } from './index.ts';

/** The alias a type was written through, with the arguments it was given there (§4.6). */
export interface DeclaredAliasUse {
  readonly kind: 'alias';
  readonly declaration: TypeAliasDeclaration;
  readonly arguments: readonly Type[];
}

/**
 * The shape a function's context was written as, `using Setup` (§6.1): the struct of its entries,
 * which reports name by the shape, as the clause does.
 */
export interface ShapeUse {
  readonly kind: 'shape';
  readonly declaration: ShapeDeclaration;
  readonly arguments: readonly Type[];
}

/**
 * The associated type `name` of `of` a type was written as, `Field<T>.Data` (§5.2): the same type
 * as what it names, which inference never looks through (§8.1).
 */
export interface AssociatedUse {
  readonly kind: 'associated';
  readonly of: Type;
  readonly name: string;
}

/**
 * The keys of the struct `of` a union of String literals was written as, `keyof(Settings)` (§5.2
 * Key types): the same type as the union, whose literals name `of`'s fields, which tools read.
 */
export interface KeysUse {
  readonly kind: 'keyof';
  /** Lexical access for this spelling only. Type identity, layout and cached type queries never read it. */
  readonly storage?: SharedStructDeclaration | undefined;
  readonly of: Type;
}

/**
 * Source operands retained when reduction can merge literal spellings. For `K in U`, the operand
 * is the instantiated bound U; the value type remains the actual argument inferred for K.
 */
export interface OperatorUse {
  readonly kind: 'operator';
  readonly operator: '|' | '&' | '-' | 'in';
  readonly operands: readonly Type[];
}

export type AliasUse = DeclaredAliasUse | ShapeUse | AssociatedUse | KeysUse | OperatorUse;

/**
 * Operators carry context for written keys, and a meet's operands where it collapsed to `Never`,
 * which reads as written (types/text/type-text.ts). Only named spellings provide a fold label.
 */
export function namedSpelling(type: Type) {
  return type.alias?.kind === 'operator' ? undefined : type.alias;
}

/**
 * How a recursive type's node reads (§4.6): the alias it was written through, or, for a recursive
 * type `match` use an associated type stands for, that associated type, `Group<Category>.Data`.
 */
export type RecursiveLabel = DeclaredAliasUse | AssociatedUse;

/** Retains a supplied spelling when the value is rebuilt. An error keeps the diagnostic's type. */
export function aliasedAs<Aliased extends Type>(
  type: Aliased,
  alias: AliasUse | undefined,
): Aliased {
  return alias === undefined || type.alias === alias || type.kind === 'error'
    ? type
    : { ...type, alias };
}

/** Rebuilds the spelling with the same inputs as the value, retaining identity when both stay equal. */
export function mappedAsWritten<Result extends Type>(
  original: Type,
  value: Result,
  map: (part: Type) => Type,
): Result {
  if (original.alias === undefined) {
    return value;
  }
  return aliasedAs(value, mapAliasUse(original.alias, map));
}

/**
 * `use` with each type it names replaced by what `map` gives; `use` itself when `map` changes none.
 */
export function mapAliasUse<Use extends AliasUse>(use: Use, map: (type: Type) => Type): Use;
export function mapAliasUse(use: AliasUse, map: (type: Type) => Type): AliasUse {
  if (use.kind === 'operator') {
    const operands = mappedItems(use.operands, map);
    return operands === use.operands ? use : { ...use, operands };
  }
  if (use.kind === 'alias' || use.kind === 'shape') {
    const given = mappedItems(use.arguments, map);
    return given === use.arguments ? use : { ...use, arguments: given };
  }
  const of = map(use.of);
  return of === use.of ? use : { ...use, of };
}
