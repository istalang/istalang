/**
 * The checked body holding a node, found from where the node stands in its module's item. Five
 * owners check bodies: a function (its body, and its parameters' defaults as one body), the
 * function a struct's or a variant's fields read as (their defaults), a top-level constant (its
 * initializer and targets), a context constant (its initializer), and an annotation, whose value is
 * checked on its own wherever it stands. A lambda or local function is checked in the body holding
 * it, so it owns none. Read at a node, the passes of the field loops around it read as one
 * (pass-views.ts).
 */

import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import {
  type FieldsFunction,
  fieldsFunctionOf,
} from '../../../syntax/declarations/field-defaults.ts';
import { isDefaultOf } from '../../../syntax/declarations/fields.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Annotation } from '../../../syntax/items.ts';
import type { SyntaxNode } from '../../../syntax/tree/index.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import type { JoinedBody } from '../../surface/denotation.ts';
import type { CheckerContext } from '../context.ts';
import { passesAround } from './pass-views.ts';

/** What finding a holding body reads of the checker. */
type BodyOwners = Pick<
  CheckerContext,
  | 'inputs'
  | 'bodyOf'
  | 'defaultsOf'
  | 'constantBodyOf'
  | 'contextConstants'
  | 'annotations'
  | 'typeRules'
>;

/**
 * The checked body holding `node` of `module`, as the passes of the field loops around it read
 * it, joined (pass-views.ts); undefined outside every body.
 */
export function bodyHolding(
  checker: BodyOwners,
  module: ModuleId,
  node: SyntaxNode,
): JoinedBody | undefined {
  const path = checker.inputs.holdersOf(module, node);
  const body = checkedBodyOn(checker, module, path);
  return body === undefined ? undefined : passesAround(body, path, checker.typeRules);
}

/**
 * The checked body declaring `variable` of `module`, as the passes of the field loops around its
 * name read it: the one holding its name, or for a parameter of a function, that function's body,
 * which declares its parameters though their names stand in none; undefined for a variable no
 * body declares (a top-level constant's name, a bodiless function's parameter).
 */
export function bodyDeclaring(
  checker: BodyOwners,
  module: ModuleId,
  { name }: VariableEntity,
): JoinedBody | undefined {
  const path = checker.inputs.holdersOf(module, name);
  const [, parameter, declaration] = path;
  const body =
    checkedBodyOn(checker, module, path) ??
    (parameter?.kind === 'Parameter' &&
    parameter.name === name &&
    declaration?.kind === 'FunctionDeclaration'
      ? checker.bodyOf(declaration)
      : undefined);
  return body === undefined ? undefined : passesAround(body, path, checker.typeRules);
}

/**
 * The checked body holding the innermost of `path`, a node of `module` and the nodes holding it up
 * to its item, as checked: a field loop around it read as the body holding the loop.
 */
function checkedBodyOn(
  checker: BodyOwners,
  module: ModuleId,
  path: readonly SyntaxNode[],
): CheckedBody | undefined {
  const annotation = path.find((each): each is Annotation => each.kind === 'Annotation');
  return annotation === undefined
    ? bodyInItem(checker, path.toReversed())
    : checker.annotations.bodyOf(module, annotation);
}

/** The body holding the innermost of `inward`, an item and the nodes inside it down to a node. */
function bodyInItem(
  checker: BodyOwners,
  [item, part, inner, innermost]: readonly SyntaxNode[],
): CheckedBody | undefined {
  switch (item?.kind) {
    case 'FunctionDeclaration':
      return bodyInFunction(checker, item, part, inner);
    case 'TraitDeclaration':
      return part?.kind === 'FunctionDeclaration'
        ? bodyInFunction(checker, part, inner, innermost)
        : undefined;
    case 'VariableDeclaration':
      return part !== undefined && part !== item.type ? checker.constantBodyOf(item) : undefined;
    case 'ContextConstantDeclaration':
      return part === item.initializer ? checker.contextConstants.bodyOf(item) : undefined;
    case 'StructDeclaration':
    case 'SharedStructDeclaration':
      return isDefaultOf(part, inner)
        ? fieldDefaultsOf(checker, fieldsFunctionOf(item))
        : undefined;
    case 'EnumDeclaration':
      return part?.kind === 'Variant' && isDefaultOf(inner, innermost)
        ? fieldDefaultsOf(checker, fieldsFunctionOf(item, part))
        : undefined;
    default:
      return undefined;
  }
}

/**
 * The body holding `inner` inside `part` of the function `declaration`: its body, the one block a
 * function holds, where a parameter's pattern is declared too (§6.1), or its defaults.
 */
function bodyInFunction(
  checker: BodyOwners,
  declaration: FunctionDeclaration,
  part: SyntaxNode | undefined,
  inner: SyntaxNode | undefined,
): CheckedBody | undefined {
  if (inOwnBody(part, inner)) {
    return checker.bodyOf(declaration);
  }
  return isDefaultOf(part, inner) ? checker.defaultsOf(declaration) : undefined;
}

/**
 * The function whose own body holds the innermost of `path`, a node and the nodes holding it up to
 * its item: a function's, a trait's default method's, through every lambda and local function
 * between; none for a node its defaults, a constant or a field's default hold.
 */
export function functionBodyOn(path: readonly SyntaxNode[]): FunctionDeclaration | undefined {
  const [item, part, inner, innermost] = path.toReversed();
  const [declaration, block, pattern] =
    item?.kind === 'TraitDeclaration' ? [part, inner, innermost] : [item, part, inner];
  return declaration?.kind === 'FunctionDeclaration' && inOwnBody(block, pattern)
    ? declaration
    : undefined;
}

/** Whether `part` of a function, holding `inner`, is its body: its block or a parameter pattern. */
function inOwnBody(part: SyntaxNode | undefined, inner: SyntaxNode | undefined): boolean {
  return part?.kind === 'Block' || (part?.kind === 'Parameter' && inner === part.pattern);
}

function fieldDefaultsOf(
  checker: BodyOwners,
  fields: FieldsFunction | undefined,
): CheckedBody | undefined {
  return fields === undefined ? undefined : checker.defaultsOf(fields);
}
