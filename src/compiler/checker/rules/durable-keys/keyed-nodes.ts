/**
 * The nodes durable keys hang on (index.ts): what a key may be rooted at, what an annotation is
 * keyed from, the field loops a declaration orders, and how siblings still tied are keyed.
 */

import type { NominalDeclaration } from '../../../syntax/declarations/associated-types.ts';
import { isNominalDeclaration } from '../../../syntax/declarations/associated-types.ts';
import type { DeclaredField } from '../../../syntax/declarations/fields.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ContextConstantDeclaration } from '../../../syntax/declarations/index.ts';
import type { DeclaredStruct } from '../../../syntax/declarations/structs.ts';
import type {
  EnumDeclaration,
  TraitDeclaration,
  TypeAliasDeclaration,
  Variant,
} from '../../../syntax/declarations/type-declarations.ts';
import type { Lambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { FieldLoopHeader } from '../../../syntax/expressions/collections.ts';
import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import type { SyntaxNode, SyntaxTree } from '../../../syntax/tree/index.ts';
import { extentIn } from '../../../syntax/tree/traversal.ts';

/**
 * What a call may be made in the name of: a function, a top-level or context constant, a field's
 * default.
 */
export type Keyed =
  | FunctionDeclaration
  | Lambda
  | DeclaredField
  | VariableDeclaration
  | ContextConstantDeclaration;

/** A lambda or a local function, which its parent keys (the banner). */
export type Nested = FunctionDeclaration | Lambda;

/** How siblings still tied are keyed: a caller not at all, an entry by its ordinal (the banner). */
export type Ties = 'unkeyed' | 'ordinal';

/** `key`, where `own` is alone among `tied`; else its ordinal among them, or none (the banner). */
export function tiedKey<Node>(
  key: string,
  tied: readonly Node[],
  own: Node,
  ties: Ties,
): string | undefined {
  if (tied.length === 1) {
    return key;
  }
  return ties === 'ordinal' ? `${key}/${String(tied.indexOf(own))}` : undefined;
}

/** `nodes`, sorted by where their text starts. */
export function inSourceOrder<Node extends SyntaxNode>(
  tree: SyntaxTree,
  nodes: readonly Node[],
): readonly Node[] {
  return nodes.toSorted(
    (first, second) => extentIn(tree, first).start - extentIn(tree, second).start,
  );
}

/** Whether `node` is a caller: a function, a top-level or context constant, or a field (the banner). */
export function isKeyed(tree: SyntaxTree, node: SyntaxNode): node is Keyed {
  switch (node.kind) {
    case 'Lambda':
    case 'FunctionDeclaration':
    case 'DeclaredField':
    case 'ContextConstantDeclaration':
      return true;
    case 'VariableDeclaration':
      return tree.root.items.some((item) => item === node);
    default:
      return false;
  }
}

/** What an annotation is keyed from: a caller, a named type, or its module (the banner). */
export type AnnotationHolder = Keyed | NamedType | SyntaxTree['root'];

type NamedType = NominalDeclaration | TraitDeclaration | TypeAliasDeclaration;

export function isAnnotationHolder(tree: SyntaxTree, node: SyntaxNode): node is AnnotationHolder {
  return (
    isKeyed(tree, node) ||
    isNominalDeclaration(node) ||
    node.kind === 'TraitDeclaration' ||
    node.kind === 'TypeAliasDeclaration'
  );
}

/** A loop over a struct's fields (§11.2), statement or comprehension. */
export function isFieldLoop(
  node: SyntaxNode,
): node is Extract<SyntaxNode, { readonly header: FieldLoopHeader }> {
  return (
    node.kind === 'FieldLoop' ||
    node.kind === 'FieldComprehension' ||
    node.kind === 'StructComprehension'
  );
}

/** A declaration whose fields may have defaults, a field's default called as its declaration. */
type FieldsOwner = DeclaredStruct | EnumDeclaration;

/** The struct or enum declaring a field, and the variant it is among, for an enum's. */
interface FieldPlace {
  readonly owner: FieldsOwner;
  readonly variant: Variant | undefined;
}

/** The place of the field `holders` hold, innermost first. */
export function fieldPlaceAmong(holders: readonly SyntaxNode[]): FieldPlace | undefined {
  const owner = holders.find(isFieldsOwner);
  const variant = holders.find((holder): holder is Variant => holder.kind === 'Variant');
  return owner === undefined ? undefined : { owner, variant };
}

function isFieldsOwner(node: SyntaxNode): node is FieldsOwner {
  return (
    node.kind === 'StructDeclaration' ||
    node.kind === 'SharedStructDeclaration' ||
    node.kind === 'EnumDeclaration'
  );
}
