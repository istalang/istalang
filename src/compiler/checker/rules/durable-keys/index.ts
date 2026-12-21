/**
 * Durable keys (docs/arch/architecture.md, "Persisted indexes have durable keys"): the one
 * spelling of what a program keeps across builds. Callers' keys (§6.1) are spelled here, as are
 * lowering's entry keys and table keys, which it reads through ../../surface/durable-keys.ts. A
 * key is never a position: an edit above what it names, or reformatting it, leaves the key alone.
 *
 * - **A declaration** by its module's canonical name and its own name, kept apart, never joined as
 *   its qualified name: a static `Approval.render` of `/pkg/main` and a function `render` of
 *   `/pkg/main.Approval` share the qualified name `/pkg/main.Approval.render`, yet are two
 *   functions. A function adds its written parameters' types, so an overload is told apart by what
 *   it takes, never by its place among its name's. A top-level or context constant's initializer
 *   and a field's default call as their declarations.
 * - **A nested function**, a lambda or a local function (§6.4), is keyed from its parent, the
 *   innermost function or annotation holding it, recursively. Among its siblings, the nested
 *   functions with that parent, it is its parent's key and its type, where no sibling has the same
 *   type; else and its normalized code (../../../syntax/tree/normalized-code.ts), where no sibling
 *   has the same type and code.
 * - **An annotation** (§5.5) is keyed from what it annotates, the innermost function, constant,
 *   field or named type holding it, else its module, and its normalized code: a lambda it holds is
 *   nested in the annotation, which is checked on its own.
 * - **Ties are a parameter.** Where siblings still tie, a caller has no key, nor does anything
 *   keyed from it (§6.1 states this best effort; ./keyless-calls.ts warns); an entry, which must
 *   be keyed, takes its ordinal among the tied, in source order. A tie is the only place the two
 *   differ.
 * - **A field loop** by its ordinal among the field loops of the outermost declaration holding
 *   it, in source order (never a block or an offset).
 * - **A type** by the one structural walk every type key is (`keyWith`), each identity by its
 *   qualified name (`qualifiedIdentities`), never by how a message prints it: every instance of a
 *   generic body is one caller. A type still open, as a body that failed to check leaves a
 *   lambda's, is spelled `?` in a caller's key alone: such a program never lowers, and a table key
 *   refuses one.
 *
 * test/golden/caller-keys.test.ts holds how callers' keys are spelled.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { fieldsFunctionOf } from '../../../syntax/declarations/field-defaults.ts';
import type { DeclaredField } from '../../../syntax/declarations/fields.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Variant } from '../../../syntax/declarations/type-declarations.ts';
import type { Lambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { FieldLoopHeader } from '../../../syntax/expressions/collections.ts';
import type { Annotation } from '../../../syntax/items.ts';
import { isNode, type SyntaxNode, type SyntaxTree } from '../../../syntax/tree/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import { normalizedCode } from '../../../syntax/tree/normalized-code.ts';
import { childrenOf, nestsFunction, nodesUnder } from '../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import type { DurableKeyQueries, KeyedDeclaration } from '../../surface/durable-keys.ts';
import { declaredNameOf, qualifiedIdentities } from '../../surface/qualified-names.ts';
import { typeKeys } from '../../types/identity/type-keys/index.ts';
import type { IdentitySpelling } from '../../types/identity/type-keys/structure.ts';
import type { Type } from '../../types/type/index.ts';
import {
  type AnnotationHolder,
  type FieldsOwner,
  inSourceOrder,
  isAnnotationHolder,
  isFieldLoop,
  isFieldsOwner,
  isKeyed,
  type Keyed,
  type NamedType,
  type Nested,
  type Parent,
  type Ties,
  tiedKey,
} from './keyed-nodes.ts';

/** What keying reads of a checked program. */
export type KeyingChecker = Pick<
  CheckerContext,
  | 'inputs'
  | 'moduleOf'
  | 'bodyOf'
  | 'defaultsOf'
  | 'constantBodyOf'
  | 'parametersOf'
  | 'overloadsOf'
  | 'annotations'
  | 'contextConstants'
>;

/** Each program's durable keys, memoized on their nodes. */
export class DurableKeys implements DurableKeyQueries {
  readonly #checker: KeyingChecker;
  readonly #keys: Readonly<Record<Ties, WeakMap<Parent, string | undefined>>> = {
    unkeyed: new WeakMap(),
    ordinal: new WeakMap(),
  };
  readonly #siblings = new WeakMap<Parent, readonly Nested[]>();
  readonly #annotations = new WeakMap<SyntaxNode, readonly Annotation[]>();
  readonly #fieldLoops = new WeakMap<SyntaxNode, readonly FieldLoopHeader[]>();
  readonly #tableKeys = new Map<string, string>();
  readonly #closed: IdentitySpelling;
  readonly #open: IdentitySpelling;

  constructor(checker: KeyingChecker) {
    this.#checker = checker;
    this.#closed = qualifiedIdentities(checker, (type) =>
      unreachable(`A ${type.kind} type has no table key.`),
    );
    this.#open = qualifiedIdentities(checker, () => '?');
  }

  callerAt(module: ModuleId, site: NodeOf<string>): string | undefined {
    const caller = isNode(site) ? this.#callerOf(module, site) : undefined;
    return caller === undefined ? undefined : this.#keyOf(module, caller, 'unkeyed');
  }

  declaration(declaration: KeyedDeclaration): string {
    return this.#declarationKey(declaration, 'ordinal') ?? unreachable('An entry has a key.');
  }

  nested(module: ModuleId, nested: Lambda | FunctionDeclaration): string {
    return this.#keyOf(module, nested, 'ordinal') ?? unreachable('An entry has a key.');
  }

  annotation(module: ModuleId, annotation: Annotation): string {
    return this.#keyOf(module, annotation, 'ordinal') ?? unreachable('An entry has a key.');
  }

  fieldLoop(module: ModuleId, header: FieldLoopHeader): number {
    const tree = this.#tree(module);
    const holders = this.#checker.inputs.holdersOf(module, header);
    const root = holders.findLast((holder) => isKeyed(tree, holder)) ?? tree.root;
    const headers = memo(this.#fieldLoops, root, () =>
      inSourceOrder(
        tree,
        nodesUnder(tree, root).flatMap((node) => (isFieldLoop(node) ? [node.header] : [])),
      ),
    );
    const at = headers.indexOf(header);
    return at < 0 ? unreachable('A field loop is under its declaration.') : at;
  }

  type(type: Type): string {
    return memo(this.#tableKeys, typeKeys.typeKey(type), () =>
      typeKeys.keyWith(type, this.#closed, (part) => this.type(part)),
    );
  }

  #keyOf(module: ModuleId, node: Parent, ties: Ties): string | undefined {
    return memo(this.#keys[ties], node, () => {
      if (node.kind === 'Annotation') {
        return this.#annotationKey(module, node, ties);
      }
      const nested = this.#asNested(module, node);
      if (nested !== undefined) {
        return this.#nestedKey(module, nested, ties);
      }
      switch (node.kind) {
        case 'FunctionDeclaration':
        case 'VariableDeclaration':
        case 'ContextConstantDeclaration':
          return this.#declarationKey(node, ties);
        case 'DeclaredField':
          return this.#fieldKey(module, node);
        default:
          // A lambda is nested in what holds it, keyed above.
          return;
      }
    });
  }

  #declarationKey(declaration: KeyedDeclaration, ties: Ties): string | undefined {
    if (declaration.kind !== 'FunctionDeclaration') {
      return this.#nameKey(declaration);
    }
    const key = this.#signatureKey(declaration);
    const overloads = this.#checker.overloadsOf(declaration);
    if (!overloads.includes(declaration)) {
      return unreachable(`${key} is keyed outside its own overload set.`);
    }
    const tied = overloads.filter(
      (each) => each === declaration || this.#signatureKey(each) === key,
    );
    return tiedKey(key, tied, declaration, ties);
  }

  /** A function's name and its written parameters' types (the banner). */
  #signatureKey(declaration: FunctionDeclaration): string {
    const taken = this.#checker.parametersOf(declaration).map(({ type }) => this.#callerType(type));
    return `${this.#nameKey(declaration)}(${taken.join(',')})`;
  }

  #nameKey(declaration: KeyedDeclaration | NamedType): string {
    const { module, name } = declaredNameOf(this.#checker, declaration);
    return JSON.stringify([module, name]);
  }

  /** A field's default: its struct's or enum's name, its variant's and its own. */
  #fieldKey(module: ModuleId, field: DeclaredField): string | undefined {
    const place = this.#fieldPlace(module, field);
    if (place === undefined) {
      return undefined;
    }
    const { module: declaring, name } = declaredNameOf(this.#checker, place.owner);
    const names = [place.variant, field].flatMap((each) =>
      each === undefined ? [] : [each.name.text],
    );
    return JSON.stringify([declaring, [name, ...names].join('.')]);
  }

  /** The struct or enum declaring `field`, and the variant it is among, for an enum's. */
  #fieldPlace(
    module: ModuleId,
    field: DeclaredField,
  ): { readonly owner: FieldsOwner; readonly variant: Variant | undefined } | undefined {
    const holders = this.#checker.inputs.holdersOf(module, field);
    const owner = holders.find((holder): holder is FieldsOwner => isFieldsOwner(holder));
    const variant = holders.find((holder): holder is Variant => holder.kind === 'Variant');
    return owner === undefined ? undefined : { owner, variant };
  }

  /** A lambda or a local function, keyed from its parent among its siblings (the banner). */
  #nestedKey(module: ModuleId, nested: Nested, ties: Ties): string | undefined {
    const parent = this.#parentOf(module, nested);
    const parentKey = parent === undefined ? undefined : this.#keyOf(module, parent, ties);
    if (parent === undefined || parentKey === undefined) {
      return undefined;
    }
    const typeOf = (each: Nested) => this.#nestedTypeKey(module, each);
    const type = typeOf(nested);
    const sameType = this.#siblingsOf(module, parent).filter((each) => typeOf(each) === type);
    if (sameType.length === 1) {
      return `${parentKey}/${type}`;
    }
    const codeOf = (each: Nested) => normalizedCode(this.#tree(module), each).text;
    const code = codeOf(nested);
    const same = sameType.filter((each) => codeOf(each) === code);
    return tiedKey(
      `${parentKey}/${type}/${code}`,
      inSourceOrder(this.#tree(module), same),
      nested,
      ties,
    );
  }

  /** What an annotation annotates, then its code (the banner). */
  #annotationKey(module: ModuleId, annotation: Annotation, ties: Ties): string | undefined {
    const tree = this.#tree(module);
    const holder = this.#annotatedBy(module, annotation);
    const holderKey = this.#holderKey(module, holder, ties);
    if (holderKey === undefined) {
      return undefined;
    }
    const codeOf = (each: Annotation) => normalizedCode(tree, each).text;
    const code = codeOf(annotation);
    const alike = this.#annotationsOf(module, holder).filter((each) => codeOf(each) === code);
    return tiedKey(`${holderKey}${code}`, alike, annotation, ties);
  }

  #holderKey(module: ModuleId, holder: AnnotationHolder, ties: Ties): string | undefined {
    if (holder.kind === 'Module') {
      return JSON.stringify([module]);
    }
    return isKeyed(this.#tree(module), holder)
      ? this.#keyOf(module, holder, ties)
      : this.#nameKey(holder);
  }

  /** The innermost function, constant, field or named type holding `annotation`, else its module. */
  #annotatedBy(module: ModuleId, annotation: Annotation): AnnotationHolder {
    const tree = this.#tree(module);
    return (
      this.#checker.inputs
        .holdersOf(module, annotation)
        .find((holder): holder is AnnotationHolder => isAnnotationHolder(tree, holder)) ?? tree.root
    );
  }

  /** The annotations `holder` is what annotates, in source order. */
  #annotationsOf(module: ModuleId, holder: AnnotationHolder): readonly Annotation[] {
    return memo(this.#annotations, holder, () => {
      const tree = this.#tree(module);
      const under = nodesUnder(tree, holder).filter(
        (node): node is Annotation =>
          node.kind === 'Annotation' && this.#annotatedBy(module, node) === holder,
      );
      return inSourceOrder(tree, under);
    });
  }

  /** The nested functions whose parent is `parent`: those it holds, not inside another. */
  #siblingsOf(module: ModuleId, parent: Parent): readonly Nested[] {
    return memo(this.#siblings, parent, () => {
      const tree = this.#tree(module);
      const found: Nested[] = [];
      const pending = [...childrenOf(tree, parent)];
      for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
        if (nestsFunction(next)) {
          found.push(next);
        } else if (next.kind !== 'Annotation') {
          pending.push(...childrenOf(tree, next));
        }
      }
      return found;
    });
  }

  /** A nested function's type, as the body checking it found it; `?` where none did. */
  #nestedTypeKey(module: ModuleId, nested: Nested): string {
    const type = this.#bodyHolding(module, nested)?.functionOf(nested)?.type;
    return type === undefined ? '?' : this.#callerType(type);
  }

  /**
   * The checked body a nested function is checked in: the innermost annotation's holding it, else
   * its outermost caller's: a function's body or defaults, a constant's initializer, or the
   * defaults of the fields a field's default is among.
   */
  #bodyHolding(module: ModuleId, nested: Nested): CheckedBody | undefined {
    const holders = this.#checker.inputs.holdersOf(module, nested);
    const annotation = holders.find((holder) => holder.kind === 'Annotation');
    if (annotation?.kind === 'Annotation') {
      return this.#checker.annotations.bodyOf(module, annotation);
    }
    const tree = this.#tree(module);
    const root = holders.findLast((holder): holder is Keyed => isKeyed(tree, holder));
    switch (root?.kind) {
      case 'VariableDeclaration':
        return this.#checker.constantBodyOf(root);
      case 'ContextConstantDeclaration':
        return this.#checker.contextConstants.bodyOf(root);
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
    const place = this.#fieldPlace(module, field);
    const { owner, variant } = place ?? {};
    if (owner?.kind !== 'EnumDeclaration') {
      const fields = owner === undefined ? undefined : fieldsFunctionOf(owner);
      return fields === undefined ? undefined : this.#checker.defaultsOf(fields);
    }
    const fields = variant === undefined ? undefined : fieldsFunctionOf(owner, variant);
    return fields === undefined ? undefined : this.#checker.defaultsOf(fields);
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

  /** What `nested` is keyed from: the innermost caller or annotation holding it. */
  #parentOf(module: ModuleId, nested: Nested): Parent | undefined {
    const tree = this.#tree(module);
    return this.#checker.inputs
      .holdersOf(module, nested)
      .find(
        (holder): holder is Parent =>
          holder !== nested && (holder.kind === 'Annotation' || isKeyed(tree, holder)),
      );
  }

  /** A type in a caller's key: a type still open spelled `?` (the banner). */
  #callerType(type: Type): string {
    return typeKeys.keyWith(type, this.#open, (part) => this.#callerType(part));
  }

  #tree(module: ModuleId): SyntaxTree {
    return this.#checker.inputs.treeOf(module);
  }
}
