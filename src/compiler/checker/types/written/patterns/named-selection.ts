/**
 * Applying written type arguments to a pattern name (§11.3). A difference and a value pattern
 * report the same refusal, while the value pattern can first reject a name shared with a variant.
 */
import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import { sameItems } from '../../../../../foundation/structures/equality.ts';
import type { Entity } from '../../../../binder/entities/index.ts';
import type { NominalDeclaration } from '../../../../syntax/declarations/associated-types.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { sameNormalForm } from '../../identity/identity.ts';
import { membersOf, type Type } from '../../type/index.ts';
import { unfolded } from '../../type/recursive-types.ts';
import { typeOfEntity } from '../names/entity-types.ts';
import {
  instanceOf,
  type MemberCoverage,
  type MemberNaming,
  membersNamed,
  membersOfType,
  type PatternName,
  type PatternType,
} from './pattern-types.ts';

/**
 * Of the generic type `declaration`'s instances among `members`, the one instantiating it with
 * `typeArguments`.
 */
function instancesWith(
  members: readonly Type[],
  declaration: NominalDeclaration,
  typeArguments: readonly Type[],
): readonly Type[] {
  return members.filter((member) => {
    const instance = instanceOf(member, declaration);
    return instance !== undefined && sameItems(sameNormalForm)(instance, typeArguments);
  });
}

/**
 * The members among `named`, those a pattern naming `entity` selects (`membersNamed`), that type
 * arguments `given` instantiate (§11.3): a generic type's instances with them, a variant's its
 * enum's (`variantEnums`); undefined when what `entity` names takes no such arguments.
 */
function instancesNamed(
  name: PatternName,
  named: readonly Type[],
  given: readonly Type[],
): readonly Type[] | undefined {
  const { entity } = name;
  if (entity.kind === 'variant' || entity.kind === 'variants') {
    const enums = variantEnums(entity, named);
    const taking = enums.filter((owner) => owner.typeParameters.length === given.length);
    return enums.length > 0 && taking.length === 0
      ? undefined
      : taking.flatMap((owner) => instancesWith(named, owner, given));
  }
  const pattern = name.type;
  return pattern.kind === 'generic' && pattern.declaration.typeParameters.length === given.length
    ? instancesWith(named, pattern.declaration, given)
    : undefined;
}

interface SelectionOfName {
  readonly candidates: () => MemberCoverage;
  readonly withArguments: (given: readonly Type[] | undefined) => NamedSelection | undefined;
}

/**
 * What a name written in a pattern selects of a value of `part` (§11.3): of a union's members, as
 * `membersNamed` says, and with the type arguments `given` the instances they give
 * (`instancesNamed`), or the members a generic alias stands for with them meets. Refused, each as
 * `selectionRefused` reports it: type arguments off a union (`outsideUnion`), which only a union's
 * members need; a generic type named bare against an `any` type alone or a type parameter
 * (`open`), whose values' own types it can't name, an instantiation making one any type; type
 * arguments of another number than `declared` (`arity`). Undefined for a type in error, reported
 * where it was written. A pattern and a difference's right side read a name by it alike
 * (pattern-forms.ts).
 */
export function namedSelection(
  checker: MemberNaming,
  name: PatternName,
  part: Type,
): SelectionOfName {
  const value = unfolded(part);
  const members = membersOf(value);
  let match: MemberCoverage | undefined;
  const candidates = () => {
    match ??= membersNamed(checker, name, members);
    return match;
  };

  function withArguments(given: readonly Type[] | undefined): NamedSelection | undefined {
    if (given === undefined) {
      return needsInstance(name, value) ? { kind: 'open' } : { kind: 'members', ...candidates() };
    }
    if (value.kind !== 'union') {
      return { kind: 'outsideUnion' };
    }
    const pattern = name.type;
    const named = candidates();
    if (
      pattern.kind === 'genericAlias' &&
      given.length === pattern.declaration.typeParameters.length
    ) {
      return aliasSelection(checker, name.entity, given, members);
    }
    if (given.some((type) => type.kind === 'error')) {
      return undefined;
    }
    const instances = instancesNamed(name, named.members, given);
    return instances === undefined
      ? {
          kind: 'arity',
          declared: typeParameterCount(pattern, variantEnums(name.entity, named.members)),
        }
      : { kind: 'members', members: instances, undecided: [] };
  }
  return { candidates, withArguments };
}

/** A generic alias with its written arguments selects just the members its resulting type meets. */
function aliasSelection(
  checker: MemberNaming,
  entity: Entity,
  given: readonly Type[],
  members: readonly Type[],
): NamedSelection | undefined {
  const type = typeOfEntity(checker, entity, () => given);
  if (type === undefined || type.kind === 'error') {
    return undefined;
  }
  return {
    kind: 'members',
    members: membersOfType(checker.typeRules, type, members).members,
    undecided: [],
  };
}

/** A bare generic cannot identify an instance inside an any or a type parameter. */
export function needsInstance(name: PatternName, subject: Type): boolean {
  const value = unfolded(subject);
  return (
    name.type.kind === 'generic' &&
    (value.kind === 'any' || membersOf(value).some((member) => member.kind === 'parameter'))
  );
}

/** What `namedSelection` selects: members, or why it selects none. */
export type NamedSelection =
  | ({ readonly kind: 'members' } & MemberCoverage)
  | { readonly kind: 'arity'; readonly declared: number }
  | { readonly kind: 'outsideUnion' }
  | { readonly kind: 'open' };

/** Why a name selects nothing (`namedSelection`), reported at the name `at` writes. */
export function selectionRefused(
  selection: Exclude<NamedSelection, { readonly kind: 'members' }>,
  at: { readonly span: AnchoredSpan; readonly name: string; readonly given: number },
): Diagnostic<AnchoredSpan> {
  switch (selection.kind) {
    case 'arity':
      return checkerDiagnostics.typeArgumentCount(at.span, at.name, selection.declared, at.given);
    case 'outsideUnion':
      return checkerDiagnostics.typeArgumentsOutsideUnion(at.span, at.name);
    case 'open':
      return checkerDiagnostics.genericDowncast(at.span, at.name);
    default: {
      const unhandled: never = selection;
      return unhandled;
    }
  }
}

/**
 * How many type arguments what a pattern names takes, as a message says: its declaration's, or a
 * variant's enum's, the first of `enums` (`variantEnums`).
 */
function typeParameterCount(pattern: PatternType, enums: readonly NominalDeclaration[]): number {
  if (pattern.kind === 'generic' || pattern.kind === 'genericAlias') {
    return pattern.declaration.typeParameters.length;
  }
  return enums[0]?.typeParameters.length ?? 0;
}

/**
 * The enums a pattern naming `entity` means a variant of: a qualified variant's own enum, whatever
 * is matched, or the enums among `owners`, the members having a variant of that name, for a bare
 * one; none for an entity naming no variant.
 */
function variantEnums(entity: Entity, owners: readonly Type[]): readonly NominalDeclaration[] {
  switch (entity.kind) {
    case 'variant':
      return [entity.enum];
    case 'variants':
      return [
        ...new Set(
          owners.flatMap((owner) => (owner.kind === 'nominal' ? [owner.entity.declaration] : [])),
        ),
      ];
    default:
      return [];
  }
}
