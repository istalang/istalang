/**
 * Instances (§8.1: generics are compiled per instantiation): what one function-table entry is.
 *
 * - An instance is a declaration with concrete type arguments and the concrete witnesses of its
 *   constraints (§8.2). Its entry takes every parameter, computing those a call leaves out from
 *   their defaults in its prologue (§5.2, §6.1), so a function named as a value of a shorter type
 *   is that entry too; only an extern, which computes nothing, has a second entry computing them
 *   (tables.ts).
 * - A body is checked once, generically (checker), so lowering one instance reads the body through
 *   its substitution (checker/wiring/body/facts/instantiation.ts), and closes every call it makes
 *   (../calls/closed-calls.ts). Its defaults are checked apart from its body, in a body of their
 *   own, which its prologue reads (`BodyOwner`).
 * - Two instances are one entry when their key is: the declaration and its arguments' types.
 *   Witnesses are coherent (§8.2), the same for the same types wherever they are found, so the
 *   types decide them.
 * - A lambda or local function (§6.4) is an entry of its own per instance of the top-level
 *   function holding it: it is checked within that body, so it reads the body through the same
 *   substitution, and its key is the instance's plus its node. A lambda in a top-level constant's
 *   value is one entry, owned by the constant, which has no type parameters to substitute.
 */

import type { ConstantClosureOwner } from '../../checker/surface/constant-form.ts';
import type { FunctionInstance } from '../../checker/surface/witness-closing.ts';
import { isMarkParameter, type QualifierLookup } from '../../checker/types/marks/function-kinds.ts';
import type { FunctionType, Type } from '../../checker/types/type/index.ts';
import { simpleMark } from '../../checker/types/type/mark-orders.ts';
import { programModule } from '../../program/modules.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { ContextConstantDeclaration } from '../../syntax/declarations/index.ts';
import { typeParametersOf } from '../../syntax/declarations/type-parameters.ts';
import type { Lambda } from '../../syntax/expressions/closures/lambdas.ts';
import type { FieldLoopHeader } from '../../syntax/expressions/collections/index.ts';
import type { LoweringChecker } from '../declared-types.ts';
import type { EntryKeys } from './entry-keys.ts';
import { qualifiedNameOf, tableKey } from './names.ts';
import { isStandIn } from './stencils.ts';

/** A lambda or local function inside one instance of the top-level function holding it. */
export interface NestedInstance {
  readonly owner: BodyOwner;
  readonly node: Lambda | FunctionDeclaration;
}

/**
 * What a lowered body belongs to: an instance of a function, the defaults of one, which its
 * prologue computes (§6.1), a top-level or context constant's initializer, or an annotation (§5.5);
 * and the passes of the field loops it is lowered inside (§11.2), outermost first,
 * each read as checked.
 */
export type BodyOwner = (
  | { readonly kind: 'function'; readonly instance: FunctionInstance }
  | ConstantClosureOwner
  | { readonly kind: 'contextConstant'; readonly declaration: ContextConstantDeclaration }
) & { readonly passes?: readonly FieldPassStep[] };

function hasInstance(
  owner: BodyOwner,
): owner is Extract<BodyOwner, { instance: FunctionInstance }> {
  return owner.kind === 'function' || owner.kind === 'defaults';
}

/** The function instance `owner` belongs to: its body's or its defaults'; none for a constant's. */
export function ownerInstance(owner: BodyOwner): FunctionInstance | undefined {
  return hasInstance(owner) ? owner.instance : undefined;
}

/** A pass of a field loop a body is lowered in (§11.2): the loop's header, and the field it visits. */
export interface FieldPassStep {
  readonly header: FieldLoopHeader;
  readonly field: string;
}

/** The module whose syntax and bindings a lowered body reads. */
export function ownerModule(checker: Pick<LoweringChecker, 'moduleOf'>, owner: BodyOwner) {
  if (owner.kind === 'annotation') {
    return owner.module;
  }
  return checker.moduleOf(hasInstance(owner) ? owner.instance.declaration : owner.declaration);
}

/**
 * The instance of `declaration` that nothing calls in code of a kind, with its `written` type
 * arguments: a start, which a host runs (§17.3), or a conversion's own function. A mark parameter
 * left unwritten (`M in Mark`) is `"simple"`: a conversion's converter is simple code.
 */
export function rootInstance(
  lookup: QualifierLookup,
  declaration: FunctionDeclaration,
  written: readonly Type[] = [],
): FunctionInstance {
  const rest = typeParametersOf(declaration.typeParameters)
    .slice(written.length)
    .filter((parameter) => isMarkParameter(lookup, parameter))
    .map(() => simpleMark);
  return { declaration, typeArguments: [...written, ...rest], witnesses: new Map() };
}

/**
 * A conversion of parts lowering writes an entry for (§8.1), one per pair of types, wherever the
 * pair is met: a value of `from` made to fit `to` as the checker fits them (`converting`), or a
 * function of type `from` wrapped as one of `to`, converting what it takes and gives (`wrapping`).
 * Its pair alone names and places it (functions/fits/), so no site it was met at shows.
 */
export type ConversionEntry =
  | { readonly kind: 'converting'; readonly from: Type; readonly to: Type }
  | { readonly kind: 'wrapping'; readonly from: FunctionType; readonly to: FunctionType };

/** A conversion's name: both types' table keys. */
export function conversionName(checker: LoweringChecker, entry: ConversionEntry): string {
  return `${tableKey(checker, entry.from)} as ${tableKey(checker, entry.to)}`;
}

/** The key of a nested function's entry: its owner's, then where its node stands. */
export function nestedKey(keys: EntryKeys, nested: NestedInstance): string {
  return `${ownerKey(keys, nested.owner)}#${keys.node(nested.node.span, nested.owner)}`;
}

function ownerKey(keys: EntryKeys, owner: BodyOwner): string {
  const own = bodyKey(keys, owner);
  const passes = (owner.passes ?? []).map(
    ({ header, field }) => `[${keys.node(header.span, owner)}.${field}]`,
  );
  return `${own}${passes.join('')}`;
}

/** The key of the syntax and specialization a nested body reads. */
function bodyKey(keys: EntryKeys, owner: BodyOwner): string {
  switch (owner.kind) {
    case 'annotation':
      return `annotation ${keys.node(owner.annotation.span, owner)}`;
    case 'constant':
    case 'contextConstant':
      return `${owner.kind} ${keys.declaration(owner.declaration)}`;
    case 'defaults':
      return `${instanceKey(keys, owner.instance)}=`;
    case 'function':
      return instanceKey(keys, owner.instance);
    default: {
      const unhandled: never = owner;
      return unhandled;
    }
  }
}

/** A nested function's name: its owner's, then its own name, or where a lambda stands. */
export function nestedName(
  checker: LoweringChecker,
  nested: NestedInstance,
  where: string,
): string {
  const { node } = nested;
  const own = node.name === undefined ? `lambda@${where}` : node.name.text;
  const passes = (nested.owner.passes ?? []).map(({ field }) => `[${field}]`);
  return `${ownerName(checker, nested.owner)}${passes.join('')}.${own}`;
}

function ownerName(checker: LoweringChecker, owner: BodyOwner): string {
  if (owner.kind === 'annotation') {
    return `${programModule(checker.program, owner.module).name}.annotation`;
  }
  return hasInstance(owner)
    ? instanceName(checker, owner.instance)
    : qualifiedNameOf(checker, owner.declaration);
}

/** The key two instances share exactly when they are one entry. */
export function instanceKey(keys: EntryKeys, instance: FunctionInstance): string {
  const typeArguments = instance.typeArguments.map((type) => keys.type(type));
  return `${keys.declaration(instance.declaration)}<${typeArguments.join(',')}>`;
}

/**
 * An instance's name in the Definition (definition.md, "Names"): the declaration's, with its type
 * arguments' table keys, a stand-in spelled as the parameter it stands for (stencils.ts).
 */
export function instanceName(checker: LoweringChecker, instance: FunctionInstance): string {
  const { declaration, typeArguments } = instance;
  const parameters = typeParametersOf(declaration.typeParameters);
  const spelled = typeArguments.map((type, position) => {
    const parameter = parameters[position];
    return parameter !== undefined && isStandIn(checker, type)
      ? parameter.name.text
      : tableKey(checker, type);
  });
  const generic = spelled.length === 0 ? '' : `<${spelled.join(', ')}>`;
  return `${qualifiedNameOf(checker, declaration)}${generic}`;
}
