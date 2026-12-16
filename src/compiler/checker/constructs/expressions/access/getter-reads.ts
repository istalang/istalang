/**
 * Reading a getter (§5.2) or a keyed member (§10.2): the read resolved as the method call it is.
 *
 * - A read is resolved as a method call is, its receiver passed as its `self` and fitted to it, at
 *   the member access, which no function named as a value is recorded at (§6.4), so a recorded
 *   member access is a call wherever it is read; nothing past the checker knows getters exist.
 * - Its candidates are the receiver's getters of that name, those taking it as `self`, found as its
 *   methods are (resolution/choosing/members/member-meaning.ts `membersNamed`). A read continuing
 *   an optional chain is resolved in a scope of its own, as a call continuing one is.
 * - A keyed read, `x.k` through an `op_index` whose key is a member parameter, is read alike: the
 *   call `op_index(x, "k")`, its key the member's name, typed as its literal type: a name, which
 *   nothing checks as an expression. Only a key the index serves is read so
 *   (resolution/choosing/members/keyed-indexes.ts). Each key is its own instantiation, so each
 *   read has its own type.
 */

import { isOptionallyChained } from '../../../../syntax/expressions/access/chains.ts';
import type { MemberAccess } from '../../../../syntax/expressions/access/index.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { resolveCall, type WrittenArgument } from '../../../resolution/calls/resolve/index.ts';
import type { Candidate } from '../../../resolution/choosing/candidates.ts';
import type { Type } from '../../../types/type/index.ts';
import { literalType } from '../../../types/type/literals.ts';

/** A member read that calls: what reads it, the receiver's type, and the type expected of it. */
export interface CalledRead {
  /** The access, or the call of what it gives, whose chain decides the read's scope. */
  readonly link: Expression;
  readonly access: MemberAccess;
  readonly receiver: Type;
  readonly expected: Type | undefined;
}

/** The value `read.access` reads by calling one of `getters` on its receiver, as its `self`. */
export function readGetter(
  context: BodyContext,
  read: CalledRead,
  getters: readonly Candidate[],
): Type {
  return readByCall(context, read, getters, [selfOf(read)]);
}

/**
 * The value `read.access` reads by calling one of `indexes`, keyed, as `x["k"]` calls it (§10.2): a
 * method call on its receiver, as a getter's read is, its name the key.
 */
export function readKeyed(
  context: BodyContext,
  read: CalledRead,
  indexes: readonly Candidate[],
): Type {
  const { member } = read.access;
  return readByCall(context, read, indexes, [
    selfOf(read),
    { node: member, passing: 'value', type: literalType(member.text) },
  ]);
}

/** The receiver of `read`, passed as a method's `self`. */
function selfOf(read: CalledRead): WrittenArgument {
  return { node: read.access.target, passing: 'receiver', type: read.receiver };
}

function readByCall(
  context: BodyContext,
  read: CalledRead,
  candidates: readonly Candidate[],
  arguments_: readonly WrittenArgument[],
): Type {
  const { access, expected } = read;
  const resolve = () =>
    resolveCall(context, {
      site: access,
      recorded: access,
      name: access.member.text,
      candidates,
      arguments: arguments_,
      typeArguments: undefined,
      expected,
      form: 'call',
      receiver: access.target,
    });
  return isOptionallyChained(read.link) ? context.scopes.isolated(resolve) : resolve();
}
