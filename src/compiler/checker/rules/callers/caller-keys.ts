/**
 * Callers' keys (§6.1): what a call passes a callee's `__caller`, the calling function's durable
 * identity, spelled here and digested by lowering (definition/keys/digests.ts), which asks only
 * for a call whose callee takes `__caller`. A key is never a position: an edit above a caller, or
 * reformatting it, leaves its key alone, so state a program keeps by it outlives an upgrade keeping
 * the caller's name.
 *
 * - The caller of a call is the innermost function holding it: a module's function, a static or a
 *   method, keyed by its qualified name (../../surface/qualified-names.ts) and its written
 *   parameters' types, so an overload is told apart by what it takes, never by its place among its
 *   name's (inserting one re-keys none); or a lambda or a local function (a lambda bound to a name,
 *   §6.4). A top-level constant's initializer and a field's default call as their declarations,
 *   keyed by their qualified names.
 * - A nested function is keyed from its parent, the innermost function holding it, recursively.
 *   Among its siblings, the nested functions with that parent, it is its parent's key and its
 *   type, where no sibling has the same type; else and its code, where no sibling has the same type
 *   and code; else it has no key, nor does a function nested in it. So a sibling of the same type
 *   added later re-keys it and what it holds: best effort, which the spec states.
 * - A type is spelled by the one structural walk every type key is (`structureKeyOf`), each
 *   identity by its qualified name (`qualifiedIdentities`), as table keys spell them, never by how a
 *   message prints it: every instance of a generic body is one caller. Its code is its source text
 *   with comments and layout taken out, a space kept only where it parts two words, so
 *   reformatting counts for nothing, and neither does how the compiler's tree holds it, which may
 *   change from one release to the next. Rejected: the tree's nodes (a field renamed would re-key
 *   what users keep), the formatter and scanning the text again, which only the compiler's front
 *   may. test/golden/caller-keys.test.ts holds how keys are spelled.
 * - A type still open, as a body that failed to check leaves a lambda's, is spelled `?`: such a
 *   program never lowers, so the key is only the checker's, for its warning.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { fieldsFunctionOf } from '../../../syntax/declarations/field-defaults.ts';
import type { DeclaredField } from '../../../syntax/declarations/fields.ts';
import {
  type FunctionDeclaration,
  isCallerParameter,
} from '../../../syntax/declarations/functions.ts';
import type { Lambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import { isNode, type SyntaxNode, type SyntaxTree } from '../../../syntax/tree/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import { childrenOf, extentIn, nestsFunction } from '../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import type { CallerKeyQueries } from '../../surface/caller-keys.ts';
import { qualifiedIdentities, qualifiedNameOf } from '../../surface/qualified-names.ts';
import { typeKeys } from '../../types/identity/type-keys/index.ts';
import type { IdentitySpelling } from '../../types/identity/type-keys/structure.ts';
import type { Type } from '../../types/type/index.ts';

/** What keying callers reads of a checked program. */
export type CallerChecker = Pick<
  CheckerContext,
  'inputs' | 'moduleOf' | 'bodyOf' | 'defaultsOf' | 'constantBodyOf' | 'parametersOf'
>;

/** What a call may be made in the name of: a function, a top-level constant, a field's default. */
type Keyed = FunctionDeclaration | Lambda | DeclaredField | VariableDeclaration;

/** A lambda or a local function, which its parent keys (the banner). */
type Nested = FunctionDeclaration | Lambda;

/** Each program's callers' keys, memoized on their nodes. */
export class CallerKeys implements CallerKeyQueries {
  readonly #checker: CallerChecker;
  readonly #keys = new WeakMap<Keyed, string | undefined>();
  readonly #siblings = new WeakMap<Keyed, readonly Nested[]>();
  readonly #code = new WeakMap<Nested, string>();
  readonly #identities: IdentitySpelling;

  constructor(checker: CallerChecker) {
    this.#checker = checker;
    this.#identities = qualifiedIdentities(checker, () => '?');
  }

  /** None also where the nested function holding the call has no key (the banner). */
  keyAt(module: ModuleId, site: NodeOf<string>): string | undefined {
    const caller = isNode(site) ? this.#callerOf(module, site) : undefined;
    return caller === undefined ? undefined : this.#keyOf(module, caller);
  }

  #keyOf(module: ModuleId, caller: Keyed): string | undefined {
    return memo(this.#keys, caller, () => {
      const nested = this.#asNested(module, caller);
      if (nested !== undefined) {
        return this.#nestedKey(module, nested);
      }
      switch (caller.kind) {
        case 'FunctionDeclaration':
          return this.#functionKey(caller);
        case 'DeclaredField':
          return this.#fieldKey(module, caller);
        case 'VariableDeclaration':
          return qualifiedNameOf(this.#checker, caller);
        default:
          // A lambda is nested in what holds it, keyed above.
          return;
      }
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

  /** A field's default: its struct's or enum's qualified name, its variant's and its own. */
  #fieldKey(module: ModuleId, field: DeclaredField): string | undefined {
    const holders = this.#checker.inputs.holdersOf(module, field);
    const owner = holders.find((holder) => isFieldsOwner(holder));
    if (owner === undefined || !isFieldsOwner(owner)) {
      return undefined;
    }
    const variant = holders.find((holder) => holder.kind === 'Variant');
    const names = [variant, field].flatMap((each) =>
      each !== undefined && 'name' in each ? [each.name.text] : [],
    );
    return [qualifiedNameOf(this.#checker, owner), ...names].join('.');
  }

  /** A lambda or a local function, keyed from its parent among its siblings (the banner). */
  #nestedKey(module: ModuleId, nested: Nested): string | undefined {
    const parent = this.#callerOf(module, nested);
    const parentKey = parent === undefined ? undefined : this.#keyOf(module, parent);
    if (parent === undefined || parentKey === undefined) {
      return undefined;
    }
    const typeOf = (each: Nested) => this.#nestedTypeKey(module, each);
    const type = typeOf(nested);
    const sameType = this.#siblingsOf(module, parent).filter((each) => typeOf(each) === type);
    if (sameType.length === 1) {
      return `${parentKey}/${type}`;
    }
    const code = this.#codeOf(module, nested);
    const same = sameType.filter((each) => this.#codeOf(module, each) === code);
    return same.length === 1 ? `${parentKey}/${type}/${code}` : undefined;
  }

  /** The nested functions whose parent is `parent`: those it holds, not inside another. */
  #siblingsOf(module: ModuleId, parent: Keyed): readonly Nested[] {
    return memo(this.#siblings, parent, () => {
      const tree = this.#tree(module);
      const found: Nested[] = [];
      const pending = [...childrenOf(tree, parent)];
      for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
        if (nestsFunction(next)) {
          found.push(next);
        } else {
          pending.push(...childrenOf(tree, next));
        }
      }
      return found;
    });
  }

  /** A nested function's type, as the body checking it found it; `?` where none did. */
  #nestedTypeKey(module: ModuleId, nested: Nested): string {
    const type = this.#bodyHolding(module, nested)?.functionOf(nested)?.type;
    return type === undefined ? '?' : this.#typeKey(type);
  }

  /**
   * The checked body a nested function is checked in, its outermost caller's: a function's body or
   * defaults, a constant's initializer, or the defaults of the fields a field's default is among.
   */
  #bodyHolding(module: ModuleId, nested: Nested): CheckedBody | undefined {
    const holders = this.#checker.inputs.holdersOf(module, nested);
    const tree = this.#tree(module);
    const root = holders.findLast((holder): holder is Keyed => isKeyed(tree, holder));
    switch (root?.kind) {
      case 'VariableDeclaration':
        return this.#checker.constantBodyOf(root);
      case 'DeclaredField':
        return this.#fieldDefaults(module, root);
      case 'FunctionDeclaration': {
        const inDefault = holders.some(
          (holder) =>
            holder.kind === 'Parameter' && root.parameters.some((each) => each === holder),
        );
        return inDefault ? this.#checker.defaultsOf(root) : this.#checker.bodyOf(root);
      }
      default:
        return undefined;
    }
  }

  /** The checked defaults of the fields `field` is among (§5.2). */
  #fieldDefaults(module: ModuleId, field: DeclaredField): CheckedBody | undefined {
    const holders = this.#checker.inputs.holdersOf(module, field);
    const owner = holders.find((holder) => isFieldsOwner(holder));
    const variant = holders.find((holder) => holder.kind === 'Variant');
    if (owner === undefined || !isFieldsOwner(owner)) {
      return undefined;
    }
    const fields = owner.kind === 'EnumDeclaration' ? undefined : fieldsFunctionOf(owner);
    const variantFields =
      owner.kind === 'EnumDeclaration' && variant?.kind === 'Variant'
        ? fieldsFunctionOf(owner, variant)
        : fields;
    return variantFields === undefined ? undefined : this.#checker.defaultsOf(variantFields);
  }

  /** `nested`'s code: its source text, its comments and whitespace taken out (the banner). */
  #codeOf(module: ModuleId, nested: Nested): string {
    return memo(this.#code, nested, () => {
      const tree = this.#tree(module);
      const { start, end } = extentIn(tree, nested);
      const { text } = tree.source;
      let code = '';
      let at = start;
      for (const { span } of tree.comments) {
        if (span.start >= start && span.end <= end) {
          code += text.slice(at, span.start);
          at = span.end;
        }
      }
      // A space parts two words, which a reformat never joins; any other is layout.
      return (code + text.slice(at, end))
        .replaceAll(/\s+/gu, ' ')
        .replaceAll(/(?<!\w) | (?!\w)/gu, '');
    });
  }

  /** `node`, where it is a lambda or a function declared inside another function. */
  #asNested(module: ModuleId, node: Keyed): Nested | undefined {
    if (node.kind === 'Lambda') {
      return node;
    }
    const parent = node.kind === 'FunctionDeclaration' ? this.#callerOf(module, node) : undefined;
    return node.kind === 'FunctionDeclaration' && parent !== undefined && nestsFunction(parent)
      ? node
      : undefined;
  }

  /** The innermost caller holding `node`, itself aside. */
  #callerOf(module: ModuleId, node: SyntaxNode): Keyed | undefined {
    const tree = this.#tree(module);
    return this.#checker.inputs
      .holdersOf(module, node)
      .find((holder): holder is Keyed => holder !== node && isKeyed(tree, holder));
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
function isKeyed(tree: SyntaxTree, node: SyntaxNode): node is Keyed {
  switch (node.kind) {
    case 'Lambda':
    case 'FunctionDeclaration':
    case 'DeclaredField':
      return true;
    case 'VariableDeclaration':
      return tree.root.items.some((item) => item === node);
    default:
      return false;
  }
}

/** Whether `node` declares fields with defaults, a field's default called as its declaration. */
function isFieldsOwner(
  node: SyntaxNode,
): node is Extract<
  SyntaxNode,
  { kind: 'StructDeclaration' | 'SharedStructDeclaration' | 'EnumDeclaration' }
> {
  return (
    node.kind === 'StructDeclaration' ||
    node.kind === 'SharedStructDeclaration' ||
    node.kind === 'EnumDeclaration'
  );
}
