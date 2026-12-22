/**
 * Waiting, the one way lowering writes it (proposal 8, Rule 5; ir-first design, decision 6).
 *
 * Futures, resolvers and waits are the prelude's Istalang, so lowering writes calls into it around
 * the one instruction that waits:
 * - a wait of the running call (`_wait`), opened by a wait's first case;
 * - for each case, at its position, a shared value holding none of the case's type yet (`_caseInto`),
 *   and the case's resolver (`_caseResolver`), which puts the value it is resolved with there and
 *   decides the wait for the case's position. The resolver is handed to the case's `onAwait` and
 *   let go of at once, so what `onAwait` did with it is all that holds it, and one it dropped panics;
 * - `park`, which gives the position the wait was decided for; the case at that position takes its
 *   value out of its shared value (`_caseTaken`), leaving it empty: a resolver outliving the wait
 *   still reaches the shared value, and must not keep the value its waiter moved on with (§16).
 *
 * A case's shared value is an array, never an optional, so none of this names a union of the
 * case's type, and the instances of each fold into one entry per representation (§8.1,
 * tables/folding/).
 *
 * Code with a body calls each case's `onAwait` as the checker recorded it; synthesized code awaits
 * only futures, through the prelude's.
 */

import type { Register } from '../../../../definition/operands.ts';
import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { Persistence } from '../../../../foundation/language/well-known/marks.ts';
import { awaitFunction, waitFunctions } from '../../../../foundation/language/well-known/waits.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { type WaitFunction, waitArguments } from '../../../checker/surface/calls/wait-calls.ts';
import { substitutionOf } from '../../../checker/surface/calls/witness-closing/index.ts';
import { kindType } from '../../../checker/types/type/functions/code-marks.ts';
import type { NominalType, Type } from '../../../checker/types/type/index.ts';
import { intType } from '../../../checker/types/type/primitives.ts';
import { wellKnownArguments } from '../../../checker/types/type/well-known.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { emitCall } from '../../calls/call-instructions.ts';
import type { CodeContext } from '../../context.ts';
import type { KeptMeaning } from '../../functions/code/keep-keys.ts';
import { emitConstant } from '../../tables/constants.ts';
import { rootInstance } from '../../tables/instances/index.ts';

/**
 * A wait being written: where it waits, which its park stands at and its registers are named from
 * (keep-keys.ts), its register, its kind, and each case's shared value, by position.
 */
export interface OpenWait {
  readonly site: KeptMeaning;
  readonly wait: Register;
  readonly kind: Type;
  readonly cases: { readonly shared: Register; readonly type: Type }[];
}

/** What `role` of the wait at `site` is named by: its site, the role after the site's own. */
function partOf({ at, role }: KeptMeaning, part: string): KeptMeaning {
  return {
    ...(at === undefined ? {} : { at }),
    role: role === undefined ? part : `${role}.${part}`,
  };
}

/** A new wait of the running call, of `mode`, waiting at `site`. */
export function openWait(
  context: CodeContext,
  { mode, site }: { readonly mode: Persistence; readonly site: KeptMeaning },
  span: AnchoredSpan,
): OpenWait {
  const { code, tables } = context;
  const call = wellKnownTypeOf(context, wellKnown.call, []);
  const handle = code.borrow(tables.types.reference(call));
  code.emit({ kind: 'currentCall', span, dst: handle });
  code.keys.name(handle, () => context.keyOf(partOf(site, 'call')));
  const kind = kindType(context.checker.typeRules, mode);
  const wait = callPrelude(
    context,
    {
      ...waitCall('wait', { mode: kind }),
      arguments: [handle],
    },
    span,
  );
  code.keys.name(wait, () => context.keyOf(partOf(site, 'wait')));
  return { site, wait, kind, cases: [] };
}

/** A case of a wait: what its awaitable gives once it settles, and the case's position. */
interface WaitCase {
  readonly type: Type;
  readonly position: number;
}

/**
 * The resolver of `open`'s case at `position`, waiting on a value of `type`: it puts its value into
 * the case's shared value and decides the wait for the case's position. Its owner lets go of it
 * once the case's `onAwait` has it.
 */
export function caseResolver(
  context: CodeContext,
  open: OpenWait,
  { type, position }: WaitCase,
  span: AnchoredSpan,
): Register {
  const { code } = context;
  const mode = open.kind;
  const shared = callPrelude(context, { ...waitCall('caseInto', { value: type, mode }) }, span);
  code.pin(shared);
  code.keys.name(shared, () => context.keyOf(partOf(open.site, `case${String(position)}`)));
  open.cases[position] = { shared, type };
  const at = emitConstant(context, BigInt(position), intType, span);
  return callPrelude(
    context,
    {
      ...waitCall('caseResolver', { value: type, mode }),
      arguments: [open.wait, at, shared],
    },
    span,
  );
}

/**
 * Parks the running call until `open` is decided, every case known as it stops (`_parking`); the
 * position it was decided for.
 */
export function parked(
  context: CodeContext,
  open: OpenWait,
  { waypoint, span }: { readonly waypoint: string | undefined; readonly span: AnchoredSpan },
): Register {
  const parking = callPrelude(
    context,
    {
      ...waitCall('parking', { mode: open.kind }),
      arguments: [open.wait],
    },
    span,
  );
  context.code.letGo([parking], span);
  return context.code.park({ site: context.keyOf(open.site), waypoint }, span);
}

/**
 * The position `open` was decided for at once, as a `select` with an `else` asks (§15.4); -1 where no
 * case decided it, the wait then given up.
 */
export function decidedAt(context: CodeContext, open: OpenWait, span: AnchoredSpan): Register {
  const decided = callPrelude(
    context,
    {
      ...waitCall('decided', { mode: open.kind }),
      arguments: [open.wait],
    },
    span,
  );
  context.code.keys.name(decided, () => context.keyOf(partOf(open.site, 'decided')));
  return decided;
}

/**
 * Takes the value case `position` of `open` was resolved with, once the wait was decided for it, into
 * a register of its own, the case's shared value left empty.
 */
export function caseValue(
  context: CodeContext,
  open: OpenWait,
  position: number,
  span: AnchoredSpan,
): Register {
  const decided = open.cases[position] ?? unreachable(`A wait has no case ${position}.`);
  const value = callPrelude(
    context,
    {
      ...waitCall('caseTaken', { value: decided.type, mode: open.kind }),
      arguments: [decided.shared],
    },
    span,
  );
  const part = `value${String(position)}`;
  context.code.keys.name(value, () => context.keyOf(partOf(open.site, part)));
  return value;
}

/** What `open` holds once decided: its wait and its cases' shared values, to be let go of. */
export function waitRegisters(open: OpenWait): readonly Register[] {
  return [open.wait, ...open.cases.map(({ shared }) => shared)];
}

/** Awaits the future in `future`, of type `type`, in code of `mode`; the register of its value. */
export function awaitFuture(
  context: CodeContext,
  {
    future,
    type,
    mode,
  }: { readonly future: Register; readonly type: Type; readonly mode: Persistence },
  span: AnchoredSpan,
): Register {
  const { checker, code } = context;
  const parts = wellKnownArguments(checker, wellKnown.future, type);
  const [valueType] = parts ?? [];
  if (parts === undefined || valueType === undefined) {
    return unreachable(`Synthesized code awaits a ${type.kind} type.`);
  }
  // Synthesized code has no syntax, so its waits are told apart by their order in it.
  const site = { role: `await${String(code.parks)}` };
  code.keys.name(future, () => context.keyOf(partOf(site, 'future')));
  const open = openWait(context, { mode, site }, span);
  const done = caseResolver(context, open, { type: valueType, position: 0 }, span);
  const result = callPrelude(
    context,
    { name: awaitFunction, typeArguments: parts, arguments: [future, done] },
    span,
  );
  code.letGo([done, result], span);
  code.letGo([parked(context, open, { waypoint: undefined, span })], span);
  const value = caseValue(context, open, 0, span);
  code.letGo(waitRegisters(open), span);
  return value;
}

/** The prelude function a wait calls as `name`, at the types of `waited` it takes (wait-calls.ts). */
function waitCall(
  name: WaitFunction,
  waited: Parameters<typeof waitArguments>[1],
): Pick<PreludeCall, 'name' | 'typeArguments'> {
  return { name: waitFunctions[name], typeArguments: waitArguments(name, waited) };
}

/** A call lowering makes of a prelude function: its name, type arguments and arguments. */
interface PreludeCall {
  readonly name: string;
  readonly typeArguments: readonly Type[];
  readonly arguments?: readonly Register[];
}

/**
 * Calls the prelude function `call` names, as it says; the register of what it gives, of the type
 * its declaration's result is at the call's type arguments.
 */
function callPrelude(context: CodeContext, call: PreludeCall, span: AnchoredSpan): Register {
  const { checker, tables } = context;
  const [declaration] = checker.languageFunctions('prelude', call.name);
  if (declaration === undefined) {
    return unreachable(`The prelude declares no '${call.name}'.`);
  }
  const instance = rootInstance(checker, declaration, call.typeArguments);
  const result = tables.declared.resultOf(declaration, substitutionOf(instance));
  return emitCall(
    context,
    {
      span,
      callee: tables.index({ kind: 'instance', instance }),
      arguments: [...(call.arguments ?? [])],
    },
    tables.types.reference(result),
  );
}

function wellKnownTypeOf(
  context: CodeContext,
  declaration: (typeof wellKnown)[keyof typeof wellKnown],
  typeArguments: readonly Type[],
): NominalType {
  return (
    context.checker.wellKnownType(declaration, typeArguments) ??
    unreachable(`The program lacks ${declaration.name}.`)
  );
}
