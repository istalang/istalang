/**
 * Reading a member of a value (§5.2): `s.f`, or a name qualified by a type or a namespace.
 *
 * - Reading `s.f` gives the field's type, substituted for the struct's type arguments; through a
 *   type parameter, a field a constraint requires (§8.2). What else the name may mean is the
 *   receiver's (resolution/choosing/members/member-meaning.ts): a member that isn't a field may be
 *   a getter, read by calling it (constructs/declarations/functions/members/getters.ts), and a name
 *   no member has a key of a keyed `op_index`, read as `x["k"]` (§10.2); one that is none is
 *   reported as unknown here, listing the keys where keyed indexes take the receiver; one an
 *   assignment writes whole is written through a keyed `op_setIndex` instead (indexing.ts
 *   `checkWrittenMember`); or, when it
 *   is a field of the value behind a handle, as to be read with `->` (§10.2); a call of one is a
 *   method call (../calls/calls.ts). How each read reaches its field is recorded for lowering
 *   (`FieldReads`, checked-field.ts), and a stored field reads as the tests known to hold there
 *   narrow it (proposal 19, Rule 2). A value of an enum its tests left some variants alone has the
 *   fields all of those have with one type, read-only (Rule 3). A name on a type means one member
 *   (§5.2): a use finding a getter beside a field, or beside a method taking the receiver, is
 *   reported where it is used, the getters and methods counted being those taking the receiver, and
 *   so is any member beside a keyed index taking the name
 *   (resolution/choosing/members/member-clashes.ts).
 * - A member qualified by a namespace or a type is what it names there: a variant, a function as
 *   a value, a constant; a type's member naming nothing is no static function of it. One cut
 *   short or not exported was reported already, so it reads as nothing (`readsNothing`).
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import { linkOperator } from '../../../../syntax/expressions/access/chains.ts';
import type { Index, MemberAccess } from '../../../../syntax/expressions/access/index.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { type Identifier, isMissingName, type NodeOf } from '../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { FieldReadRecord } from '../../../contexts/body/unit-records.ts';
import type { Pass, Passes, PassTable } from '../../../contexts/passes/passes.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import {
  candidatesOf,
  keyedIndexes,
  unservedKey,
} from '../../../resolution/choosing/members/keyed-indexes.ts';
import { readClash } from '../../../resolution/choosing/members/member-clashes.ts';
import {
  meansSomething,
  membersOfAccess,
  type NamedMembers,
} from '../../../resolution/choosing/members/member-meaning.ts';
import { missingMember } from '../../../resolution/choosing/members/unimported-members.ts';
import type { FieldRead, FieldReading, FoundField } from '../../../surface/fields/checked-field.ts';
import { namedStorage } from '../../../surface/fields/checked-field.ts';
import { optionalInner } from '../../../types/identity/identity.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { fieldOf } from '../../../types/traits/fields/field-reads.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType, isPrimitive, neverType } from '../../../types/type/primitives.ts';
import { accessOwner, namedType, nameNodeOf } from '../../../types/written/names/named-types.ts';
import { stoppedOperation } from '../stopped-operations.ts';
import { checkVariantValue } from '../structs/variants.ts';
import { checkFunctionValue } from './function-values/function-values.ts';
import { namedFunctions } from './function-values/naming.ts';
import { type CalledRead, readGetter, readKeyed } from './getter-reads.ts';
import { checkWrittenMember } from './indexing.ts';
import { insideOptional } from './inside-optional.ts';
import { entityValueType } from './names.ts';

export function checkMemberAccess(
  context: BodyContext,
  node: MemberAccess,
  expected: Type | undefined,
): Type {
  const nothing = readsNothing(context, node, node);
  if (nothing !== undefined) {
    return nothing;
  }
  const owner = accessOwner(context, node);
  const qualified = node.isOptional ? undefined : context.entityOf(node.member);
  if (qualified?.kind === 'variant') {
    return checkVariantValue(context, node, qualified, expected);
  }
  const functions = namedFunctions(context, node);
  if (functions !== undefined) {
    return checkFunctionValue(context, functions, expected);
  }
  if (qualified !== undefined) {
    return entityValueType(context, { name: node.member, read: node }, qualified, expected);
  }
  if (owner !== undefined) {
    const missed = { node, written: node.target, name: node.member.text, at: node.member.span };
    return missedStatic(context, missed, owner);
  }
  const { type, members } = membersReadNow(
    context,
    node,
    context.chains.target(context, node),
    node,
  );
  const stopped = stoppedOperation(context, node, [{ node: node.target, type }]);
  if (stopped !== undefined) {
    return stopped;
  }
  const clash = readClash(node.member, type, members);
  if (clash !== undefined) {
    context.report(clash);
    return errorType;
  }
  const { field, getters, methods } = members;
  if (field !== undefined) {
    recordFieldRead(context, node, field);
    return context.narrowing.readPartAs(node, field.member.type);
  }
  const read = { link: node, access: node, receiver: type, expected };
  if (getters.met.length > 0) {
    return readGetter(context, read, getters.met);
  }
  const throughKey = checkKeyed(context, read, members);
  if (throughKey !== undefined) {
    return throughKey;
  }
  const isMethod = methods.met.length + methods.unmet.length > 0;
  const missed = missExplained(context, node, type, isMethod);
  // A getter whose constraints fail is reported as its call would be, where nothing else explains
  // the read.
  if (missed === undefined && getters.unmet.length > 0) {
    return readGetter(context, read, getters.unmet);
  }
  context.report(
    missed ??
      keyMissed(context, node.member, type) ??
      missingMember(context, node.member, 'getters', { type }),
  );
  return errorType;
}

/**
 * `read`, a member that is no field nor getter, as the key it names (§10.2): written whole where an
 * assignment writes it, else read; undefined where no index takes it.
 */
function checkKeyed(
  context: BodyContext,
  read: CalledRead,
  { methods, keyed }: NamedMembers,
): Type | undefined {
  const written =
    methods.met.length === 0 ? checkWrittenMember(context, read.access, read.receiver) : undefined;
  return written ?? (keyed.length > 0 ? readKeyed(context, read, candidatesOf(keyed)) : undefined);
}

/**
 * What `access`'s member means on its target read open in the scope of what reads it (`read`),
 * a receiver its tests left some variants of its enum having their shared fields (proposal 19),
 * and the type it was looked up as: settled first where the open type finds no member
 * (`Scopes.choosing`), then looked up again, fields, getters and methods alike. The type looked up
 * on is recorded, as tools offer members of it.
 */
export function membersReadNow(
  context: BodyContext,
  access: MemberAccess,
  read: Type,
  site: NodeOf<string>,
): { readonly type: Type; readonly members: NamedMembers } {
  const variants = context.narrowing.variantsOf(access.target);
  const lookedUp = (type: Type) =>
    membersOfAccess(context.checker, context.module, access, { type, variants });
  const found = lookedUp(read);
  const on = context.scopes.choosing(read, site, () => meansSomething(found));
  context.recordLookedUpOn(access, on);
  return { type: on, members: on === read ? found : lookedUp(on) };
}

/**
 * A static member `name` no function of `owner`, the type `written` names in value position, is
 * (§6.2), read or called alike: through a pass over no field (§11.2), `Never`, `node` stops, as that pass never
 * runs; through a type indexed by a key naming no field of it, `S[Int].make` (§8.2), it is
 * reported at the key; through any other owner in error, nothing more; else as no static function
 * of the name, `at`.
 */
export function missedStatic(
  context: BodyContext,
  missed: {
    readonly node: Expression;
    readonly written: Expression;
    readonly name: string;
    readonly at: AnchoredSpan;
  },
  owner: Type,
): Type {
  if (isPrimitive(owner, 'Never')) {
    context.decisions.stopAt(missed.node, []);
    return neverType;
  }
  if (owner.kind !== 'error') {
    context.report(checkerDiagnostics.noStaticFunction(missed.at, typeText(owner), missed.name));
  } else if (missed.written.kind === 'Index') {
    reportNotKeyOf(context, missed.written);
  }
  return errorType;
}

/** A type indexed by a key naming none of its fields, reported at the key. */
function reportNotKeyOf(context: BodyContext, indexed: Index): void {
  const owner = namedType(context, indexed.target);
  const key = namedType(context, indexed.index);
  if (owner !== undefined && key !== undefined && owner.kind !== 'error' && key.kind !== 'error') {
    context.report(checkerDiagnostics.notKeyOf(indexed.index.span, typeText(key), typeText(owner)));
  }
}

/**
 * The type of a member read by `link` (`access` itself, or a call through it) that names nothing
 * for a reason already reported, so nothing more is: a name cut short (`x.`), which the parser
 * reported, or one a namespace doesn't export, which the binder did. A value before a cut-short
 * dot is checked all the same, for its own errors and for what tools ask of it; a type or a
 * namespace before a plain `.` qualifies only. Undefined for any other member, still to check.
 */
export function readsNothing(
  context: BodyContext,
  link: Expression,
  access: MemberAccess,
): Type | undefined {
  if (readsThroughNamespace(context, access)) {
    return context.entityOf(access.member) === undefined ? errorType : undefined;
  }
  if (!isMissingName(access.member)) {
    return undefined;
  }
  if (access.isOptional || namedType(context, access.target) === undefined) {
    // What a name cut short would be looked up on, as tools offer members of it (`lookedUpOn`).
    context.recordLookedUpOn(access, context.chains.target(context, link));
  }
  return errorType;
}

/** Whether `access` reads a namespace's member, `math.parse`, rather than a value's. */
export function readsThroughNamespace(context: BodyContext, access: MemberAccess): boolean {
  const qualifier = nameNodeOf(access.target);
  return (
    !access.isOptional &&
    qualifier !== undefined &&
    context.entityOf(qualifier)?.kind === 'namespace'
  );
}

/** Records how `access` reads the field `found`, and the field its member's name names. */
export function recordFieldRead(
  context: BodyContext,
  access: MemberAccess,
  found: FoundField,
): void {
  context.recordFieldRead(access, found.read);
  context.recordField(access.member, found.member, namedStorage(found.read.on, access.target));
}

/** The field reads of one body, by name or by key, recorded as each is checked. */
export class FieldReads implements FieldReadRecord {
  readonly #reads: PassTable<FieldReading, FieldRead>;

  constructor(passes: Passes) {
    this.#reads = passes.table((read, by) => by.fieldRead(read));
  }

  set(reading: FieldReading, read: FieldRead): void {
    this.#reads.set(reading, read);
  }

  of(reading: FieldReading, pass?: Pass): FieldRead | undefined {
    return this.#reads.get(reading, pass);
  }
}

/**
 * Why `node` reads no field of `type`, where something explains it: it is behind the shared struct
 * `type` is (`->`), or inside the optional it is (`?.`, or `?->` for an optional shared struct), or
 * `node` names a method taking it (`isMethod`), read only by calling.
 */
function missExplained(
  context: BodyContext,
  node: MemberAccess,
  type: Type,
  isMethod: boolean,
): Diagnostic<AnchoredSpan> | undefined {
  const { checker } = context;
  const { span, text: name } = node.member;
  const behind = (owner: Type) => {
    const sharedValue = checker.sharedValueOf(owner);
    return sharedValue !== undefined && fieldOf(checker, sharedValue, name) !== undefined;
  };
  if (behind(type)) {
    const operator = linkOperator('->', node.isOptional);
    return checkerDiagnostics.fieldBehindShared(span, typeText(type), name, operator);
  }
  const inner = optionalInner(type);
  const reach = inner !== undefined && checker.sharedValueOf(inner) !== undefined ? '->' : '.';
  const inside = insideOptional(span, type, reach);
  if (inside !== undefined) {
    return inside;
  }
  return isMethod ? checkerDiagnostics.methodValue(span, name) : undefined;
}

/**
 * Why `name` names nothing on `receiver` where keyed indexes take it (§10.2): none takes the name,
 * so the keys they take are listed; undefined where none takes it.
 */
export function keyMissed(
  context: BodyContext,
  name: Identifier,
  receiver: Type,
): Diagnostic<AnchoredSpan> | undefined {
  const indexes = keyedIndexes(context.checker, context.module, receiver);
  return indexes.length === 0 ? undefined : unservedKey(name, receiver, indexes);
}
