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
 *   checker gives substituted already, passes them through `concrete`, `concreteIn` with no substitution.
 * - A read of a possibly generic declaration (a function's parameters, its result) takes the
 *   substitution its instance or call makes; a declaration with no type parameters takes the empty
 *   one, which is all an instance of it makes.
 * - Every body lowering reads is one of its instances (`bodyOf`), a constant's its only one, so a
 *   body's facts are concrete as its instantiation makes them; its flows are built here too
 *   (`flowOf`), over the whole checker, which the flow builder reads, and made concrete alike.
 * - What is identity, never laid out, reads the types as written: an extern's key, a declared type
 *   persisted for the host, the type a codec is chosen by (so a difference's decoder checks
 *   membership), the future a dispatch asks of before its instance makes it concrete, a call's
 *   parameter nodes (`writtenSignatureOf`, `writtenConstantOf`, `writtenTypeOf`). A written type
 *   is laid out only through `concreteIn`.
 *
 * The checker's own readers keep the types as written, which hovers and messages show.
 */

import { mappedItems } from '../../foundation/structures/equality.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type {
  CheckedConstant,
  Checker,
  NestedParameter,
  SignatureParameter,
} from '../checker/check.ts';
import type { CheckedBody } from '../checker/surface/body/checked-body.ts';
import type { NestedFunction } from '../checker/surface/body/checked-function.ts';
import { substitutionOf } from '../checker/surface/calls/witness-closing/index.ts';
import {
  mapVariantFields,
  type VariantMember,
} from '../checker/surface/declared/checked-layout.ts';
import type { ContextParameter } from '../checker/surface/declared/parameters.ts';
import type { FlowFunction } from '../checker/surface/flow/flow-ir.ts';
import { withoutDifferences } from '../checker/types/algebra/layout.ts';
import {
  noSubstitution,
  type Substitution,
  substitute,
} from '../checker/types/parts/substitution.ts';
import { withFieldType } from '../checker/types/type/fields/field-projections.ts';
import type {
  AnonymousStructType,
  FieldMember,
  NominalType,
  Type,
} from '../checker/types/type/index.ts';
import type { ModuleId } from '../program/module-ids.ts';
import type { FunctionDeclaration } from '../syntax/declarations/functions.ts';
import type { ExternConstantDeclaration } from '../syntax/declarations/index.ts';
import type { Expression } from '../syntax/expressions/index.ts';
import type { Block, VariableDeclaration } from '../syntax/statements/index.ts';
import type { Identifier } from '../syntax/tree/node.ts';
import type { BodyOwner } from './tables/instances/index.ts';

/** The checker's raw readers of declared types and bodies, which only this module calls. */
type RawReader =
  | 'fieldsOf'
  | 'variantsOf'
  | 'sharedValueOf'
  | 'parametersOf'
  | 'contextParameterOf'
  | 'resultOf'
  | 'constantOf'
  | 'constantNamed'
  | 'bodyOf'
  | 'defaultsOf'
  | 'constantBodyOf'
  | 'contextConstants';

/** The checker as lowering holds it: every reader but those of declared types (the banner). */
export type LoweringChecker = Omit<Checker, RawReader>;

/**
 * A function's signature as written, for identity questions only, never laid out (the banner): its
 * written parameters, never the `__context` the parser adds.
 */
interface WrittenSignature {
  readonly parameters: readonly SignatureParameter[];
  readonly result: Type;
}

/** Lowering's readers of declared types (the banner), every type they give concrete. */
export interface DeclaredTypes {
  /** `type` made concrete for lowering by `substitution`, a call's or an instance's. */
  readonly concreteIn: (substitution: Substitution, type: Type) => Type;
  /** `type`, substituted already or naming no type parameter, made concrete for lowering. */
  readonly concrete: (type: Type) => Type;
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
  /** The `__context` of `declaration` in the instance or call `substitution` makes; none for none. */
  readonly contextParameterOf: (
    declaration: FunctionDeclaration,
    substitution: Substitution,
  ) => ContextParameter | undefined;
  /** The result of `declaration` in the instance or call `substitution` makes. */
  readonly resultOf: (declaration: FunctionDeclaration, substitution: Substitution) => Type;
  /** What the top-level constant `declaration` was checked to, its type concrete. */
  readonly constantOf: (declaration: VariableDeclaration) => CheckedConstant | undefined;
  /** The top-level constant `name` of `module`, its type concrete. */
  readonly constantNamed: (module: ModuleId, name: Identifier) => CheckedConstant | undefined;
  /** The body `owner` is, read as its instance; undefined for a function with none. */
  readonly bodyOf: (owner: BodyOwner) => CheckedBody | undefined;
  /** The flow of `root` in `body`, a block or an expression, built by the checker's flow builder. */
  readonly flowOf: (body: CheckedBody, root: Block | Expression) => FlowFunction;
  /** The flow of the nested function `node` in `body`. */
  readonly nestedFlowOf: (body: CheckedBody, node: NestedFunction) => FlowFunction;
  /** `declaration`'s signature as written (the banner): identity only, never laid out. */
  readonly writtenSignatureOf: (declaration: FunctionDeclaration) => WrittenSignature;
  /** What the top-level constant `declaration` was checked to, its type as written (the banner). */
  readonly writtenConstantOf: (declaration: VariableDeclaration) => CheckedConstant | undefined;
  /** The type the extern constant `declaration` is declared of, as written (the banner). */
  readonly writtenTypeOf: (declaration: ExternConstantDeclaration) => Type;
}

/**
 * Fields made concrete by `concrete`: the checker gives them substituted, each type's as one array,
 * which never changes, so each array is made concrete once.
 */
function concreteFieldsBy(
  concrete: DeclaredTypes['concrete'],
): (fields: readonly FieldMember[]) => readonly FieldMember[] {
  const made = new WeakMap<readonly FieldMember[], readonly FieldMember[]>();
  return (fields) =>
    memo(made, fields, () =>
      mappedItems(fields, (field) => withFieldType(field, concrete(field.type))),
    );
}

/** Lowering's readers of declared types, over the whole of `checker`. */
export function declaredTypesOf(checker: Checker): DeclaredTypes {
  // Stripped after substituting, so a difference reduced by the substitution leaves nothing to
  // strip (proposal 21 design 8).
  const concreteIn = (substitution: Substitution, type: Type): Type =>
    withoutDifferences(substitute(type, substitution, checker.typeRules), checker.typeRules);
  const concrete = (type: Type): Type => concreteIn(noSubstitution, type);
  const concreteParameter = <Taken extends NestedParameter>(at: Substitution, parameter: Taken) => {
    const type = concreteIn(at, parameter.type);
    return type === parameter.type ? parameter : { ...parameter, type };
  };
  const concreteFields = concreteFieldsBy(concrete);
  const concreteConstant = (constant: CheckedConstant | undefined) => {
    if (constant?.type === undefined) {
      return constant;
    }
    const type = concrete(constant.type);
    return type === constant.type ? constant : { ...constant, type };
  };
  return {
    concreteIn,
    concrete,
    fieldsOf: (type) => {
      const fields = checker.fieldsOf(type);
      return fields && concreteFields(fields);
    },
    variantsOf: (type) => {
      const variants = checker.variantsOf(type);
      return (
        variants && mappedItems(variants, (variant) => mapVariantFields(variant, concreteFields))
      );
    },
    sharedValueOf: (type) => {
      const value = checker.sharedValueOf(type);
      return value && mapRowFields(value, concreteFields);
    },
    parametersOf: (declaration, substitution) =>
      mappedItems(checker.parametersOf(declaration), (parameter) =>
        concreteParameter(substitution, parameter),
      ),
    contextParameterOf: (declaration, substitution) => {
      const parameter = checker.contextParameterOf(declaration);
      return parameter && concreteParameter(substitution, parameter);
    },
    resultOf: (declaration, substitution) =>
      concreteIn(substitution, checker.resultOf(declaration)),
    constantOf: (declaration) => concreteConstant(checker.constantOf(declaration)),
    constantNamed: (module, name) => concreteConstant(checker.constantNamed(module, name)),
    bodyOf: (owner) =>
      bodyOfOwner(checker, owner)?.instantiated(substitutionOfOwner(owner), checker),
    flowOf: (body, root) => body.flowOf(root, checker),
    nestedFlowOf: (body, node) => body.nestedFlowOf(node, checker),
    writtenSignatureOf: (declaration) => ({
      parameters: checker.parametersOf(declaration),
      result: checker.resultOf(declaration),
    }),
    writtenConstantOf: (declaration) => checker.constantOf(declaration),
    writtenTypeOf: (declaration) =>
      checker.lookup.typeOfNode(checker.moduleOf(declaration), declaration.type) ??
      unreachable(`The extern constant '${declaration.name.text}' was never checked.`),
  };
}

/** The body `owner` is, as checked, before its instance reads it. */
function bodyOfOwner(checker: Checker, owner: BodyOwner): CheckedBody | undefined {
  switch (owner.kind) {
    case 'function':
      return checker.bodyOf(owner.instance.declaration);
    case 'defaults':
      return checker.defaultsOf(owner.instance.declaration);
    case 'annotation':
      return checker.annotations.bodyOf(owner.module, owner.annotation);
    case 'constant':
      return checker.constantBodyOf(owner.declaration);
    case 'contextConstant':
      return checker.contextConstants.bodyOf(owner.declaration);
    default: {
      const unhandled: never = owner;
      return unhandled;
    }
  }
}

/** The substitution `owner`'s instance makes: a function's instance's, a constant's none. */
function substitutionOfOwner(owner: BodyOwner): Substitution {
  return owner.kind === 'function' || owner.kind === 'defaults'
    ? substitutionOf(owner.instance)
    : noSubstitution;
}

/** The same variant or shared anonymous struct, with all of its fields projected together. */
function mapRowFields<Row extends { readonly fields: readonly FieldMember[] }>(
  row: Row,
  map: (fields: readonly FieldMember[]) => readonly FieldMember[],
): Row {
  const fields = map(row.fields);
  return fields === row.fields ? row : { ...row, fields };
}

/**
 * Lowering met what checking found a mistake in: a body or constant its checker answers for with
 * an error (lower.ts `LoweringOptions.checkedClean`), or the error type a mistaken declaration
 * leaves (tables/type-table/). A build lowers only a program checked clean, so there it is a bug;
 * a constant's call, lowered while the program is checked, may reach code only its arguments'
 * values hold, or a type declared in a module not checked yet (§5.1), whose mistake is reported
 * where it is, so the call doesn't run (synthesized/side-programs/constant-evaluator.ts).
 */
export class LoweredMistake extends Error {
  override readonly name = 'LoweredMistake';
}
