/**
 * Callers' keys (§6.1): what a call passes a callee's `__caller`, the calling function's durable
 * identity, spelled here and digested by lowering (definition/keys/digests.ts). A key is never a
 * position: an edit above a caller, or reformatting it, leaves its key alone, so state a program
 * keeps by it outlives an upgrade keeping the caller's name.
 *
 * - The caller of a call is the innermost function holding it: a module's function, a static or a
 *   method, keyed by its qualified name (../../surface/qualified-names.ts) and its
 *   parameters' types, so an overload is told apart by what it takes, never by its place among its
 *   name's (inserting one re-keys none); or a lambda or a local function (a lambda bound to a name,
 *   §6.4). A top-level constant's initializer and a field's default call as their declarations,
 *   keyed by their qualified names.
 * - A nested function is keyed from its parent, the innermost function holding it, recursively.
 *   Among its siblings, the nested functions with that parent, it is its parent's key and its
 *   type, where no sibling has the same type; else and its body, where no sibling has the same type
 *   and body; else it has no key, nor does a function nested in it. So a sibling of the same type
 *   added later re-keys it and what it holds: best effort, which the spec states.
 * - A type is spelled by the one structural walk every type key is (`structureKeyOf`), with each
 *   identity by its qualified name, never by how a message prints it, and a type parameter by its
 *   name, which its function, already in the key, declares once: every instance of a generic body
 *   is one caller. A body is spelled by its nodes, each its kind and the words and values it holds,
 *   so whitespace and comments count for nothing. Rejected: the type printer and the formatter,
 *   which change with how messages and code read; scanning the text again, which only the
 *   compiler's front reaches.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { isCallerParameter } from '../../../syntax/declarations/functions.ts';
import { isNode, type SyntaxNode, type SyntaxTree } from '../../../syntax/tree/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import { childrenOf } from '../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import type { CallerKeyQueries } from '../../surface/caller-keys.ts';
import { qualifiedNameOf, qualifiedTraitNameOf } from '../../surface/qualified-names.ts';
import { typeKeys } from '../../types/identity/type-keys/index.ts';
import type { IdentitySpelling } from '../../types/identity/type-keys/structure.ts';
import type { Type } from '../../types/type/index.ts';
import { isTrait } from '../../types/type/traits/trait.ts';

/** What keying callers reads of a checked program. */
export type CallerChecker = Pick<
  CheckerContext,
  'inputs' | 'moduleOf' | 'bodyOf' | 'defaultsOf' | 'constantBodyOf' | 'parametersOf'
>;

/** A node a call may be made in the name of: a function, a constant or a field with a default. */
type Caller = SyntaxNode;

/** Each program's callers' keys, memoized on their nodes. */
export class CallerKeys implements CallerKeyQueries {
  readonly #checker: CallerChecker;
  readonly #keys = new WeakMap<Caller, string | undefined>();
  readonly #siblings = new WeakMap<Caller, readonly Caller[]>();
  readonly #identities: IdentitySpelling;

  constructor(checker: CallerChecker) {
    this.#checker = checker;
    this.#identities = {
      entity: (entity) => qualifiedNameOf(checker, entity.declaration),
      trait: (trait) => qualifiedTraitNameOf(checker, trait),
      parameter: ({ declaration }) => {
        if (isTrait(declaration)) {
          return `'${qualifiedTraitNameOf(checker, declaration)}`;
        }
        return 'name' in declaration && isIdentifier(declaration.name)
          ? `'${declaration.name.text}`
          : `'${declaration.kind}`;
      },
      variable: () => '?',
      unreduced: (type) => `?${type.kind}`,
    };
  }

  /** None also where the nested function holding the call has no key (the banner). */
  keyAt(module: ModuleId, site: NodeOf<string>): string | undefined {
    const caller = isNode(site) ? this.#callerOf(module, site) : undefined;
    return caller === undefined ? undefined : this.#keyOf(module, caller);
  }

  #keyOf(module: ModuleId, caller: Caller): string | undefined {
    return memo(this.#keys, caller, () => {
      if (isNested(this.#tree(module), caller)) {
        return this.#nestedKey(module, caller);
      }
      return caller.kind === 'FunctionDeclaration'
        ? this.#functionKey(caller as FunctionDeclaration)
        : this.#declarationKey(module, caller);
    });
  }

  /** A module's function, a static or a method: its qualified name and its parameters' types. */
  #functionKey(declaration: FunctionDeclaration): string {
    const taken = this.#checker
      .parametersOf(declaration)
      .filter(({ node }) => !isCallerParameter(node))
      .map(({ type }) => this.#typeKey(type));
    return `${qualifiedNameOf(this.#checker, declaration)}(${taken.join(',')})`;
  }

  /** A top-level constant, or a field's default, as the declarations holding it name it. */
  #declarationKey(module: ModuleId, caller: Caller): string | undefined {
    const holders = this.#checker.inputs.holdersOf(module, caller);
    const item = holders.at(-1) ?? caller;
    if (!('name' in item)) {
      return undefined;
    }
    const inner = [caller, ...holders.slice(0, -1).toReversed()].flatMap((node) =>
      node !== item && 'name' in node && isIdentifier(node.name) ? [node.name.text] : [],
    );
    const outer = qualifiedNameOf(this.#checker, item as Parameters<typeof qualifiedNameOf>[1]);
    return [outer, ...inner].join('.');
  }

  /** A lambda or a local function, keyed from its parent among its siblings (the banner). */
  #nestedKey(module: ModuleId, nested: Caller): string | undefined {
    const parent = this.#callerOf(module, nested);
    const parentKey = parent === undefined ? undefined : this.#keyOf(module, parent);
    if (parent === undefined || parentKey === undefined) {
      return undefined;
    }
    const siblings = this.#siblingsOf(module, parent);
    const typeOf = (node: Caller) => this.#nestedTypeKey(module, node);
    const type = typeOf(nested);
    const sameType = siblings.filter((sibling) => typeOf(sibling) === type);
    if (sameType.length === 1) {
      return `${parentKey}/${type}`;
    }
    const tree = this.#tree(module);
    const body = nodeSpelling(tree, nested);
    const same = sameType.filter((sibling) => nodeSpelling(tree, sibling) === body);
    return same.length === 1 ? `${parentKey}/${type}/${body}` : undefined;
  }

  /** The nested functions whose parent is `parent`: those it holds, not inside another. */
  #siblingsOf(module: ModuleId, parent: Caller): readonly Caller[] {
    return memo(this.#siblings, parent, () => {
      const tree = this.#tree(module);
      const found: Caller[] = [];
      const pending = [...childrenOf(tree, parent)];
      for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
        if (isNestedFunction(tree, next)) {
          found.push(next);
        } else {
          pending.push(...childrenOf(tree, next));
        }
      }
      return found;
    });
  }

  /** A nested function's type, as the body checking it found it; `?` where none did. */
  #nestedTypeKey(module: ModuleId, nested: Caller): string {
    const type = this.#bodyHolding(module, nested)?.functionOf(
      nested as Parameters<CheckedBody['functionOf']>[0],
    )?.type;
    return type === undefined ? '?' : this.#typeKey(type);
  }

  /** The checked body a nested function is checked in: its root's body, defaults or initializer. */
  #bodyHolding(module: ModuleId, nested: Caller): CheckedBody | undefined {
    const holders = this.#checker.inputs.holdersOf(module, nested);
    const item = holders.at(-1);
    if (item?.kind === 'VariableDeclaration') {
      return this.#checker.constantBodyOf(item);
    }
    const root = holders.find(
      (holder): holder is FunctionDeclaration =>
        holder.kind === 'FunctionDeclaration' && !isNested(this.#tree(module), holder),
    );
    if (root === undefined) {
      return undefined;
    }
    const inDefault = holders.some(
      (holder) => holder.kind === 'Parameter' && root.parameters.includes(holder as never),
    );
    return inDefault ? this.#checker.defaultsOf(root) : this.#checker.bodyOf(root);
  }

  /** The innermost caller holding `node`, itself aside. */
  #callerOf(module: ModuleId, node: SyntaxNode): Caller | undefined {
    const tree = this.#tree(module);
    return this.#checker.inputs
      .holdersOf(module, node)
      .find((holder) => holder !== node && isCaller(tree, holder));
  }

  #typeKey(type: Type): string {
    const key = (part: Type): string => typeKeys.keyWith(part, this.#identities, key);
    return key(type);
  }

  #tree(module: ModuleId): SyntaxTree {
    return this.#checker.inputs.treeOf(module);
  }
}

/** Whether `node` is a caller: a function, a top-level constant, or a field (the banner). */
function isCaller(tree: SyntaxTree, node: SyntaxNode): boolean {
  return (
    node.kind === 'Lambda' ||
    node.kind === 'FunctionDeclaration' ||
    node.kind === 'DeclaredField' ||
    (node.kind === 'VariableDeclaration' && tree.root.items.includes(node as never))
  );
}

/** Whether `node` is a lambda or a local function, which its parent keys (the banner). */
function isNestedFunction(tree: SyntaxTree, node: SyntaxNode): boolean {
  return node.kind === 'Lambda' || (node.kind === 'FunctionDeclaration' && isNested(tree, node));
}

/** Whether `node` is a lambda, or a function declared in a body rather than a module or trait. */
function isNested(tree: SyntaxTree, node: SyntaxNode): boolean {
  if (node.kind === 'Lambda') {
    return true;
  }
  return node.kind === 'FunctionDeclaration' && !isDeclaredAtTop(tree, node as FunctionDeclaration);
}

/** Whether `declaration` is a module's item or a trait's member. */
function isDeclaredAtTop(tree: SyntaxTree, declaration: FunctionDeclaration): boolean {
  return tree.root.items.some(
    (item) =>
      item === declaration ||
      (item.kind === 'TraitDeclaration' && item.members.includes(declaration as never)),
  );
}

function isIdentifier(value: unknown): value is { readonly text: string } {
  return typeof value === 'object' && value !== null && 'text' in value;
}

/**
 * `node` and everything under it as text: each node its kind and the words and values its fields
 * hold, then its children, so where it stands and how it is laid out count for nothing.
 */
function nodeSpelling(tree: SyntaxTree, node: SyntaxNode): string {
  const words = Object.entries(node).flatMap(([field, value]) =>
    field === 'span'
      ? []
      : [value]
          .flat(2)
          .filter(isWord)
          .map((word) => `${field}=${String(word)}`),
  );
  const children = childrenOf(tree, node).map((child) => nodeSpelling(tree, child));
  return `${node.kind}{${words.join(';')}}[${children.join(',')}]`;
}

function isWord(value: unknown): value is string | number | bigint | boolean {
  return ['string', 'number', 'bigint', 'boolean'].includes(typeof value);
}
