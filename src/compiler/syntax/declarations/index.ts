/**
 * Top-level declarations and the module (§5.1, §13.1).
 *
 * The tree keeps each declaration form apart where the forms hold different things, so a consumer
 * never meets a combination the syntax can't produce:
 * - An extern struct has no fields, and may say which handle it is, so it has its own kind instead
 *   of a flag on StructDeclaration. A shared struct has its own kind too: its type is a handle, not
 *   its fields.
 * - An extern constant has a type and no value, unlike a `const`.
 * - A context constant, `ista const`, has a value computed in each context it is read in, not
 *   while compiling, so it is no `const` either, and names one value.
 * - The two import forms bind different things.
 *
 * A function stays one kind, extern or not, because its signature is the same either way. Only its
 * body differs, and an extern function never has one: the parser reports any it finds. The body is
 * not a field: the tree holds it (../tree/index.ts `bodyOf`), so the declaration's node, and all
 * that is keyed by it, can outlive an edit of the body
 * (docs/work/done/m6-m7/incremental-checking.md).
 *
 * Module items are declarations only. A statement written at the top level is reported and kept
 * as an Invalid node, so a tree never holds a top-level statement.
 */

import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { Expression } from '../expressions/index.ts';
import type { Annotatable } from '../items.ts';
import type { VariableDeclaration } from '../statements/index.ts';
import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import type { ConditionNode } from '../types/conditions.ts';
import type { TypeNode } from '../types/index.ts';
import type { AssociatedType, RequiredAssociatedType } from './associated-types.ts';
import type { TypeBinder } from './binders.ts';
import type { DeclaredField, DeclaringField } from './fields.ts';
import type { FunctionDeclaration } from './functions.ts';
import type { ImportItem, ModuleDirective } from './module-directives.ts';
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
  Variant,
} from './type-declarations.ts';

/** `"""…"""`: what a declaration or module is for, in its own words (§2.3); tools read it. */
export interface Docstring extends NodeOf<'Docstring'> {
  readonly value: string;
}

/** What a docstring may describe; the field is absent without one. */
export interface Documented {
  readonly doc?: Docstring;
}

/**
 * A type declaration whose head may assert what it meets, `struct Version implements Comparable`
 * (§8.2): a condition only the clause's check reads, so the type meets it with or without it.
 */
export interface Implementing {
  readonly implements: ConditionNode | undefined;
}

/** `extern approvalDeadline: Duration`: a value the host provides. */
export interface ExternConstantDeclaration
  extends NodeOf<'ExternConstantDeclaration'>,
    Annotatable {
  readonly name: Identifier;
  readonly type: TypeNode;
}

/**
 * `ista const verdicts = Inbox.create<Verdict>()` (proposal 9): one value per context, made the
 * first time code in that context reads it and kept in its memory.
 */
export interface ContextConstantDeclaration
  extends NodeOf<'ContextConstantDeclaration'>,
    Annotatable {
  readonly name: Identifier;
  readonly type: TypeNode | undefined;
  readonly initializer: Expression;
}

/** A top-level `const`: the one kind of variable a module may declare (§5.1). */
export type ConstantDeclaration = VariableDeclaration & {
  readonly isMutable: false;
  readonly hold: undefined;
  readonly isTransient: false;
};

export type Declaration =
  | ModuleDirective
  | StructDeclaration
  | SharedStructDeclaration
  | ExternStructDeclaration
  | ExternConstantDeclaration
  | EnumDeclaration
  | TraitDeclaration
  | ShapeDeclaration
  | TypeAliasDeclaration
  | FunctionDeclaration
  | ConstantDeclaration
  | ContextConstantDeclaration;

/** One source file. Its span is the whole text. */
export interface Module extends NodeOf<'Module'>, Documented {
  readonly items: readonly (Declaration | Invalid)[];
}

/** Nodes that occur only as parts of a declaration. */
export type DeclarationPart =
  | ImportItem
  | TypeBinder
  | Variant
  | DeclaredField
  | AssociatedType
  | RequiredAssociatedType
  | Docstring;

/** What declares a type, a field or a trait's member by name. */
type NameDeclaring =
  | Exclude<Declaration, ModuleDirective | ConstantDeclaration | ContextConstantDeclaration>
  | AssociatedType
  | RequiredAssociatedType
  | TypeBinder
  | DeclaringField;

/**
 * The name `node` declares: an associated type requirement's is its binder's, and a struct type's
 * entry's is its field, whatever its condition.
 */
export function nameDeclaredBy(node: NameDeclaring): Identifier {
  switch (node.kind) {
    case 'RequiredAssociatedType':
      return node.binder.name;
    case 'FieldEntry':
      return node.field.kind === 'Identifier'
        ? node.field
        : unreachable("A field's entry names its field.");
    default:
      return node.name;
  }
}
