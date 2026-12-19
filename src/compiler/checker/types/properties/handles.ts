/**
 * Which nominal types are handles (§7.2, §17.2, §5.4), read off their declarations, never their
 * names, so a handle a program builds of others (an `Inbox` of a `Slot`) is one by being declared
 * `shared struct`, as the std's own are.
 *
 * A value has no identity: copying shares an immutable value, and `==` is structural. A handle has
 * one: copying copies a reference to one object, and `==` compares that identity. Where the object
 * lives is the handle's kind: an `instance` handle stays in its instance (a shared struct, an
 * `extern shared struct`), a `global` one is the same in every instance (`extern sendable
 * struct`), and a `process` one stays in the process that made it (`extern live struct`).
 */

import type { NominalDeclaration } from '../../../syntax/declarations/associated-types.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { unionOfEach } from '../algebra/index.ts';
import { identityOf, isHandleDeclaration } from '../type/handle-declarations.ts';
import type { NominalType, Type } from '../type/index.ts';
import { outerLayoutOf } from '../type/recursive-types.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { closedOf } from './closed-types.ts';

/**
 * Whether `declaration`'s values are handles whose identity stays where they were made, an
 * instance or a process, so they never leave it: never sendable, and the only host types a
 * `dispose` may make disposable (§17.2, §16).
 */
export function isTethered(declaration: NominalDeclaration): boolean {
  const identity = identityOf(declaration);
  return identity === 'instance' || identity === 'process';
}

/** Whether `declaration`'s values stay in the process that made them (`extern live struct`). */
export function staysInProcess(declaration: NominalDeclaration): boolean {
  return identityOf(declaration) === 'process';
}

/** Whether `type`'s values are handles, which every copy shares. */
export function isHandleType(type: Type): type is NominalType {
  return type.kind === 'nominal' && isHandleDeclaration(type.entity.declaration);
}

/**
 * The value `x->` reads behind `handle`: a shared struct's (`linkedValueOf`), or behind a union of
 * them, the union of each one's, since a value is one of them (proposal 22 decision 38); an open
 * handle behind the closed type it stands within (`closedOf`), as `.` reads an open type's bound's
 * fields. Undefined for another type.
 */
export function valuesThroughLink(
  checker: Pick<CheckerContext, 'linkedValueOf' | 'typeRules'>,
  handle: Type,
): Type | undefined {
  const closed = closedOf(handle, checker.typeRules);
  const members = membersReadPer(closed);
  return members === undefined
    ? checker.linkedValueOf(closed)
    : unionOfEach(members, checker.linkedValueOf, checker.typeRules);
}

/** The members of a union `handle` is laid out as, whose values are read each; else undefined. */
function membersReadPer(handle: Type): readonly Type[] | undefined {
  const laidOut = outerLayoutOf(handle);
  return laidOut.kind === 'union' ? laidOut.members : undefined;
}

/**
 * Whether `x->` reads behind `handle` per member, a union of shared structs, as `valuesThroughLink`
 * does: asked of the handle, never of the value, which is one struct type where the members store
 * their fields alike, so a field read so is read-only only as this says (decision 38).
 */
export function linkReadsPerMember(rules: TypeRules, handle: Type): boolean {
  return membersReadPer(closedOf(handle, rules)) !== undefined;
}
