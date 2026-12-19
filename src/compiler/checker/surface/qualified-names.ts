/**
 * The names a compiled program gives declarations: each qualified by its declaring module's
 * canonical name (its `ModuleId`), so they depend neither on where a module's file lives nor on
 * where the toolchain runs (docs/arch/definition.md, "Types and locations"). Lowering's names and
 * table keys spell declarations by them (lowering/tables/keys/names.ts), and so do callers' keys
 * (§6.1, ../rules/callers/caller-keys.ts), which the checker owns: one spelling of a declaration.
 */

import { qualifiedName } from '../../../foundation/language/well-known/index.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { NominalDeclaration } from '../../syntax/declarations/associated-types.ts';
import { declaredFunctionName } from '../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type {
  ContextConstantDeclaration,
  ExternConstantDeclaration,
} from '../../syntax/declarations/index.ts';
import type {
  TraitDeclaration,
  TypeAliasDeclaration,
} from '../../syntax/declarations/type-declarations.ts';
import { targetNames } from '../../syntax/patterns/readings.ts';
import type { VariableDeclaration } from '../../syntax/statements/index.ts';
import type { IdentitySpelling } from '../types/identity/type-keys/structure.ts';
import type { MappedType, MatchType } from '../types/type/computed/computed-types.ts';
import type { VariableType } from '../types/type/index.ts';
import { isTrait, type Trait, traitNameOf } from '../types/type/traits/trait.ts';

/**
 * A declaration a compiled program names: a function, a type, a top-level constant, an extern one
 * or a context one.
 */
type NamedDeclaration =
  | FunctionDeclaration
  | NominalDeclaration
  | TraitDeclaration
  | TypeAliasDeclaration
  | VariableDeclaration
  | ExternConstantDeclaration
  | ContextConstantDeclaration;

/** What spelling a declaration's name reads of a program: the module declaring it. */
interface DeclarationModules {
  readonly moduleOf: (declaration: NamedDeclaration) => ModuleId;
}

/**
 * A declaration's name, qualified by its module's canonical name: `/std/time.delay`,
 * `/std/prelude.Optional`;
 * a top-level constant's is its first name's.
 */
export function qualifiedNameOf(
  checker: DeclarationModules,
  declaration: NamedDeclaration,
): string {
  return qualifiedName(declaredNameOf(checker, declaration));
}

/**
 * Whether `name` names `declaration` as a person names one, on a command line (`ista build --start`,
 * `--const`): by its qualified name, or by its declared name alone.
 */
export function namesDeclaration(
  checker: DeclarationModules,
  name: string,
  declaration: NamedDeclaration,
): boolean {
  const declared = declaredNameOf(checker, declaration);
  return name === qualifiedName(declared) || name === declared.name;
}

/** A declaration's name and its module's canonical name, which `qualifiedNameOf` joins. */
export function declaredNameOf(
  checker: DeclarationModules,
  declaration: NamedDeclaration,
): { readonly module: string; readonly name: string } {
  return { module: checker.moduleOf(declaration), name: nameOf(declaration) };
}

function nameOf(declaration: NamedDeclaration): string {
  switch (declaration.kind) {
    case 'FunctionDeclaration':
      return declaredFunctionName(declaration);
    case 'VariableDeclaration':
      return declaration.targets.flatMap(targetNames)[0]?.text ?? '_';
    default:
      return declaration.name.text;
  }
}

/**
 * A trait as table keys and extern keys spell it, wherever it is named, its `Self` included: the
 * one seam a trait with no declaration to qualify (types/type/traits/trait.ts) spells itself
 * through.
 */
export function qualifiedTraitNameOf(checker: DeclarationModules, trait: Trait): string {
  // A converted trait is its fields, the same in every program: no module qualifies it.
  return trait.kind === 'ConvertedTrait' ? traitNameOf(trait) : qualifiedNameOf(checker, trait);
}

/**
 * Identities spelled by their declarations' qualified names, as table keys and callers' keys
 * (§6.1) spell them: a trait's `Self` by its trait, any other type parameter by its name, which a
 * generic body's every instance spells alike; a type still open (an inference variable, a type
 * not reduced yet) as `open` spells it, which no concrete type holds.
 */
export function qualifiedIdentities(
  checker: DeclarationModules,
  open: (type: VariableType | MappedType | MatchType) => string,
): IdentitySpelling {
  return {
    entity: (entity) => qualifiedNameOf(checker, entity.declaration),
    trait: (trait) => qualifiedTraitNameOf(checker, trait),
    parameter: ({ declaration }) => {
      if (isTrait(declaration)) {
        return `'${qualifiedTraitNameOf(checker, declaration)}`;
      }
      return `'${'name' in declaration ? declaration.name.text : declaration.kind}`;
    },
    variable: open,
    unreduced: open,
  };
}
