/**
 * Binding names inside declarations: functions and lambdas, and the parts of type declarations
 * (§5.2, §6.1, §8.1, §8.2, §11.3, §6.4, §4.6).
 *
 * A declaration's own name is defined by whoever owns its scope: the module for top-level ones
 * (module/module-scope.ts), the block for a local function. What is bound here is everything inside
 * it.
 *
 * - Type parameters are all defined before any constraint or default is bound, so they may refer
 *   to one another (`<A, B: Convertible<A>>`).
 * - A parameter's default may use the parameters before it (§6.1), so each parameter is defined
 *   after its own type and default are bound: its name, and the names its pattern binds, which the
 *   parameter owns, as a declaration owns its targets' (patterns.ts). A field's default may use the
 *   fields before it the same way (§5.2), as a parameter of the function the fields read as
 *   (syntax/declarations/field-defaults.ts).
 * - A named lambda's name is visible only inside the lambda (§6.4).
 * - `Self` is defined in a trait's scope and a shape's, and only there (§8.2, proposal 22 Rule 1).
 * - A generic declaration's annotations see its type parameters (§5.5), and nothing it declares
 *   after them: a function's are bound before its parameters are defined. A local function's see
 *   its own name, as its body does and a top-level function's do.
 * - A static function's owner (`Duration` in `fn Duration.zero()`) is a type use in the scope
 *   around the function, which inside a trait includes `Self`.
 */

import { selfType } from '../../../foundation/language/well-known/index.ts';
import { type Handlers, handlerOf } from '../../../foundation/structures/kind-table.ts';
import type { NominalDeclaration } from '../../syntax/declarations/associated-types.ts';
import {
  type TypeParameters,
  typeParametersOf,
  writtenTypeParametersOf,
} from '../../syntax/declarations/binders.ts';
import { fieldsFunctionOf } from '../../syntax/declarations/field-defaults.ts';
import { type FunctionDeclaration, implicitMarkOf } from '../../syntax/declarations/functions.ts';
import type { Declaration } from '../../syntax/declarations/index.ts';
import { nameDeclaredBy } from '../../syntax/declarations/index.ts';
import type { DeclaredStruct, ExternStructDeclaration } from '../../syntax/declarations/structs.ts';
import type {
  EnumDeclaration,
  ShapeDeclaration,
  TraitDeclaration,
  TypeAliasDeclaration,
  Variant,
} from '../../syntax/declarations/type-declarations.ts';
import { isBlockLambda, type Lambda } from '../../syntax/expressions/closures/lambdas.ts';
import type { Parameter } from '../../syntax/expressions/closures/parameters.ts';
import { bodyOf, type SyntaxNode } from '../../syntax/tree/index.ts';
import type { Invalid } from '../../syntax/tree/node.ts';
import { endOf } from '../../syntax/tree/span-order.ts';
import { binderDiagnostics } from '../diagnostics.ts';
import { contextEntity } from '../entities/implicit-parameters.ts';
import { selfEntity, typeEntity } from '../entities/types.ts';
import { variableEntity } from '../entities/variables.ts';
import type { LocalBinder } from '../module/local-binder.ts';
import { Scope } from '../module/scope.ts';
import { holdsNoNames } from './shared-handlers.ts';
import { bindTargets, bindVariableValue, spanThrough } from './statements.ts';
import {
  bindAliasBody,
  bindBinderAhead,
  bindBinderBehind,
  bindCondition,
  bindFields,
  bindFieldType,
  bindTypeBinder,
  checkRequiredFieldNames,
} from './types.ts';

export function bindFunction(
  binder: LocalBinder,
  node: FunctionDeclaration | Lambda,
  scope: Scope,
): void {
  const inner = Scope.nested(scope);
  if (node.kind === 'FunctionDeclaration') {
    if (node.owner !== undefined) {
      binder.use(node.owner, scope, 'type');
    }
    defineTypeParameters(binder, writtenTypeParametersOf(node.typeParameters), inner);
    binder.annotations(node, inner);
  } else if (node.name !== undefined) {
    binder.declareVariable(inner, node.name, node);
  }
  binder.enter(node, inner);
  if (node.kind === 'FunctionDeclaration') {
    bindMark(binder, node, inner);
  }
  bindParameters(binder, node, inner);
  bindContext(binder, node, inner);
  if (node.returnType !== undefined) {
    binder.walk.type(binder, node.returnType, inner);
  }
  const body = Scope.ofBody(inner, node);
  if (node.kind === 'Lambda') {
    if (isBlockLambda(node)) {
      binder.implicitParameter(node);
      binder.walk.block(binder, node.body, body);
    } else {
      binder.walk.expression(binder, node.body, body);
    }
    return;
  }
  const block = bodyOf(binder.tree, node);
  if (block !== undefined) {
    binder.walk.block(binder, block, body);
  }
}

/**
 * A function's `using` clause and the `__context` holding its context (§6.1,
 * entities/implicit-parameters.ts `contextEntity`), seen past where it stands, as a written
 * parameter is: its `as` name and the fields it binds bare. Unnamed, it is recorded, defined in no
 * scope.
 */
function bindContext(binder: LocalBinder, node: FunctionDeclaration | Lambda, scope: Scope): void {
  if (node.using !== undefined) {
    binder.walk.type(binder, node.using.shape, scope);
  }
  const holder = contextEntity(binder.module, node);
  const { pattern, span } = holder.owner;
  if (pattern !== undefined) {
    binder.walk.pattern(binder, pattern, scope, { into: scope, declaration: holder.owner });
  }
  const named = node.using?.alias !== undefined;
  if (named) {
    binder.declare(scope, holder.name, holder);
  } else {
    binder.record(holder.name, holder);
  }
  if (pattern !== undefined || named) {
    binder.enter(node, scope, span);
  }
}

function bindParameters(
  binder: LocalBinder,
  node: FunctionDeclaration | Lambda,
  scope: Scope,
): void {
  for (const parameter of node.parameters) {
    if (parameter.kind === 'Parameter' && parameter.type !== undefined) {
      binder.walk.type(binder, parameter.type, scope);
    }
  }
  bindDefaults(binder, { node, parameters: node.parameters }, scope, (parameter) => {
    if (parameter.pattern !== undefined) {
      binder.walk.pattern(binder, parameter.pattern, scope, {
        into: scope,
        declaration: parameter,
      });
    }
    if (parameter.name !== undefined) {
      binder.declareVariable(scope, parameter.name, parameter);
    }
  });
}

/**
 * The defaults of a struct's or a variant's fields, each seeing the fields before it (§5.2). The
 * fields' names were checked, repeats reported, and their types bound, with the fields.
 */
function bindFieldDefaults(
  binder: LocalBinder,
  owner: DeclaredStruct | Variant,
  fieldsFunction: FunctionDeclaration | undefined,
  scope: Scope,
): void {
  if (fieldsFunction === undefined) {
    return;
  }
  const inner = Scope.nested(scope);
  bindDefaults(binder, { node: owner, parameters: fieldsFunction.parameters }, inner, (field) => {
    if (field.name !== undefined) {
      binder.declare(inner, field.name, variableEntity(binder.module, field.name, field), {
        clash: false,
      });
    }
  });
}

/**
 * Parameters, or fields as their function's parameters, and the node in the tree declaring them.
 */
interface DeclaredParameters {
  readonly node: SyntaxNode;
  readonly parameters: readonly (Parameter | Invalid)[];
}

/**
 * Each parameter is defined after its default, which sees only the ones before it; past it, the
 * declaring node sees it too.
 */
function bindDefaults(
  binder: LocalBinder,
  { node, parameters }: DeclaredParameters,
  scope: Scope,
  define: (parameter: Parameter) => void,
): void {
  for (const parameter of parameters) {
    if (parameter.kind === 'Parameter') {
      if (parameter.defaultValue !== undefined) {
        binder.walk.expression(binder, parameter.defaultValue, scope);
      }
      define(parameter);
      binder.enter(node, scope, endOf(parameter.span));
    }
  }
}

function bindStruct(binder: LocalBinder, node: DeclaredStruct, scope: Scope): void {
  const inner = nominalScope(binder, node, scope);
  bindFields(binder, node.fields, inner);
  if (node.spread !== undefined) {
    binder.walk.type(binder, node.spread.type, inner);
  }
  bindFieldDefaults(binder, node, fieldsFunctionOf(node), inner);
}

/**
 * The scope of a struct's or an enum's type parameters, its `implements` clause bound there as their
 * own conditions are, before its associated types, which neither sees (§8.2).
 */
function nominalScope(binder: LocalBinder, node: NominalDeclaration, scope: Scope): Scope {
  const inner = typeParameterScope(binder, node, scope);
  bindCondition(binder, node.implements, inner);
  bindAssociatedTypes(binder, node, inner);
  return inner;
}

/**
 * Defines a struct's or an enum's associated types in the scope of its type parameters, where
 * its fields, variants and other associated types name them bare (§5.2), then binds what each
 * names. In an enum, each differs from every variant's name.
 */
function bindAssociatedTypes(binder: LocalBinder, node: NominalDeclaration, scope: Scope): void {
  const variants = new Set(
    node.kind === 'EnumDeclaration'
      ? node.variants.flatMap((variant) => (variant.kind === 'Variant' ? [variant.name.text] : []))
      : [],
  );
  for (const associated of node.associatedTypes) {
    const { name } = associated;
    if (variants.has(name.text)) {
      binder.checkConvention(name, 'type');
      binder.report(binderDiagnostics.duplicateDeclaration(name.span, name.text));
    } else {
      binder.declareType(scope, associated);
    }
  }
  for (const associated of node.associatedTypes) {
    binder.annotations(associated, scope);
    bindAliasBody(binder, associated.type, scope);
  }
}

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
const declarationHandlers: Handlers<LocalBinder, Declaration, [Scope], void> = {
  FunctionDeclaration: bindFunction,
  VariableDeclaration: (binder, node, scope) => {
    bindVariableValue(binder, node, scope);
    bindTargets(binder, node, scope, undefined);
  },
  ExternConstantDeclaration: (binder, node, scope) => binder.walk.type(binder, node.type, scope),
  ContextConstantDeclaration: bindVariableValue,
  StructDeclaration: bindStruct,
  SharedStructDeclaration: bindStruct,
  ExternStructDeclaration: (binder, node, scope) =>
    bindFields(binder, node.fields, nominalScope(binder, node, scope)),
  TypeAliasDeclaration: (binder, node, scope) =>
    bindAliasBody(binder, node.type, typeParameterScope(binder, node, scope)),
  ShapeDeclaration: (binder, node, scope) => {
    const inner = typeParameterScope(binder, node, scope);
    inner.define(selfType, selfEntity(binder.module, node));
    bindCondition(binder, node.extends, inner);
    binder.walk.type(binder, node.fields, inner);
  },
  EnumDeclaration: bindEnum,
  TraitDeclaration: bindTrait,
  ImportDeclaration: holdsNoNames,
  ExportDeclaration: holdsNoNames,
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/**
 * Binds what is inside a top-level declaration, whose name the module scope already defines; a
 * generic one's annotations too, in its type parameters' scope, which binding it makes.
 */
export function bindDeclaration(binder: LocalBinder, node: Declaration, scope: Scope): void {
  handlerOf(declarationHandlers, node)(binder, node, scope);
}

function bindEnum(binder: LocalBinder, node: EnumDeclaration, scope: Scope): void {
  const inner = nominalScope(binder, node, scope);
  binder.eachItem(node.variants, inner, (variant) => {
    bindFields(binder, variant.fields, inner);
    bindFieldDefaults(binder, variant, fieldsFunctionOf(node, variant), inner);
  });
}

function bindTrait(binder: LocalBinder, node: TraitDeclaration, scope: Scope): void {
  const inner = Scope.nested(scope);
  inner.define(selfType, selfEntity(binder.module, node));
  defineTypeParameters(binder, node.typeParameters, inner);
  binder.annotations(node, inner);
  binder.enter(node, inner);
  bindCondition(binder, node.extends, inner);
  checkRequiredFieldNames(binder, node.members);
  binder.checkMemberNames(
    node.members.flatMap((member) =>
      member.kind === 'RequiredAssociatedType' ? [nameDeclaredBy(member)] : [],
    ),
    'type',
  );
  binder.eachItem(node.members, inner, (member) => {
    switch (member.kind) {
      case 'FieldDeclaration':
        bindFieldType(binder, member, inner);
        return;
      case 'RequiredAssociatedType':
        // A requirement is reached through `Self` or a parameter, never by its bare name, so it is
        // recorded as its name's entity, the tree's own, without standing in a scope.
        binder.record(member.binder.name, typeEntity(binder.module, member));
        bindTypeBinder(binder, member.binder, inner);
        return;
      default:
        binder.checkConvention(member.name, 'function');
        bindFunction(binder, member, inner);
    }
  });
  const last = node.members.at(-1);
  binder.enter(node, inner, endOf(last === undefined ? node.span : spanThrough(binder, last)));
}

/**
 * The scope of a declaration's type parameters, which the whole declaration sees, its annotations
 * first.
 */
function typeParameterScope(
  binder: LocalBinder,
  node:
    | DeclaredStruct
    | ExternStructDeclaration
    | TypeAliasDeclaration
    | ShapeDeclaration
    | EnumDeclaration,
  scope: Scope,
): Scope {
  const inner = Scope.nested(scope);
  defineTypeParameters(binder, node.typeParameters, inner);
  binder.annotations(node, inner);
  binder.enter(node, inner);
  return inner;
}

/**
 * `node`'s mark: a written one names a mark where the head stands. An implicit one (§9.2) stands
 * in no scope, since nothing written names it: the head's mark denotes it, and its bound is named
 * from the universe, past every type parameter and the module's own declarations, so it is the
 * prelude's `Persistence` even where a module wrongly declares one (4008), and nothing cascades.
 */
function bindMark(binder: LocalBinder, node: FunctionDeclaration, scope: Scope): void {
  const { mark } = node;
  const implicit = implicitMarkOf(node);
  if (mark === undefined) {
    return;
  }
  if (implicit === undefined) {
    binder.walk.type(binder, mark, scope);
    return;
  }
  binder.record(mark.path[0], typeEntity(binder.module, implicit));
  bindBinderAhead(binder, implicit, scope.universe());
}

function defineTypeParameters(binder: LocalBinder, parameters: TypeParameters, scope: Scope): void {
  const declared = typeParametersOf(parameters);
  // A parameter's union and default name only the parameters before it (§8.1), as a statement
  // names only the variables before it; constraints name them all (`T: Into<T>`).
  for (const parameter of declared) {
    scope.expect(parameter.name.text);
  }
  for (const parameter of declared) {
    bindBinderAhead(binder, parameter, scope);
    binder.declareType(scope, parameter);
  }
  for (const parameter of declared) {
    bindBinderBehind(binder, parameter, scope);
  }
}
