/**
 * Enum, trait and type alias declaration nodes.
 */

import type { Annotatable } from '../items.ts';
import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import type { TypeNode } from '../types/index.ts';
import type { FieldDeclaration } from '../types/structs.ts';
import type { TypeMatch } from '../types/type-matches.ts';
import type { AssociatedType, RequiredAssociatedType } from './associated-types.ts';
import type { DeclaredField } from './fields.ts';
import type { FunctionDeclaration } from './functions.ts';
import type { Documented } from './index.ts';
import type { TypeParameters } from './type-parameters.ts';

export interface EnumDeclaration extends NodeOf<'EnumDeclaration'>, Annotatable, Documented {
  readonly name: Identifier;
  readonly typeParameters: TypeParameters;
  readonly variants: readonly (Variant | Invalid)[];
  readonly associatedTypes: readonly AssociatedType[];
}

/** `Expired`, or `Rejected(by: String, reason: String)` (§5.3). */
export interface Variant extends NodeOf<'Variant'>, Annotatable {
  readonly name: Identifier;
  readonly fields: readonly (DeclaredField | Invalid)[];
}

/** What a trait requires: functions (with no body), fields and associated types (§8.2). */
export type TraitMember = FunctionDeclaration | FieldDeclaration | RequiredAssociatedType;

export interface TraitDeclaration extends NodeOf<'TraitDeclaration'>, Annotatable, Documented {
  readonly name: Identifier;
  readonly typeParameters: TypeParameters;
  readonly members: readonly (TraitMember | Invalid)[];
}

export interface TypeAliasDeclaration extends NodeOf<'TypeAliasDeclaration'>, Annotatable {
  readonly name: Identifier;
  readonly typeParameters: TypeParameters;
  readonly type: AliasBody;
}

/** What an alias or an associated type stands for: a type, or a type `match` (§4.6). */
export type AliasBody = TypeNode | TypeMatch;

/**
 * A declaration standing for a type written beside it: an alias, or an associated type (§4.6,
 * §5.2).
 */
export type AliasDeclaration = TypeAliasDeclaration | AssociatedType;
