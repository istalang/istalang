/**
 * How a function's hidden `__context` is filled (proposal 24): the struct of the context its callee
 * takes, each field taken by its name from what provides it, an optional one nothing provides
 * `none`, which checking made sure of. Every call passing one, a resolved call, a value call, a
 * start's and a wrap's, passes it through `withContext`, which places it where the entry takes it
 * and lets it go once the call is written.
 *
 * - A call fills it (`calledContext`): `__caller` with its caller's key where the call is a direct
 *   or a constrained one written in a keyed function (§6.1), else nothing provides it. A hidden
 *   entry never provides, so a value call, a host's start, and a call no keyed function writes,
 *   give `none`. Each other field is what the function around the call providing it holds, read
 *   where the call is (checker flow `ProvidedField`), else `none`.
 * - A wrap fills it from the context its own call was given (functions/fits/wrapping.ts), as a
 *   struct rebuilt field by field (values/struct-values.ts `rebuiltAs`).
 */

import type { Argument } from '../../../definition/instructions/calls.ts';
import { spellingDigest } from '../../../definition/keys/digests.ts';
import type { Register } from '../../../definition/operands.ts';
import { externValue } from '../../../definition/values/builders.ts';
import { callerParameter, wellKnown } from '../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { FieldMember, Type } from '../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeContext } from '../context.ts';
import { entryOrdered } from '../tables/entry-parameters.ts';
import { noneOf } from '../values/optionals.ts';
import { construct } from '../values/struct-values.ts';
import { memberConstant } from '../values/variant-values.ts';

/**
 * The context of type `type` a call passes its callee, written at `span`: the one `given` rebuilds;
 * else `__caller` holding the key `caller` gives where it gives one, each field `given` provides
 * its value there, fitted to the field's type, every other field `none`.
 */
export function calledContext(
  context: CodeContext,
  type: Type,
  { span, caller, given }: CalledContext,
): Register {
  if (given?.kind === 'rebuilt') {
    return given.rebuilt(type);
  }
  const provided = given?.provided ?? new Map();
  return contextOf(context, type, span, (field) =>
    field.name === callerParameter && caller !== undefined
      ? callerKey(context, field.type, caller, span)
      : provided.get(field.name)?.(field.type),
  );
}

/** What fills a call's context: where it is written, its caller's key, and what it is given. */
export interface CalledContext {
  readonly span: AnchoredSpan;
  readonly caller: string | undefined;
  readonly given?: ContextGiven | undefined;
}

/**
 * What a call fills its callee's context with but its caller's key (§6.1), as its flow says
 * (checker flow `ContextFill`): what the functions around it provide, by name, each fitted to the
 * type its field wants; or the context rebuilt, of the type wanted, of the struct a spread gives.
 */
export type ContextGiven =
  | {
      readonly kind: 'provided';
      readonly provided: ReadonlyMap<string, (wanted: Type) => Register>;
    }
  | { readonly kind: 'rebuilt'; readonly rebuilt: (wanted: Type) => Register };

/**
 * Writes the call `write` makes, passing its callee's context where it takes one, of type `type`,
 * filled as `calledContext` fills it: `write` lays out the arguments it passes, in the checker's
 * order, by `laidOut`, which places the context where the entry takes it
 * (tables/entry-parameters.ts); the context is let go of once written.
 */
export function withContext<Given>(
  context: CodeContext,
  called: CalledContext & { readonly type: Type | undefined },
  write: (laidOut: (written: readonly Passed[]) => readonly Passed[]) => Given,
): Given {
  const { type, span } = called;
  const filled = type === undefined ? undefined : calledContext(context, type, called);
  const given = write((written) => entryOrdered<Passed>(written, filled));
  if (filled !== undefined) {
    context.code.letGo([filled], span);
  }
  return given;
}

/** What a call passes a parameter: a register's value, or an argument as the Definition writes it. */
type Passed = Register | Argument;

/** A context of `type`, each field what `provided` gives for it, else `none`. */
function contextOf(
  context: CodeContext,
  type: Type,
  span: AnchoredSpan,
  provided: (field: FieldMember) => Register | undefined,
): Register {
  if (type.kind !== 'anonymous') {
    return unreachable('A context is an anonymous struct once instantiated.');
  }
  const named = new Map(
    contextFieldsIn(context, type).map(
      (field) => [field.name, provided(field) ?? noneOf(context, field.type, span)] as const,
    ),
  );
  return construct(context, type, named, span);
}

/** The fields of the context of type `type`, in its layout. */
function contextFieldsIn(context: CodeContext, type: Type): readonly FieldMember[] {
  return context.tables.declared.fieldsOf(type) ?? unreachable('A context has fields.');
}

/** The key `caller`, spelled, as a value of `type`, the prelude's `Caller?` (§6.1). */
function callerKey(context: CodeContext, type: Type, caller: string, span: AnchoredSpan): Register {
  const { tables } = context;
  const member = context.checker.wellKnownType(wellKnown.caller) ?? unreachable('No `Caller`.');
  const holder = type.kind === 'union' ? type : unreachable('`Caller?` is one.');
  const keyValue = externValue(tables.types.index(member), spellingDigest(caller));
  return context.constant(memberConstant(tables, { holder, member }, keyValue), holder, span);
}
