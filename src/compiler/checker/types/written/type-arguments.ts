/**
 * Type arguments given a generic declaration (§8.1): completed with the defaults of the parameters
 * left out, and noted for the checks an instantiation needs, which run when the module giving them
 * is checked (resolve-type.ts says why later).
 *
 * - A default is written in the declaring module and may name the parameters before it (and, in a
 *   trait, `Self`), so it is resolved there and then substituted. This module is the one place
 *   that fills them.
 * - Every argument of a constrained parameter is noted for its constraints, in a type `match`
 *   case's pattern too, a type like any other; an instantiation is also noted for the type
 *   `match`es it reaches, which must reduce, except in a pattern, which is matched, not used.
 */

import type { ModuleId } from '../../../program/module-ids.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import { type GenericDeclaration, typeParametersOf } from '../../../syntax/declarations/binders.ts';
import { declaresCondition } from '../../../syntax/declarations/type-declarations.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { type Substitution, substitute } from '../parts/substitution.ts';
import { substitutionFor } from '../parts/substitution-building.ts';
import type { OpenKey, ParameterKey, Type } from '../type/index.ts';
import type { TraitParameter } from '../type/traits/trait.ts';
import { checkKeyArguments } from './keys/key-types.ts';
import { reportWritten, type Written } from './written.ts';

/**
 * Type arguments given a generic declaration at `at`; `self` is what a trait's `Self` stands for.
 */
interface ArgumentList {
  readonly at: AnchoredSpan;
  readonly declaration: GenericDeclaration;
  readonly types: readonly Type[];
  readonly nodes?: readonly TypeNode[] | undefined;
  readonly self?: Type;
  /** What a default closing as a recursive body stands for; undefined to resolve it. */
  readonly placeholderOf?: ((parameter: TypeBinder) => Type | undefined) | undefined;
}

/**
 * The arguments for every type parameter of the list's declaration: the written ones, then the
 * defaults of the ones left out. Undefined after reporting that too few or too many were written.
 */
export function typeArgumentsFor(
  where: Written,
  { at, declaration, types: written, nodes, self, placeholderOf }: ArgumentList,
): readonly Type[] | undefined {
  const { checker } = where;
  const parameters = typeParametersOf(declaration.typeParameters);
  const required = parameters.filter((parameter) => parameter.defaultType === undefined).length;
  if (written.length < required || written.length > parameters.length) {
    const expected = written.length < required ? required : parameters.length;
    reportWritten(
      where,
      checkerDiagnostics.typeArgumentCount(at, declaration.name.text, expected, written.length),
    );
    return undefined;
  }
  const substitution = new Map<ParameterKey, Type>();
  if (self !== undefined && declaration.kind === 'TraitDeclaration') {
    substitution.set(declaration, self);
  }
  const args = parameters.map((parameter, index) => {
    const argument =
      written[index] ??
      placeholderOf?.(parameter) ??
      defaultArgument(checker, parameter, substitution);
    substitution.set(parameter, argument);
    return argument;
  });
  if (nodes?.length) {
    checkKeyArguments(
      { ...where, report: (d) => reportWritten(where, d) },
      declaration,
      nodes,
      args,
    );
  }
  return args;
}

/**
 * The default `parameter` is written with, with the parameters before it (and `Self`) as `earlier`
 * maps them; none where it writes none, as a converted trait's parameter never does.
 */
export function writtenDefaultArgument(
  checker: CheckerContext,
  parameter: TraitParameter,
  earlier: ReadonlyMap<OpenKey, Type>,
): Type | undefined {
  return parameter.kind === 'TypeBinder' && parameter.defaultType !== undefined
    ? defaultArgument(checker, parameter, earlier)
    : undefined;
}

/**
 * The default of `parameter`, with the parameters before it (and `Self`) as `earlier` maps them;
 * the error type when it has none.
 */
function defaultArgument(
  checker: CheckerContext,
  parameter: TypeBinder,
  earlier: ReadonlyMap<OpenKey, Type>,
): Type {
  return substitute(checker.defaultTypeOf(parameter), earlier, checker.typeRules);
}

/**
 * Notes every argument of a constrained parameter in a complete list for its constraints, and the
 * instantiation for the type `match`es it reaches (§8.1, §4.6): a type's, whose associated types
 * each use reduces, whatever its arity, and a generic or type `match` alias's, whose body each use
 * reduces; a plain alias's body without parameters reduces once, where it is written.
 */
export function constrainArguments(checker: CheckerContext, module: ModuleId, list: ArgumentList) {
  noteConstraints(checker, module, list);
  const { at, declaration, types: typeArguments } = list;
  // A fieldless non-generic extern with no associated types has no type match to reduce.
  if (
    declaration.kind === 'ExternStructDeclaration' &&
    declaration.associatedTypes.length === 0 &&
    declaration.typeParameters.length === 0
  ) {
    return;
  }
  const reducesPerUse =
    declaration.kind !== 'TypeAliasDeclaration' ||
    declaration.type.kind === 'TypeMatch' ||
    typeParametersOf(declaration.typeParameters).length > 0;
  // A trait and a shape are conditions, with no type `match` to reduce.
  if (!declaresCondition(declaration) && reducesPerUse) {
    checker.noteCheck(module, {
      kind: 'instantiates',
      at,
      declaration,
      typeArguments: substitutionFor(declaration.typeParameters, typeArguments),
    });
  }
}

/**
 * Notes every argument of a constrained parameter in a complete list for its constraints: in a
 * type `match` case's pattern too, which must be a well-formed type, its `infer` variables meeting
 * what their places imply (constructs/declarations/conditions/implied.ts).
 */
export function noteConstraints(
  checker: CheckerContext,
  module: ModuleId,
  { at, declaration, types: typeArguments }: ArgumentList,
): void {
  const substitution = substitutionFor(declaration.typeParameters, typeArguments);
  noteChecks(checker, module, { at, declaration, substitution });
}

/**
 * Notes `declaration`'s constrained parameters for their bounds, given arguments as `substitution`
 * maps them, a trait's `Self` too where a trait bound gives one.
 */
export function noteChecks(
  checker: CheckerContext,
  module: ModuleId,
  {
    at,
    declaration,
    substitution,
  }: {
    readonly at: AnchoredSpan;
    readonly declaration: GenericDeclaration;
    readonly substitution: Substitution;
  },
): void {
  const checked = typeParametersOf(declaration.typeParameters).filter(
    (each) => each.condition !== undefined,
  );
  for (const parameter of checked) {
    checker.noteCheck(module, {
      kind: 'meets',
      at,
      parameter,
      typeArguments: substitution,
    });
  }
}
