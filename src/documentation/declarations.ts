/**
 * What a module offers its users: each name it exports, as documentation shows it.
 *
 * - The names are the module's exports as the binder reads them (§13.1), so a name it re-exports
 *   from an internal module is its own, and a private one never shows. Each overload is a
 *   declaration of its own, with its own documentation. A function of a private type isn't listed:
 *   nobody outside holds a value to call it with.
 * - A declaration reads as in a hover, by the same units (signatures/declaration-code.ts,
 *   reading/documentation.ts), so a page and the editor never disagree on one.
 * - A function belongs to a type as a reader looks it up: the one it is declared on (`Duration.parse`),
 *   its receiver's, or, for an operator, its first operand's that the module declares, so
 *   `2 * 1.hour` is found under `Duration`, else its first operand's.
 */

import type { Entity } from '../compiler/binder/entities/index.ts';
import type { VariableEntity } from '../compiler/binder/entities/variables.ts';
import type { Checker, SignatureParameter } from '../compiler/checker/check.ts';
import type { Type } from '../compiler/checker/types/type/index.ts';
import type { ModuleId } from '../compiler/program/module-ids.ts';
import { programModule } from '../compiler/program/modules.ts';
import { declaredFunctionName } from '../compiler/syntax/declarations/field-defaults.ts';
import { isMethod } from '../compiler/syntax/declarations/function-roles.ts';
import {
  declaredFunctions,
  type FunctionDeclaration,
} from '../compiler/syntax/declarations/functions.ts';
import { writtenAndNamedText } from '../editor/language-service/hover/written-and-named.ts';
import { documentationOf } from '../editor/language-service/reading/documentation.ts';
import { variableType } from '../editor/language-service/reading/variable-type.ts';
import {
  signatureCode,
  typeDeclarationCode,
} from '../editor/language-service/signatures/declaration-code.ts';
import { isPrivate } from '../foundation/language/names/naming.ts';
import { operatorFunctions } from '../foundation/language/well-known/implicit-calls.ts';
import { unreachable } from '../foundation/structures/unreachable.ts';

/** A module as its users read it. */
export interface DescribedModule {
  /** The module's own docstring (§2.3), as Markdown; its banner comment is its maintainers'. */
  readonly doc: string | undefined;
  /** Its public declarations, in the order it exports them. */
  readonly declarations: readonly DescribedDeclaration[];
}

interface DescribedDeclaration {
  readonly kind: 'function' | 'type' | 'constant';
  /** The name its users write: a static function's is `Duration.parse`. */
  readonly name: string;
  /** Its head as code: a function's signature, a type with its public members, a constant's type. */
  readonly head: string;
  /** Its documentation, as Markdown. */
  readonly doc: string | undefined;
  /** The type a function belongs to (banner); undefined for one of no type, and for the others. */
  readonly belongsTo: string | undefined;
  /** The name of the function this one is another name of (`@AliasFor`, §5.5). */
  readonly aliasFor: string | undefined;
}

/** What `module` of the checker's program offers its users. */
export function describedModule(checker: Checker, module: ModuleId): DescribedModule {
  const { root } = programModule(checker.program, module).tree;
  const exported = [...checker.bindings.exportsOf(module)].flatMap(([name, entity]) =>
    describedEntity(checker, module, name, entity),
  );
  const statics = declaredFunctions(root)
    .filter(({ owner, name }) => owner !== undefined && !isPrivate(name.text))
    .map((declaration) =>
      describedFunction(checker, module, declaredFunctionName(declaration), declaration),
    );
  const offered = [...exported, ...statics].filter(
    ({ belongsTo }) => belongsTo === undefined || !isPrivate(belongsTo),
  );
  return { doc: root.doc?.value, declarations: offered };
}

const plain = { belongsTo: undefined, aliasFor: undefined } as const;

/** What `entity`, exported by `module` as `name`, declares: a function set each of its overloads. */
function describedEntity(
  checker: Checker,
  module: ModuleId,
  name: string,
  entity: Entity,
): readonly DescribedDeclaration[] {
  switch (entity.kind) {
    case 'functions':
      return entity.overloads.map((overload) => describedFunction(checker, module, name, overload));
    case 'type':
      return [
        {
          ...plain,
          kind: 'type',
          name,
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
          head: constantHead(checker, name, entity),
          doc: documentationOf(checker, { kind: 'variable', entity }),
        },
      ];
    default:
      return unreachable(`A module exports no ${entity.kind}, such as ${name}.`);
  }
}

function describedFunction(
  checker: Checker,
  module: ModuleId,
  name: string,
  declaration: FunctionDeclaration,
): DescribedDeclaration {
  const original = checker.functionAliasOf(declaration);
  return {
    kind: 'function',
    name,
    head: signatureCode(checker, declaration),
    doc: documentationOf(checker, { kind: 'function', declaration }),
    belongsTo: typeOfFunction(checker, module, declaration),
    aliasFor: original && declaredFunctionName(original),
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

const operators: ReadonlySet<string> = new Set(Object.values(operatorFunctions));

/** The type `declaration` belongs to (banner). */
function typeOfFunction(
  checker: Checker,
  module: ModuleId,
  declaration: FunctionDeclaration,
): string | undefined {
  if (declaration.owner !== undefined) {
    return declaration.owner.text;
  }
  const parameters = checker.parametersOf(declaration);
  if (isMethod(declaration)) {
    return namedTypeOf(parameters[0]);
  }
  if (!operators.has(declaration.name.text)) {
    return undefined;
  }
  const own = parameters.find(
    ({ type }) => type.kind === 'nominal' && checker.bindings.moduleOf(type.entity) === module,
  );
  return namedTypeOf(own ?? parameters[0]);
}

/** The name of a parameter's type; undefined for one no name stands for, as a type parameter's. */
function namedTypeOf(parameter: SignatureParameter | undefined): string | undefined {
  const type: Type | undefined = parameter?.type;
  switch (type?.kind) {
    case 'nominal':
      return type.entity.declaration.name.text;
    case 'primitive':
      return type.name;
    default:
      return undefined;
  }
}
