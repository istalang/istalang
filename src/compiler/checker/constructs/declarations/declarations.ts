/**
 * Checking a module's top-level declarations, one handler per kind: what each declares is
 * resolved, and every function body is checked. A module's diagnostics are complete once each of
 * its declarations has been through here.
 *
 * - A declaration's type parameters have their constraints resolved, and so does every member of
 *   a trait: its functions' signatures and its fields' types. A variance written on one is held
 *   to where it may stand (constructs/declarations/type-parameters/variance-markers.ts).
 * - An alias is resolved, which reports one that refers to itself (§4.6), and so is a struct's or
 *   an enum's associated type, an alias too (§5.2).
 * - The defaults of a struct's or a variant's fields are checked as the parameters they read as
 *   (§5.2).
 * - An extern a host implements takes and gives only what crosses as JSON
 *   (rules/boundary/host-boundary.ts), and so does `main`, whose outcome its host reads (§17.3).
 * - A `dispose` a program declares makes its type disposable, on its rules
 *   (rules/disposal/disposal.ts).
 * - A struct's or an enum's `implements` clause is judged
 *   (conditions/head-clauses/implements-clauses.ts).
 * - Every item's annotations are checked where it stands (rules/annotations/): a function's, a
 *   field's and, of the rest, each declaration's, which none may carry. A function marked
 *   `@Suite` is held to what a suite function may be (rules/testing/index.ts).
 * - Imports declare nothing else to check.
 */

import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { NominalDeclaration } from '../../../syntax/declarations/associated-types.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import { type GenericDeclaration, typeParametersOf } from '../../../syntax/declarations/binders.ts';
import { fieldsFunctionOf } from '../../../syntax/declarations/field-defaults.ts';
import { isMain } from '../../../syntax/declarations/function-roles.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Declaration } from '../../../syntax/declarations/index.ts';
import type { DeclaredStruct } from '../../../syntax/declarations/structs.ts';
import type {
  AliasDeclaration,
  TraitDeclaration,
} from '../../../syntax/declarations/type-declarations.ts';
import { parameterSite } from '../../../syntax/expressions/closures/parameters.ts';
import type { Annotatable } from '../../../syntax/items.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { checkInferredWitnesses } from '../../resolution/conformance/witnesses/witness-contexts.ts';
import { checkHostBoundary, crossesToHost } from '../../rules/boundary/host-boundary.ts';
import { checkDisposeDeclaration, isDisposeFunction } from '../../rules/disposal/disposal.ts';
import { checkKeylessCalls } from '../../rules/durable-keys/keyless-calls.ts';
import { codeBodiesOf } from '../../rules/flow/function-code.ts';
import {
  checkConstantKinds,
  checkDataKinds,
  checkDeclaredKinds,
} from '../../rules/kinds/data-kinds.ts';
import { checkSignatureKind } from '../../rules/kinds/signature-kinds.ts';
import { checkKeeps } from '../../rules/lifetimes/type-facts/externs.ts';
import { checkSuite } from '../../rules/testing/index.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import {
  constantPlace,
  declarationPlace,
  functionPlace,
} from '../../surface/declared/annotations/checked-annotation.ts';
import { requirementsOf } from '../../types/traits/trait-record.ts';
import { outcomeOf } from '../../types/type/functions/futures.ts';
import { checkTypeCases } from './conditions/checks/case-checks.ts';
import { checkImplementsClause } from './conditions/head-clauses/implements-clauses.ts';
import { enteredByHost } from './functions/contexts/contexts.ts';
import { checkFunctionHeader } from './functions/function-aliases.ts';
import { checkGetter } from './functions/members/getters.ts';
import { checkMemberName } from './functions/members/member-names.ts';
import { checkRecording } from './functions/members/recording-functions.ts';
import { checkSpread } from './layout/spreads.ts';
import { checkFiniteBody, checkFiniteFields } from './layout/struct-rules.ts';
import { checkDefault } from './type-parameters/defaults.ts';
import { checkStatedTypeParameters } from './type-parameters/stated-type-parameters.ts';
import { hintTraitsForAny } from './type-parameters/traits-for-any.ts';
import { checkVarianceMarkers } from './type-parameters/variance-markers.ts';

/**
 * Resolves the conditions and defaults of `declaration`'s type parameters where they are written,
 * so what they misname, and a default its condition refuses, is reported there.
 */
function checkTypeParameters(checker: CheckerContext, declaration: GenericDeclaration): void {
  checkVarianceMarkers(checker, declaration);
  for (const parameter of typeParametersOf(declaration.typeParameters)) {
    if (parameter.isPack) {
      checkPack(checker, declaration, parameter);
    }
    checker.conditionOf(parameter);
    checkDefault(checker, declaration, parameter);
  }
}

/** Reports what a pack breaks of its rules: a function's, with no condition or default (§8.1). */
function checkPack(
  checker: CheckerContext,
  declaration: GenericDeclaration,
  pack: TypeBinder,
): void {
  const module = checker.moduleOf(declaration);
  const { name } = pack;
  if (declaration.kind !== 'FunctionDeclaration') {
    checker.report(module, checkerDiagnostics.packOutsideFunction(name.span, name.text));
  }
  // A pack takes no condition at all (proposal 22, Rule 2), until proposal 12 replaces packs.
  if (pack.condition !== undefined) {
    checker.report(module, checkerDiagnostics.packConstrained(name.span, name.text, 'condition'));
  }
  if (pack.defaultType !== undefined) {
    checker.report(module, checkerDiagnostics.packConstrained(name.span, name.text, 'default'));
  }
}

function checkFunction(
  checker: CheckerContext,
  node: FunctionDeclaration,
  place: 'module' | 'trait' = 'module',
): void {
  const module = checker.moduleOf(node);
  checkTypeParameters(checker, node);
  checker.annotations.of(module, node, functionPlace(node));
  checkFunctionHeader(checker, module, node, place);
  checker.parametersOf(node);
  checker.defaultsOf(node);
  checker.resultOf(node);
  checker.bodyOf(node);
  checkMadeCalls(checker, module, codeBodiesOf(checker, node));
  checkStatedTypeParameters(checker, module, node);
  hintTraitsForAny(checker, module, node);
  checkMemberName(checker, module, node);
  checkSignatureKind(checker, module, node);
  checkDataKinds(checker, module, node);
  if (node.isExtern) {
    checkHostBoundary(checker, module, node);
    refusePatterns(checker, module, node, 'an extern function');
  }
  checkHostCalledClause(checker, module, node);
  checkKeeps(checker, node);
  if (checker.annotations.suiteTitleOf(module, node) !== undefined) {
    checkSuite(checker, module, node);
  }
  if (node.isGetter) {
    checkGetter(checker, module, node);
  }
  checkRecording(checker, module, node);
}

/**
 * A function the host calls, an extern, `main` or a suite, gets no context from it, so it writes
 * no `using` clause (§6.1); one it infers is refused where solving it meets a field `none` can't
 * stand for (functions/contexts/contexts.ts).
 */
function checkHostCalledClause(
  checker: CheckerContext,
  module: ModuleId,
  node: FunctionDeclaration,
): void {
  if (node.using === undefined) {
    return;
  }
  if (node.isExtern) {
    checker.report(module, checkerDiagnostics.contextOnBoundary(node.using.span, 'extern'));
  } else if (enteredByHost(checker, module, node)) {
    checker.report(module, checkerDiagnostics.contextOnBoundary(node.using.span, 'start'));
  }
}

/** The defaults of a declaration's fields, which read as `fieldsFunction`'s parameters (§5.2). */
function checkFieldDefaults(
  checker: CheckerContext,
  fieldsFunction: FunctionDeclaration | undefined,
): void {
  if (fieldsFunction !== undefined) {
    const module = checker.moduleOf(fieldsFunction);
    checker.parametersOf(fieldsFunction);
    checkMadeCalls(checker, module, [checker.defaultsOf(fieldsFunction)]);
    checkDataKinds(checker, module, fieldsFunction);
  }
}

/** `main` gives its host an outcome as JSON (§17.4), so what it gives must be `Encodable`. */
function checkOutcome(checker: CheckerContext, node: FunctionDeclaration, module: ModuleId): void {
  const bodyOf = (declaration: FunctionDeclaration) => checker.inputs.bodyOf(module, declaration);
  if (checker.isStd(module) || !isMain(node, bodyOf)) {
    return;
  }
  const outcome = outcomeOf(checker, checker.resultOf(node));
  crossesToHost(checker, { module, at: node.returnType ?? node.name }, outcome, 'write');
}

/** Checks the annotations on a declaration none may stand on, which `description` names. */
function annotatedNowhere(description: string) {
  return (checker: CheckerContext, node: Annotatable & NodeOf<string>, module: ModuleId): void => {
    checker.annotations.of(module, node, { kind: 'other', description });
  };
}

/**
 * What every struct declaration must keep, shared or not; a shared struct's values are handles, so
 * they are finite.
 */
function checkStruct(checker: CheckerContext, node: DeclaredStruct, module: ModuleId): void {
  checker.annotations.of(module, node, declarationPlace(node));
  checkTypeParameters(checker, node);
  checkAssociatedTypes(checker, node, module);
  checkImplementsClause(checker, module, node);
  checker.annotations.checkFields(checker.declaredFieldsOf(node));
  checkFieldDefaults(checker, fieldsFunctionOf(node));
  checkDeclaredKinds(checker, module, node);
}

/**
 * Resolves a struct's or an enum's associated types, which reports one referring to itself (§5.2).
 */
function checkAssociatedTypes(
  checker: CheckerContext,
  node: NominalDeclaration,
  module: ModuleId,
): void {
  for (const associated of node.associatedTypes) {
    annotatedNowhere('an associated type')(checker, associated, module);
    checkAlias(checker, associated, module);
  }
}

/**
 * Resolves what an alias or associated type stands for, which reports one referring to itself;
 * then its body as written, which a recursive alias closes without (recursive-bodies.ts); a type
 * `match`'s subject, patterns and case types, and whether its reductions end (§4.6).
 */
function checkAlias(checker: CheckerContext, alias: AliasDeclaration, module: ModuleId): void {
  checker.aliasedType(alias);
  if (alias.kind === 'TypeAliasDeclaration') {
    checkFiniteBody(checker, alias);
  }
  if (alias.type.kind !== 'TypeMatch') {
    checker.resolveType(module, alias.type);
  }
  const { typeMatches } = checker;
  for (const { node } of typeMatches.typeMatchOf(alias)?.cases ?? []) {
    typeMatches.caseTypeOf(alias, node);
  }
  checkTypeCases(checker, module, alias);
  typeMatches.isEndless(alias);
}

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
const declarationHandlers: Handlers<CheckerContext, Declaration, [ModuleId], void> = {
  ImportDeclaration: annotatedNowhere('an import'),
  ExportDeclaration: annotatedNowhere('a re-export'),
  ExternStructDeclaration: (checker, node, module) => {
    checker.annotations.of(module, node, declarationPlace(node));
    checkTypeParameters(checker, node);
    checkAssociatedTypes(checker, node, module);
    checkImplementsClause(checker, module, node);
  },
  TraitDeclaration: (checker, node, module) => {
    checker.annotations.of(module, node, declarationPlace(node));
    checkTypeParameters(checker, node);
    // Reading what it extends reports what its clause misnames, and a cycle (§8.2).
    checker.extendedTraitsOf(node);
    for (const member of node.members) {
      if (member.kind === 'FunctionDeclaration') {
        checkFunction(checker, member, 'trait');
        refuseRequiredDefaults(checker, module, member);
        refusePatterns(checker, module, member, "a trait's requirement");
        if (member.isGetter) {
          refuseGetterRequirementForm(checker, module, node, member);
        }
      } else if (member.kind === 'FieldDeclaration') {
        checker.resolveType(module, member.type);
        checker.annotations.of(module, member, { kind: 'field' });
      } else if (member.kind === 'RequiredAssociatedType') {
        annotatedNowhere('an associated type')(checker, member, module);
        // Resolving its bounds reports what they misname (§8.1).
        checker.conditionOf(member.binder);
      }
    }
    refuseGettersRequiredTwice(checker, module, node);
  },
  ShapeDeclaration: (checker, node, module) => {
    checker.annotations.of(module, node, declarationPlace(node));
    checkTypeParameters(checker, node);
    // Resolving its entries and what it extends reports what they misname (§8.1, §8.6).
    checker.declaredShapeOf(node);
  },
  TypeAliasDeclaration: (checker, node, module) => {
    checker.annotations.of(module, node, declarationPlace(node));
    checkTypeParameters(checker, node);
    checkAlias(checker, node, module);
  },
  StructDeclaration: (checker, node, module) => {
    checkStruct(checker, node, module);
    checkFiniteFields(checker, node);
    checkSpread(checker, node);
  },
  SharedStructDeclaration: (checker, node, module) => {
    checkStruct(checker, node, module);
    checkSpread(checker, node);
  },
  EnumDeclaration: (checker, node, module) => {
    checker.annotations.of(module, node, declarationPlace(node));
    checkTypeParameters(checker, node);
    checkAssociatedTypes(checker, node, module);
    checkImplementsClause(checker, module, node);
    for (const variant of node.variants) {
      if (variant.kind === 'Variant') {
        annotatedNowhere('an enum variant')(checker, variant, module);
        checkFieldDefaults(checker, fieldsFunctionOf(node, variant));
      }
    }
    for (const variant of checker.declaredVariantsOf(node)) {
      checker.annotations.checkFields(variant.declared);
    }
    checkDeclaredKinds(checker, module, node);
  },
  ExternConstantDeclaration: (checker, node, module) => {
    checker.annotations.of(module, node, constantPlace(node));
    checker.resolveType(module, node.type);
    checkHostBoundary(checker, module, node);
  },
  FunctionDeclaration: (checker, node, module) => {
    checkFunction(checker, node);
    checkOutcome(checker, node, module);
    if (isDisposeFunction(checker, node)) {
      checkDisposeDeclaration(checker, node);
    }
  },
  ContextConstantDeclaration: (checker, node, module) => {
    checker.annotations.of(module, node, constantPlace(node));
    checkConstantKinds(checker, module, node);
  },
  VariableDeclaration: (checker, node, module) => {
    checker.annotations.of(module, node, constantPlace(node));
    checker.constantOf(node);
    checkMadeCalls(checker, module, [checker.constantBodyOf(node)]);
    checkConstantKinds(checker, module, node);
  },
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/**
 * Every rule over the calls `bodies`, the bodies of one declaration in `module`, make: each body
 * kind's checks call it alone, so a new rule reaches every kind at once.
 */
function checkMadeCalls(
  checker: CheckerContext,
  module: ModuleId,
  bodies: readonly (CheckedBody | undefined)[],
): void {
  checkKeylessCalls(checker, module, bodies);
  checkInferredWitnesses(checker, module, bodies);
}

/** A getter requirement's two spellings are one requirement, so a trait writes each name once. */
function refuseGettersRequiredTwice(
  checker: CheckerContext,
  module: ModuleId,
  trait: TraitDeclaration,
): void {
  const getters = requirementsOf(checker.traitRecordOf(trait), 'getter').flatMap(
    ({ name, declaration }) => (declaration === undefined ? [] : [{ name, declaration }]),
  );
  for (const [name, written] of Map.groupBy(getters, (getter) => getter.name)) {
    for (const { declaration } of written.slice(1)) {
      checker.report(module, checkerDiagnostics.getterRequiredTwice(declaration.name.span, name));
    }
  }
}

/**
 * A getter requirement is `fn get x(self: Self) -> U` alone (proposal 22, Rule 1): each type gives
 * the field by its own field or getter, so it has no body, and reads it off that type, `Self`. A
 * `self` taken otherwise than by value is the getter's shape (5223), reported as any getter's.
 */
function refuseGetterRequirementForm(
  checker: CheckerContext,
  module: ModuleId,
  trait: TraitDeclaration,
  getter: FunctionDeclaration,
): void {
  const { name } = getter;
  if (checker.inputs.bodyOf(module, getter) !== undefined) {
    checker.report(module, checkerDiagnostics.getterRequirementBody(name.span, name.text));
  }
  const [self] = checker.parametersOf(getter);
  if (self !== undefined && !(self.type.kind === 'parameter' && self.type.declaration === trait)) {
    checker.report(module, checkerDiagnostics.getterRequirementSelf(name.span, name.text));
  }
}

/**
 * A trait's required function takes no defaults (§8.2): a call through it binds against its own
 * parameters, and the default each witness would give may differ.
 */
function refuseRequiredDefaults(
  checker: CheckerContext,
  module: ModuleId,
  required: FunctionDeclaration,
): void {
  for (const parameter of required.parameters) {
    if (parameter.kind === 'Parameter' && parameter.defaultValue !== undefined) {
      const { span } = parameterSite(parameter);
      checker.report(module, checkerDiagnostics.requiredDefault(span, parameter.name?.text));
    }
  }
}

/**
 * A parameter's pattern binds names in its function's own body (§6.1): an extern function has
 * none, and a trait's requirement is a signature, whose default body, if any, is one of many a
 * witness could give, so both take their parameters by name.
 */
function refusePatterns(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
  what: string,
): void {
  for (const parameter of declaration.parameters) {
    if (parameter.kind === 'Parameter' && parameter.pattern !== undefined) {
      const { span } = parameter.pattern;
      checker.report(module, checkerDiagnostics.patternWithoutBody(span, what));
    }
  }
}

/** Checks `declaration`, a top-level item of `module`, reporting what it finds. */
export function checkDeclaration(
  checker: CheckerContext,
  module: ModuleId,
  declaration: Declaration,
): void {
  handlerOf(declarationHandlers, declaration)(checker, declaration, module);
}
