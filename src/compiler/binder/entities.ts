/**
 * What a name denotes, as the binder hands it to the checker: the binder's output vocabulary.
 *
 * - Entities point at the syntax that declares them and carry nothing derived. Their types and
 *   meaning are the checker's, keyed by entity identity. An entity is made once per node it stands
 *   for (a function set once per list of overloads), however often a module is bound, so a segment
 *   an edit left alike keeps its nodes (parser/incremental/reuse.ts) and with them its entities,
 *   and everything the checker took over about them.
 * - What depends on the whole program is a query on Bindings, memoized per Program: a function
 *   set's overloads with the prelude's joined, a bare variant's candidates.
 * - Values and types share one namespace per scope. Naming conventions keep them apart (types are
 *   PascalCase, values camelCase), and a type in value position is how `Duration.zero()`,
 *   `Float(3)` and `T.zero()` are written.
 * - A local function is a variable whose owner is its declaration: the spec defines it as a `const`
 *   bound to a lambda. Only top-level functions form overload sets.
 * - A bare name that names no declaration may still be an enum variant, which the expected type
 *   chooses (§5.3): it denotes the variants of that name in the program (`candidatesOf`), for the
 *   checker to pick from.
 */

import type { Convention } from '../../foundation/language/naming.ts';
import type { PrimitiveName } from '../../foundation/language/primitives.ts';
import { memo, SequenceMemo } from '../../foundation/structures/memo.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { ModuleId } from '../program/program.ts';
import type {
  AssociatedType,
  RequiredAssociatedType,
} from '../syntax/declarations/associated-types.ts';
import type { FunctionDeclaration } from '../syntax/declarations/functions.ts';
import type {
  ContextConstantDeclaration,
  ExternConstantDeclaration,
} from '../syntax/declarations/index.ts';
import type {
  ImportDeclaration,
  ImportedNamespace,
} from '../syntax/declarations/module-directives.ts';
import type {
  ExternStructDeclaration,
  SharedStructDeclaration,
  StructDeclaration,
} from '../syntax/declarations/structs.ts';
import type {
  EnumDeclaration,
  TraitDeclaration,
  TypeAliasDeclaration,
  Variant,
} from '../syntax/declarations/type-declarations.ts';
import type { TypeParameter } from '../syntax/declarations/type-parameters.ts';
import type { BlockLambda, Lambda } from '../syntax/expressions/closures/lambdas.ts';
import type { Parameter } from '../syntax/expressions/closures/parameters.ts';
import type { Comprehension, FieldHeader } from '../syntax/expressions/collections/index.ts';
import type { SelectCase } from '../syntax/expressions/control/select.ts';
import type { AsPattern, NamePattern, RestPattern } from '../syntax/patterns/index.ts';
import type { BindFieldPattern } from '../syntax/patterns/structs.ts';
import type { VariableDeclaration } from '../syntax/statements/index.ts';
import type { For } from '../syntax/statements/loops.ts';
import type { Identifier, NodeOf } from '../syntax/tree/node.ts';
import { startOf } from '../syntax/tree/span-order.ts';

/**
 * The call of an async function, which the function's name denotes before a `.` inside it (§16):
 * the owner of a hidden variable that the function's entry fills with its call's handle.
 */
interface OwnCall {
  readonly kind: 'OwnCall';
  readonly function: FunctionDeclaration | Lambda;
}

/**
 * A parameter a block lambda takes, which no text declares (§6.5): its `it` where the function type
 * it is expected as takes exactly one, named so, else one it ignores, named nothing. It stands
 * where a written parameter does, at the block's start, with nothing of one written.
 */
export interface BlockParameter extends NodeOf<'BlockParameter'> {
  readonly block: BlockLambda;
  readonly name: Identifier | undefined;
  readonly pattern: undefined;
  readonly type: undefined;
  readonly defaultValue: undefined;
  readonly isRest: false;
}

/** A parameter of `block` no text declares, named `name` where it is its `it`. */
export function blockParameter(block: BlockLambda, name: Identifier | undefined): BlockParameter {
  return {
    kind: 'BlockParameter',
    span: startOf(block.span),
    block,
    name,
    pattern: undefined,
    type: undefined,
    defaultValue: undefined,
    isRest: false,
  };
}

/**
 * What declares a variable's name, where the checker reads its type and mutability: a node, or an
 * async function's own call.
 */
export type VariableOwner =
  | OwnCall
  | BlockParameter
  | VariableDeclaration
  | ExternConstantDeclaration
  | ContextConstantDeclaration
  | Parameter
  | For
  | FieldHeader
  | Comprehension
  | SelectCase
  | NamePattern
  | BindFieldPattern
  | AsPattern
  | RestPattern
  | FunctionDeclaration
  | Lambda;

/** A named value: a variable, constant, parameter, binding, local function or named lambda. */
export interface VariableEntity {
  readonly kind: 'variable';
  /** The module whose bindings made it; none for a variable the checker synthesized. */
  readonly module: ModuleId | undefined;
  readonly name: Identifier;
  readonly owner: VariableOwner;
}

/**
 * The local `fn` or named lambda whose own name `variable` is; undefined for any other variable.
 */
export function localFunctionOf(
  variable: VariableEntity,
): FunctionDeclaration | Lambda | undefined {
  const { owner } = variable;
  return owner.kind === 'FunctionDeclaration' || owner.kind === 'Lambda' ? owner : undefined;
}

/**
 * A module’s published overloads (§6.3). Lexical lookup also joins visible prelude overloads. A called
 * name no scope defines denotes a set with no overloads, which argument-dependent lookup may fill.
 */
export interface FunctionsEntity {
  readonly kind: 'functions';
  /** A locally bound name (or one left for ADL). A join has no single owning binding. */
  readonly origin?: { readonly module: ModuleId; readonly name: string };
  readonly overloads: readonly FunctionDeclaration[];
}

type TypeDeclaration =
  | AssociatedType
  | RequiredAssociatedType
  | StructDeclaration
  | SharedStructDeclaration
  | ExternStructDeclaration
  | EnumDeclaration
  | TraitDeclaration
  | TypeAliasDeclaration
  | TypeParameter;

export interface TypeEntity {
  readonly kind: 'type';
  /** The module whose bindings made it (module/bind-module.ts). */
  readonly module: ModuleId;
  readonly declaration: TypeDeclaration;
}

/** A language built-in type (§4.1). */
export interface PrimitiveEntity {
  readonly kind: 'primitive';
  readonly name: PrimitiveName;
}

/** `Self` inside a trait: the type that satisfies it (§8.2). */
interface SelfEntity {
  readonly kind: 'self';
  /** The module whose bindings made it (module/bind-module.ts). */
  readonly module: ModuleId;
  readonly trait: TraitDeclaration;
}

export interface VariantEntity {
  readonly kind: 'variant';
  /** The module whose bindings made it (module/bind-module.ts). */
  readonly module: ModuleId;
  readonly enum: EnumDeclaration;
  readonly variant: Variant;
}

/** A bare name that may be any variant so named (`candidatesOf`); the expected type decides. */
export interface VariantsEntity {
  readonly kind: 'variants';
  readonly name: string;
}

/** What a name denotes when it names variants: one, qualified, or the candidates of a bare name. */
export type VariantNaming = VariantEntity | VariantsEntity;

/** `m` after `import * as m from 'path'`; the module is the one its import loaded. */
export interface NamespaceEntity {
  readonly kind: 'namespace';
  /** The module whose bindings made it (module/bind-module.ts). */
  readonly module: ModuleId;
  readonly imported: ImportedNamespace;
  readonly declaration: ImportDeclaration;
}

export type Entity =
  | VariableEntity
  | FunctionsEntity
  | TypeEntity
  | PrimitiveEntity
  | SelfEntity
  | VariantEntity
  | VariantsEntity
  | NamespaceEntity;

const entityConventions = {
  functions: 'function',
  namespace: 'value',
  primitive: 'type',
  self: 'type',
  type: 'type',
  variant: 'type',
  variants: 'type',
} as const satisfies Record<Exclude<Entity['kind'], 'variable'>, Convention>;

/** The naming convention of a declaration, including a function bound as a local variable. */
export function conventionOf(entity: Entity): Convention {
  if (entity.kind === 'variable') {
    return localFunctionOf(entity) === undefined ? 'value' : 'function';
  }
  return entityConventions[entity.kind];
}

/** What names may follow and a dot: a module's namespace, or an enum's variants. */
export type Qualifier = NamespaceEntity | (TypeEntity & { readonly declaration: EnumDeclaration });

/**
 * Whether `entity` is a qualifier itself; an alias may stand for one (binder/link/qualifiers.ts).
 */
export function qualifies(entity: Entity): entity is Qualifier {
  return (
    entity.kind === 'namespace' ||
    (entity.kind === 'type' && entity.declaration.kind === 'EnumDeclaration')
  );
}

/** Whether `entity` is an alias, which may stand for a qualifier once linked (§4.6). */
export function isAlias(entity: Entity): boolean {
  return entity.kind === 'type' && entity.declaration.kind === 'TypeAliasDeclaration';
}

/** Whether `entity` is a type, as a name written in a type must be. */
export function namesType(entity: Entity): entity is TypeEntity | PrimitiveEntity | SelfEntity {
  return entity.kind === 'type' || entity.kind === 'primitive' || entity.kind === 'self';
}

/** Whether `entity` is a trait, as a name after `is` or `any` must be (§8.1, §8.3). */
export function namesTrait(
  entity: Entity | undefined,
): entity is TypeEntity & { readonly declaration: TraitDeclaration } {
  return entity?.kind === 'type' && entity.declaration.kind === 'TraitDeclaration';
}

/** One name in a module that denotes an entity. */
const variables = new WeakMap<Identifier, VariableEntity>();
const synthesizedVariables = new WeakMap<Identifier, VariableEntity>();
const ownCalls = new WeakMap<FunctionDeclaration | Lambda, VariableEntity>();
const types = new WeakMap<TypeDeclaration, TypeEntity>();
const selves = new WeakMap<TraitDeclaration, SelfEntity>();
const variants = new WeakMap<Variant, VariantEntity>();
const namespaces = new WeakMap<ImportedNamespace, NamespaceEntity>();
const functionSets = new SequenceMemo<FunctionDeclaration, FunctionsEntity>();

/** The variable `name` declares in `module`, `owner` declaring it. */
export function variableEntity(
  module: ModuleId,
  name: Identifier,
  owner: VariableOwner,
): VariableEntity {
  return memo(variables, name, () => ({ kind: 'variable', module, name, owner }));
}

/** The variable a sugar's core declares, which no module's bindings make (checker/desugaring). */
export function synthesizedVariable(name: Identifier, owner: VariableOwner): VariableEntity {
  return memo(synthesizedVariables, name, () => ({
    kind: 'variable',
    module: undefined,
    name,
    owner,
  }));
}

/**
 * The module stamped on `entity` when binding made it; none for what no module's bindings make:
 * a primitive, a bare variant's candidates, a variable a sugar's core declares.
 */
export function moduleStampOf(entity: Entity): ModuleId | undefined {
  switch (entity.kind) {
    case 'primitive':
    case 'variants':
      return undefined;
    case 'functions':
      return entity.origin?.module;
    default:
      return entity.module;
  }
}

/**
 * The variable a block lambda's `it` declares (§6.5), where the function type it is expected as
 * takes exactly one parameter, which the checker decides. Nothing binds a use of `it` to it by
 * scope; the checker does.
 */
export function implicitParameterEntity(module: ModuleId, block: BlockLambda): VariableEntity {
  return memo(implicitParameters, block, () => {
    const name: Identifier = {
      kind: 'Identifier',
      span: startOf(block.span),
      text: implicitParameterName,
    };
    return { kind: 'variable', module, name, owner: blockParameter(block, name) };
  });
}

const implicitParameterName = 'it';

/** Whether `name` is `it`, which may name a block's parameter (§6.5). */
export function namesImplicitParameter(name: Identifier): boolean {
  return name.text === implicitParameterName;
}

const implicitParameters = new WeakMap<BlockLambda, VariableEntity>();

/** Whether `entity` is a block's `it`, which no text declares, so no tool goes to or renames it. */
export function isImplicitParameter(entity: Entity): boolean {
  return entity.kind === 'variable' && entity.owner.kind === 'BlockParameter';
}

/**
 * The variable an async function holds its own call in, named like the function where it declares
 * its name, so a name before a `.` in its body reads it (§16).
 */
export function ownCallEntity(
  module: ModuleId,
  node: FunctionDeclaration | Lambda,
  declared: Identifier,
): VariableEntity {
  return memo(ownCalls, node, () => {
    const name: Identifier = { kind: 'Identifier', span: declared.span, text: declared.text };
    return { kind: 'variable', module, name, owner: { kind: 'OwnCall', function: node } };
  });
}

export function typeEntity(module: ModuleId, declaration: TypeDeclaration): TypeEntity {
  return memo(types, declaration, () => ({ kind: 'type', module, declaration }));
}

/** The entity binding made for `declaration`, which a program's bindings declared. */
export function boundTypeEntity(declaration: TypeDeclaration): TypeEntity {
  return types.get(declaration) ?? unreachable(`No bindings declared ${declaration.name.text}.`);
}

/** `Self` in `trait`. */
export function selfEntity(module: ModuleId, trait: TraitDeclaration): SelfEntity {
  return memo(selves, trait, () => ({ kind: 'self', module, trait }));
}

export function variantEntity(
  module: ModuleId,
  declaration: EnumDeclaration,
  variant: Variant,
): VariantEntity {
  return memo(variants, variant, () => ({ kind: 'variant', module, enum: declaration, variant }));
}

/** The entity binding made for `variant`, which a program's bindings declared. */
export function boundVariantEntity(variant: Variant): VariantEntity {
  return variants.get(variant) ?? unreachable(`No bindings declared ${variant.name.text}.`);
}

/** The namespace `imported`, an item of `declaration`, binds in `module`. */
export function namespaceEntity(
  module: ModuleId,
  imported: ImportedNamespace,
  declaration: ImportDeclaration,
): NamespaceEntity {
  return memo(namespaces, imported, () => ({ kind: 'namespace', module, imported, declaration }));
}

/** Intern a set by original declaration identity. Only an original binding has one home and spelling. */
export function functionsEntity(
  origin: FunctionsEntity['origin'],
  overloads: readonly FunctionDeclaration[],
): FunctionsEntity {
  return functionSets.get(overloads, () => ({
    kind: 'functions',
    overloads,
    ...(origin ? { origin } : {}),
  }));
}
