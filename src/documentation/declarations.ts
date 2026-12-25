/**
 * What a module offers its users: each name it exports, as documentation shows it.
 *
 * - The names are the module's exports as the binder reads them (§13.1), so a name it re-exports
 *   is its own, and a private one never shows; `declaredIn` says which module it is from, and
 *   `owner` which one shows it, so every page and reference agrees on where a declaration is shown
 *   once. Each overload is a declaration of its own, with its own documentation. A function of a
 *   private type isn't listed: nobody outside holds a value to call it with.
 * - A static function is no export: whoever has the type calls it. So a module offers those it
 *   declares, on whichever type, and those a type it re-exports was declared with.
 * - A declaration reads as in a hover, by the same units (signatures/declaration-code.ts,
 *   reading/documentation.ts), so a page and the editor never disagree on one.
 * - A function belongs to a type as a reader looks it up: the one it is declared on (`Duration.parse`),
 *   its receiver's, or, for an operator, its first operand's that its own module declares, so
 *   `2 * 1.hour` is found under `Duration`, else its first operand's. A type goes by the alias it was
 *   written through, as `Json` does, and `T?` by the one its static functions are declared on,
 *   `Optional`.
 */

import type { Entity } from '../compiler/binder/entities/index.ts';
import type { VariableEntity } from '../compiler/binder/entities/variables.ts';
import type { Checker, SignatureParameter } from '../compiler/checker/check.ts';
import { optionalInner } from '../compiler/checker/types/identity/identity.ts';
import type { Type } from '../compiler/checker/types/type/index.ts';
import type { ModuleId } from '../compiler/program/module-ids.ts';
import { isInternalModule, programModule } from '../compiler/program/modules.ts';
import { declaredFunctionName } from '../compiler/syntax/declarations/field-defaults.ts';
import { isMethod } from '../compiler/syntax/declarations/function-roles.ts';
import {
  declaredFunctions,
  type FunctionDeclaration,
} from '../compiler/syntax/declarations/functions.ts';
import type { Identifier } from '../compiler/syntax/tree/node.ts';
import { writtenAndNamedText } from '../editor/language-service/hover/written-and-named.ts';
import { documentationOf } from '../editor/language-service/reading/documentation.ts';
import { variableType } from '../editor/language-service/reading/variable-type.ts';
import {
  signatureCode,
  typeDeclarationCode,
} from '../editor/language-service/signatures/declaration-code.ts';
import { isPrivate, operatorNames } from '../foundation/language/names/naming.ts';
import { staticName } from '../foundation/language/names/static-names.ts';
import { wellKnown } from '../foundation/language/well-known/index.ts';
import { unreachable } from '../foundation/structures/unreachable.ts';
import { type Summarized, summarized } from './summaries.ts';

/** A module as its users read it. */
export interface DescribedModule extends Summarized {
  /** Its path, as an import writes it. */
  readonly path: string;
  /** The module's own docstring (§2.3), as Markdown; its banner comment is its maintainers'. */
  readonly doc: string | undefined;
  /** Its public declarations, in the order it exports them. */
  readonly declarations: readonly DescribedDeclaration[];
}

interface DescribedDeclaration extends OfferedDeclaration, Summarized {
  /**
   * The path of the module that shows it to readers: the one declaring it, or, where that one is
   * internal (`isInternalModule`), which nobody imports or reads about, the module described.
   */
  readonly owner: ModuleId;
}

/** A declaration as the checker's program gives it. */
interface OfferedDeclaration {
  readonly kind: 'function' | 'type' | 'constant';
  /** The name its users write: a static function's is `Duration.parse`. */
  readonly name: string;
  /** The path of the module declaring it, another than the one described for a re-export. */
  readonly declaredIn: ModuleId;
  /** Its head as code: a function's signature, a type with its public members, a constant's type. */
  readonly head: string;
  /** Its documentation, as Markdown. */
  readonly doc: string | undefined;
  /** The type a function belongs to (banner); undefined for one of no type, and for the others. */
  readonly belongsTo: string | undefined;
  /** The name of the function this one is another name of (`@AliasFor`, §5.5). */
  readonly aliasFor: string | undefined;
  /** Whether it is a function an operator calls (§10.2), which a reader looks up by its symbol. */
  readonly isOperator: boolean;
}

/** What `module` of the checker's program offers its users. */
export function describedModule(checker: Checker, module: ModuleId): DescribedModule {
  const exported = checker.bindings.exportsOf(module);
  const offered = [
    ...[...exported].flatMap(([name, entity]) => describedEntity(checker, name, entity)),
    ...staticsOf(checker, module, exported),
  ];
  const doc = programModule(checker.program, module).tree.root.doc?.value;
  return {
    path: module,
    doc,
    ...summarized(doc),
    declarations: offered
      .filter(({ belongsTo }) => belongsTo === undefined || !isPrivate(belongsTo))
      .map((each) => ({
        ...each,
        owner: isInternalModule(each.declaredIn) ? module : each.declaredIn,
        ...summarized(each.doc),
      })),
  };
}

/** The static functions `module` offers, exporting `exported` (banner). */
function staticsOf(
  checker: Checker,
  module: ModuleId,
  exported: ReadonlyMap<string, Entity>,
): readonly OfferedDeclaration[] {
  const { bindings, program } = checker;
  const types = new Map(
    [...exported].flatMap(([name, entity]) =>
      entity.kind === 'type' ? [[entity, name] as const] : [],
    ),
  );
  const homes = new Set([
    module,
    ...[...types.keys()].map((type) => moduleDeclaring(checker, type)),
  ]);
  // A type re-exported under another name has its static functions there under that name.
  const nameOf = (home: ModuleId, owner: Identifier): string | undefined => {
    const named = bindings.entityOf(home, owner);
    const type = named?.kind === 'primitive' ? bindings.primitiveNamed(named.name) : named;
    const given = type?.kind === 'type' ? types.get(type) : undefined;
    return given ?? (home === module ? owner.text : undefined);
  };
  return [...homes].flatMap((home) =>
    declaredFunctions(programModule(program, home).tree.root).flatMap((declaration) => {
      const { owner, name } = declaration;
      const type = owner === undefined || isPrivate(name.text) ? undefined : nameOf(home, owner);
      return type === undefined
        ? []
        : [
            {
              ...describedFunction(checker, staticName(type, name.text), declaration),
              belongsTo: type,
            },
          ];
    }),
  );
}

const plain = { belongsTo: undefined, aliasFor: undefined, isOperator: false } as const;

/** What `entity`, exported as `name`, declares: a function set each of its overloads. */
function describedEntity(
  checker: Checker,
  name: string,
  entity: Entity,
): readonly OfferedDeclaration[] {
  switch (entity.kind) {
    case 'functions':
      return entity.overloads.map((overload) => describedFunction(checker, name, overload));
    case 'type':
      return [
        {
          ...plain,
          kind: 'type',
          name,
          declaredIn: moduleDeclaring(checker, entity),
          head: typeDeclarationCode(checker, entity, 'documentation') ?? name,
          doc: documentationOf(checker, { kind: 'type', entity }),
        },
      ];
    case 'variable':
      return [
        {
          ...plain,
          kind: 'constant',
          name,
          declaredIn: moduleDeclaring(checker, entity),
          head: constantHead(checker, name, entity),
          doc: documentationOf(checker, { kind: 'variable', entity }),
        },
      ];
    default:
      return unreachable(`A module exports no ${entity.kind}, such as ${name}.`);
  }
}

function moduleDeclaring(checker: Checker, entity: Entity): ModuleId {
  return checker.bindings.moduleOf(entity) ?? unreachable('A module declares every name exported.');
}

function describedFunction(
  checker: Checker,
  name: string,
  declaration: FunctionDeclaration,
): OfferedDeclaration {
  const original = checker.functionAliasOf(declaration);
  return {
    kind: 'function',
    name,
    declaredIn: checker.moduleOf(declaration),
    head: signatureCode(checker, declaration),
    doc: documentationOf(checker, { kind: 'function', declaration }),
    belongsTo: typeOfFunction(checker, declaration),
    aliasFor: original && declaredFunctionName(original),
    isOperator: operatorNames.has(declaration.name.text),
  };
}

/** A constant's head: the words declaring it, and its type; its value is its module's business. */
function constantHead(checker: Checker, name: string, entity: VariableEntity): string {
  const words = constantWords[entity.owner.kind] ?? 'const';
  const type = variableType(checker, entity);
  return `${words} ${name}${type === undefined ? '' : `: ${writtenAndNamedText(type)}`}`;
}

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
/** The words a constant's declaration starts with, where it is no plain `const`. */
const constantWords: { readonly [Kind in VariableEntity['owner']['kind']]?: string } = {
  ExternConstantDeclaration: 'extern',
  ContextConstantDeclaration: 'ista const',
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/** The type `declaration` belongs to (banner). */
function typeOfFunction(checker: Checker, declaration: FunctionDeclaration): string | undefined {
  if (declaration.owner !== undefined) {
    return declaration.owner.text;
  }
  const parameters = checker.parametersOf(declaration);
  if (isMethod(declaration)) {
    return namedTypeOf(parameters[0]);
  }
  if (!operatorNames.has(declaration.name.text)) {
    return undefined;
  }
  const home = checker.moduleOf(declaration);
  return namedTypeOf(
    parameters.find(({ type }) => homeOf(checker, type) === home) ?? parameters[0],
  );
}

/** The module declaring a nominal or built-in type; undefined for any other. */
function homeOf({ bindings }: Checker, type: Type): ModuleId | undefined {
  const entity =
    type.kind === 'primitive'
      ? bindings.primitiveNamed(type.name)
      : 'entity' in type && type.entity;
  return entity ? bindings.moduleOf(entity) : undefined;
}

/** The name a parameter's type goes by (banner); undefined for one no name stands for. */
function namedTypeOf(parameter: SignatureParameter | undefined): string | undefined {
  const type: Type | undefined = parameter?.type;
  if (type?.alias?.kind === 'alias') {
    return type.alias.declaration.name.text;
  }
  switch (type?.kind) {
    case 'nominal':
      return type.entity.declaration.name.text;
    case 'primitive':
      return type.name;
    case 'union':
      return optionalInner(type) === undefined ? undefined : wellKnown.optional.name;
    default:
      return undefined;
  }
}
