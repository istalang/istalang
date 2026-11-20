/**
 * Lowering's one reader of declared types and its one substitution (§8.1): every type lowering lays
 * out from a declaration, or makes from a call's or an instance's substitution, is made concrete
 * here (`concreteIn`), so what a checked type becomes for lowering is decided in one place.
 *
 * The rule is held by types, not by convention: lowering's checker is a `LoweringChecker`, which
 * has none of the checker's raw readers of declared types, and only this module, given the whole
 * checker where lowering is composed (`declaredTypesOf`), reads them.
 *
 * - A read of a concrete type's members (its fields, its variants, a handle's value), which the
 *   checker gives substituted already, passes them through `concreteIn` with no substitution.
 * - A read of a possibly generic declaration (a function's parameters, its result) takes the
 *   substitution its instance or call makes; a declaration with no type parameters takes the empty
 *   one, which is all an instance of it makes.
 * - What is never laid out, an extern's key, a host extern's persisted declared type, the future a
 *   dispatch asks of before its instance makes it concrete, a call's parameter nodes, reads the
 *   signature as written (`writtenSignatureOf`), a reader of its own, so no concrete reader stands
 *   in for it.
 *
 * The checker's own readers keep the types as written, which hovers and messages show.
 */

import { sameItems } from '../../foundation/structures/equality.ts';
import type {
  CheckedConstant,
  Checker,
  SignatureParameter,
  VariantMember,
} from '../checker/check.ts';
import {
  noSubstitution,
  type Substitution,
  substitute,
} from '../checker/types/parts/substitution.ts';
import type {
  AnonymousStructType,
  FieldMember,
  NominalType,
  Type,
} from '../checker/types/type/index.ts';
import type { ModuleId } from '../program/program.ts';
import type { FunctionDeclaration } from '../syntax/declarations/index.ts';
import type { VariableDeclaration } from '../syntax/statements/index.ts';
import type { Identifier } from '../syntax/tree/node.ts';

/** The checker's raw readers of declared types, which only this module calls. */
type RawReader =
  | 'fieldsOf'
  | 'variantsOf'
  | 'sharedValueOf'
  | 'parametersOf'
  | 'resultOf'
  | 'constantOf'
  | 'constantNamed';

/** The checker as lowering holds it: every reader but those of declared types (the banner). */
export type LoweringChecker = Omit<Checker, RawReader>;

/** A function's signature as written, for identity and shape questions only, never laid out. */
interface WrittenSignature {
  readonly parameters: readonly SignatureParameter[];
  readonly result: Type;
}

/** Lowering's readers of declared types (the banner), every type they give concrete. */
export interface DeclaredTypes {
  /** `type` made concrete for lowering by `substitution`, a call's or an instance's. */
  readonly concreteIn: (substitution: Substitution, type: Type) => Type;
  /** The fields of the struct type `type`; undefined for a type with none declared. */
  readonly fieldsOf: (type: Type) => readonly FieldMember[] | undefined;
  /** The variants of the enum type `type`, with their fields; undefined for no enum. */
  readonly variantsOf: (type: NominalType) => readonly VariantMember[] | undefined;
  /** The shape the handle type `type` holds; undefined for no handle. */
  readonly sharedValueOf: (type: Type) => AnonymousStructType | undefined;
  /** The parameters of `declaration` in the instance or call `substitution` makes. */
  readonly parametersOf: (
    declaration: FunctionDeclaration,
    substitution: Substitution,
  ) => readonly SignatureParameter[];
  /** The result of `declaration` in the instance or call `substitution` makes. */
  readonly resultOf: (declaration: FunctionDeclaration, substitution: Substitution) => Type;
  /** What the top-level constant `declaration` was checked to, its type concrete. */
  readonly constantOf: (declaration: VariableDeclaration) => CheckedConstant | undefined;
  /** The top-level constant `name` of `module`, its type concrete. */
  readonly constantNamed: (module: ModuleId, name: Identifier) => CheckedConstant | undefined;
  /** What a start's `declaration`, which takes no type parameters, gives; undefined for no body. */
  readonly outcomeOf: (declaration: FunctionDeclaration) => Type | undefined;
  /** `declaration`'s signature as written (the banner): identity and shape only, never laid out. */
  readonly writtenSignatureOf: (declaration: FunctionDeclaration) => WrittenSignature;
}

/** Lowering's readers of declared types, over the whole of `checker`. */
export function declaredTypesOf(checker: Checker): DeclaredTypes {
  const concreteIn = (substitution: Substitution, type: Type): Type =>
    substitute(type, substitution, checker.typeRules);
  const concreteFields = (fields: readonly FieldMember[]): readonly FieldMember[] =>
    kept(fields, (field) => {
      const type = concreteIn(noSubstitution, field.type);
      return type === field.type ? field : { ...field, type };
    });
  const concreteConstant = (constant: CheckedConstant | undefined) => {
    if (constant?.type === undefined) {
      return constant;
    }
    const type = concreteIn(noSubstitution, constant.type);
    return type === constant.type ? constant : { ...constant, type };
  };
  return {
    concreteIn,
    fieldsOf: (type) => {
      const fields = checker.fieldsOf(type);
      return fields === undefined ? undefined : concreteFields(fields);
    },
    variantsOf: (type) => {
      const variants = checker.variantsOf(type);
      return variants === undefined
        ? undefined
        : kept(variants, (variant) => {
            const fields = concreteFields(variant.fields);
            return fields === variant.fields ? variant : { ...variant, fields };
          });
    },
    sharedValueOf: (type) => {
      const value = checker.sharedValueOf(type);
      if (value === undefined) {
        return;
      }
      const fields = concreteFields(value.fields);
      return fields === value.fields ? value : { ...value, fields };
    },
    parametersOf: (declaration, substitution) =>
      kept(checker.parametersOf(declaration), (parameter) => {
        const type = concreteIn(substitution, parameter.type);
        return type === parameter.type ? parameter : { ...parameter, type };
      }),
    resultOf: (declaration, substitution) =>
      concreteIn(substitution, checker.resultOf(declaration)),
    constantOf: (declaration) => concreteConstant(checker.constantOf(declaration)),
    constantNamed: (module, name) => concreteConstant(checker.constantNamed(module, name)),
    outcomeOf: (declaration) => {
      const outcome = checker.bodyOf(declaration)?.result;
      return outcome === undefined ? undefined : concreteIn(noSubstitution, outcome);
    },
    writtenSignatureOf: (declaration) => ({
      parameters: checker.parametersOf(declaration),
      result: checker.resultOf(declaration),
    }),
  };
}

/** `items` mapped by `map`, the very array where `map` changed none of them. */
function kept<Item>(items: readonly Item[], map: (item: Item) => Item): readonly Item[] {
  const mapped = items.map(map);
  return sameItems<Item>()(mapped, items) ? items : mapped;
}
