/**
 * A type binder: a subject being declared with its condition. Type parameters, a trait's associated
 * type requirements, `infer` variables, mapped entries' keys and field loops' keys are all one
 * node, read by one parser and printed by one printer, so a rule about a declared subject has one
 * home whatever declares it. The declarations that take type parameters are listed here too.
 */

import type { VarianceMarker } from '../tokens/words/type-words.ts';
import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import type { ConditionNode } from '../types/conditions.ts';
import type { TypeNode } from '../types/index.ts';
import type { FunctionDeclaration } from './functions.ts';
import type {
  ExternStructDeclaration,
  SharedStructDeclaration,
  StructDeclaration,
} from './structs.ts';
import type {
  EnumDeclaration,
  ShapeDeclaration,
  TraitDeclaration,
  TypeAliasDeclaration,
} from './type-declarations.ts';

/**
 * `T`, `T: Sendable & Comparable`, `E = Error`, `...A`, a pack of types, and `S in Status`, a
 * member parameter standing for one member of a union (§8.1). Which parts a site allows (a
 * variance, a pack, a default, a condition beside `in`) is reported by the parser or judged by the
 * checker where it stands.
 */
export interface TypeBinder extends NodeOf<'TypeBinder'> {
  /** `gives` or `takes`, written before it (§8.1); judged by the checker where it stands. */
  readonly variance: VarianceMarker | undefined;
  readonly isPack: boolean;
  readonly name: Identifier;
  readonly condition: ConditionNode | undefined;
  readonly defaultType: TypeNode | undefined;
  /**
   * Put there by the parser rather than written: an unmarked async function's mark (§9.2). Its name
   * is one no code can spell, and what prints a head as written leaves it out.
   */
  readonly isImplicit: boolean;
}

export type TypeParameters = readonly (TypeBinder | Invalid)[];

/** The type parameters a declaration introduces, leaving out what the parser couldn't read. */
export function typeParametersOf(parameters: TypeParameters): readonly TypeBinder[] {
  return parameters.filter((parameter) => parameter.kind === 'TypeBinder');
}

/**
 * The type parameters a declaration's head writes, which written type arguments and a head printed
 * as written name: all but an implicit mark parameter (`TypeBinder.isImplicit`).
 */
export function writtenTypeParametersOf<Parameter extends TypeBinder | Invalid>(
  parameters: readonly Parameter[],
): readonly Parameter[] {
  return parameters.filter((parameter) => parameter.kind !== 'TypeBinder' || !parameter.isImplicit);
}

/** A declaration that takes type parameters, which the whole declaration sees. */
export type GenericDeclaration =
  | FunctionDeclaration
  | StructDeclaration
  | SharedStructDeclaration
  | ExternStructDeclaration
  | EnumDeclaration
  | TraitDeclaration
  | ShapeDeclaration
  | TypeAliasDeclaration;

const genericKinds: ReadonlySet<string> = new Set<GenericDeclaration['kind']>([
  'FunctionDeclaration',
  'StructDeclaration',
  'SharedStructDeclaration',
  'ExternStructDeclaration',
  'EnumDeclaration',
  'TraitDeclaration',
  'ShapeDeclaration',
  'TypeAliasDeclaration',
]);

/** Whether `node` is a declaration that takes type parameters. */
export function isGenericDeclaration(node: { readonly kind: string }): node is GenericDeclaration {
  return genericKinds.has(node.kind);
}
