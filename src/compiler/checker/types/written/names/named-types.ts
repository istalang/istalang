/**
 * What a name in value position names, where the binder alone can't tell (§5.2, §8.2, §5.3): a
 * type, as a static function's owner or a conversion's target, and as what a pattern names
 * (../patterns/pattern-types.ts reads it here); a variant, which a bare name picks by the enum
 * expected, in a pattern alike; or a struct without fields, the one type a bare name makes a value
 * of. What static functions are declared on is static-owners.ts's. The checker and the editor's
 * completion read the same rules here, so what a name may name and what it then means can't drift
 * apart.
 *
 * - A name in a value's place gives no type arguments, so it names a generic type only as a whole,
 *   with its own parameters where they are written.
 */

import { staticName } from '../../../../../foundation/language/names/static-names.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Entity } from '../../../../binder/entities/index.ts';
import type { VariantNaming, VariantsEntity } from '../../../../binder/entities/types.ts';
import type { StructDeclaration } from '../../../../syntax/declarations/structs.ts';
import type {
  EnumDeclaration,
  Variant,
} from '../../../../syntax/declarations/type-declarations.ts';
import type { Index, MemberAccess } from '../../../../syntax/expressions/access/index.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { Checker } from '../../../check.ts';
import type { CheckedModule, CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { unfolded } from '../../type/computed-types.ts';
import {
  isNominalEntity,
  membersOf,
  type NominalDeclaration,
  type NominalEntity,
  type Type,
} from '../../type/index.ts';
import { errorType, expectsError } from '../../type/primitives.ts';
import { typeOfEntity } from './entity-types.ts';

export type Aliases = Pick<Checker, 'aliasedType' | 'typeRules' | 'wellKnownEntity' | 'bindings'>;

/** The entity a nominal type's declaration declares, which its types are made of. */
export function nominalEntityOf(
  checker: Pick<Checker, 'bindings' | 'moduleOf'>,
  declaration: NominalDeclaration,
): NominalEntity {
  const entity = checker.bindings.entityOf(checker.moduleOf(declaration), declaration.name);
  if (entity?.kind !== 'type' || !isNominalEntity(entity)) {
    unreachable(`'${declaration.name.text}' declares no nominal type.`);
  }
  return entity;
}

/**
 * The type `entity` names, a trait's none: a declared type or an alias with no type arguments
 * given, so a generic one stands as a whole, with its own parameters where they are written.
 */
export function entityType(checker: Aliases, entity: Entity | undefined): Type | undefined {
  return entity === undefined ? undefined : typeOfEntity(checker, entity, () => []);
}

/**
 * What naming a type in value position reads: the checker, what the binder says a name is, and a
 * type as the pass being checked reads it, each loop's key over a type's keys bound (§11.2).
 */
interface Naming {
  readonly checker: CheckerContext;
  readonly entityOf: (name: Identifier) => Entity | undefined;
  readonly inPass: (type: Type) => Type;
  /** Records what a type named in an expression denotes, for tools (`recordWritten`). */
  readonly recordWritten: (node: Expression, type: Type) => void;
}

/** Where a bare variant is chosen: the module's, which reports and records the variant chosen. */
interface VariantChoosing extends CheckedModule {
  readonly recordChosen: (name: Identifier, entity: Entity) => void;
}

/**
 * The type a type named in value position denotes, as the owner of a static call or the target
 * of a conversion, recorded for tools at `node`; undefined when `node` names no type.
 */
export function namedType(context: Naming, node: Expression): Type | undefined {
  if (node.kind === 'Index') {
    return indexedNamed(context, node);
  }
  const name = nameNodeOf(node);
  const entity = name === undefined ? undefined : context.entityOf(name);
  if (entity === undefined && node.kind === 'MemberAccess' && !node.isOptional) {
    return associatedNamed(context, node);
  }
  const type = entityType(context.checker, entity);
  if (type === undefined) {
    return undefined;
  }
  const named = context.inPass(type);
  context.recordWritten(node, named);
  return named;
}

/**
 * The type `access`'s target names, the owner of a static (`Pair.zero`) or a qualified variant's
 * enum (`Color.Red`), recorded for tools: every reader of a member access asks it first, before
 * what the member names, so the record never hangs on which member it is. Undefined for an
 * optional access or a target naming no type.
 */
export function accessOwner(context: Naming, access: MemberAccess): Type | undefined {
  return access.isOptional ? undefined : namedType(context, access.target);
}

/**
 * The type of the field a type indexed by a key names, `S[K]` (§5.2): written before `.`, a type
 * indexed by a type names a type, never an index into a value, the error type for a key naming no
 * field of it; undefined for any other index.
 */
function indexedNamed(context: Naming, node: Index): Type | undefined {
  const owner = node.isOptional ? undefined : namedType(context, node.target);
  const key = owner === undefined ? undefined : namedType(context, node.index);
  if (owner === undefined || key === undefined) {
    return undefined;
  }
  const field = context.checker.typeRules.fieldType(owner, key) ?? errorType;
  context.recordWritten(node, field);
  return field;
}

/**
 * The associated type `access` names, `R.Data` (§5.2): its member on the type its target names,
 * through which a static function is called (`R.Data.default()`); undefined for any other member.
 */
function associatedNamed(context: Naming, access: MemberAccess): Type | undefined {
  const owner = namedType(context, access.target);
  if (owner === undefined) {
    return undefined;
  }
  const associated = context.checker.typeRules.associatedType(owner, access.member.text);
  if (associated === undefined || associated.kind === 'error') {
    return undefined;
  }
  context.recordWritten(access, associated);
  return associated;
}

/** The identifier naming what `node` names: itself, or the member of a qualified name. */
export function nameNodeOf(node: Expression): Identifier | undefined {
  if (node.kind === 'Identifier') {
    return node;
  }
  return node.kind === 'MemberAccess' ? node.member : undefined;
}

/**
 * The variant a name written at `at` means: the one its qualification names, or the one the
 * expected enum has (§5.3), recorded for the bare name. A pattern names a variant the same way,
 * its value's type expected.
 */
export function chooseVariant(
  context: VariantChoosing,
  at: { readonly span: AnchoredSpan; readonly name: Identifier },
  naming: VariantNaming,
  expected: Type | undefined,
): { enum: EnumDeclaration; variant: Variant } | undefined {
  if (naming.kind === 'variant') {
    return { enum: naming.enum, variant: naming.variant };
  }
  const chosen = context.checker.inputs.variantNamed(naming, enumsExpected(expected));
  if (chosen === undefined) {
    if (!expectsError(expected)) {
      const qualified = qualifiedHere(context, naming);
      context.report(checkerDiagnostics.bareVariant(at.span, at.name.text, qualified));
    }
    return undefined;
  }
  context.recordChosen(at.name, chosen);
  return { enum: chosen.enum, variant: chosen.variant };
}

/**
 * How the module `context` checks can qualify a bare variant: through each enum having one of its
 * name that the module's top level names, so a message suggests only what it can write, whatever
 * other modules declare (`variantsQualifiableIn`).
 */
function qualifiedHere(context: CheckedModule, naming: VariantsEntity): readonly string[] {
  return context.checker.inputs
    .variantsQualifiableIn(naming)
    .map((candidate) => staticName(candidate.enum.name.text, candidate.variant.name.text));
}

/** The struct without fields `entity` names, the one type a bare name makes a value of (§5.2). */
export function fieldlessStructOf(
  checker: Pick<CheckerContext, 'declaredFieldsOf'>,
  entity: Entity,
): StructDeclaration | undefined {
  if (entity.kind !== 'type' || entity.declaration.kind !== 'StructDeclaration') {
    return undefined;
  }
  return checker.declaredFieldsOf(entity.declaration).length > 0 ? undefined : entity.declaration;
}

/** The enums a bare variant of `expected` may be of, as `sameNominal` finds them. */
export function enumsExpected(expected: Type | undefined) {
  return candidatesOf(expected).flatMap((candidate) =>
    candidate.kind === 'nominal' && candidate.entity.declaration.kind === 'EnumDeclaration'
      ? [candidate.entity.declaration]
      : [],
  );
}

/** The types a value named by its type's member may be of, unfolding recursive declarations (§4.6). */
export function candidatesOf(expected: Type | undefined): readonly Type[] {
  return expected === undefined ? [] : membersOf(unfolded(expected)).map(unfolded);
}
