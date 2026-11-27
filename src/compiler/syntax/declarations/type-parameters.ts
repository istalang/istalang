/**
 * Type parameters, and the declarations that take them.
 */

import type { VarianceMarker } from '../tokens/words/type-words.ts';
import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import type { ConstraintNode } from '../types/constraints.ts';
import type { TypeNode } from '../types/index.ts';
import type { FunctionDeclaration } from './functions.ts';
import type {
  ExternStructDeclaration,
  SharedStructDeclaration,
  StructDeclaration,
} from './structs.ts';
import type {
  EnumDeclaration,
  TraitDeclaration,
  TypeAliasDeclaration,
} from './type-declarations.ts';

/**
 * `T`, `T is Sendable & Comparable`, `E = Error`, `...A`, a pack of types, and `S in Status`, a
 * member parameter standing for one member of the union it is `memberOf` (§8.1), which takes no
 * constraint or default beside it (the parser reports one).
 */
export interface TypeParameter extends NodeOf<'TypeParameter'> {
  /** `gives` or `takes`, written before it (§8.1); judged by the checker where it stands. */
  readonly variance: VarianceMarker | undefined;
  readonly isPack: boolean;
  readonly name: Identifier;
  readonly memberOf: TypeNode | undefined;
  readonly constraints: readonly ConstraintNode[];
  readonly defaultType: TypeNode | undefined;
}

export type TypeParameters = readonly (TypeParameter | Invalid)[];

/** The type parameters a declaration introduces, leaving out what the parser couldn't read. */
export function typeParametersOf(parameters: TypeParameters): readonly TypeParameter[] {
  return parameters.filter((parameter) => parameter.kind === 'TypeParameter');
}

/** A declaration that takes type parameters, which the whole declaration sees. */
export type GenericDeclaration =
  | FunctionDeclaration
  | StructDeclaration
  | SharedStructDeclaration
  | ExternStructDeclaration
  | EnumDeclaration
  | TraitDeclaration
  | TypeAliasDeclaration;

const genericKinds: ReadonlySet<string> = new Set<GenericDeclaration['kind']>([
  'FunctionDeclaration',
  'StructDeclaration',
  'SharedStructDeclaration',
  'ExternStructDeclaration',
  'EnumDeclaration',
  'TraitDeclaration',
  'TypeAliasDeclaration',
]);

/** Whether `node` is a declaration that takes type parameters. */
export function isGenericDeclaration(node: { readonly kind: string }): node is GenericDeclaration {
  return genericKinds.has(node.kind);
}
