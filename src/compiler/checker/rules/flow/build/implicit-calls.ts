/**
 * Emitting calls: the ones checking resolved at a site, and the ones the language makes for a
 * construct with no call written (`ImplicitRole`, resolution/applying/implicit.ts), where the
 * construct makes them, with the arguments it passes them. One checking resolved no function for runs its arguments, a place passed
 * by `&` read where it stands (`valueAt`), and gives what is unknown.
 */

import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { ImplicitRole } from '../../../contexts/calls/call-sites.ts';
import type { ResolvedCall } from '../../../surface/calls/resolved-call.ts';
import { callSubstitution } from '../../../surface/calls/witness-closing.ts';
import type { Argument, Place, ValueId } from '../../../surface/flow/flow-ir.ts';
import { substitute } from '../../../types/parts/substitution.ts';
import type { Type } from '../../../types/type/index.ts';
import type { FlowBuilder } from './builder/flow-builder.ts';

/** Where a call is made, what it passes, and the value its result goes into, if not a new one. */
interface CallSite {
  readonly site: NodeOf<string>;
  readonly passed: readonly (ValueId | Argument)[];
  readonly into?: ValueId | undefined;
}

/** The call `at.site` makes in `role`; the value its result is in. */
export function implicitCall(builder: FlowBuilder, role: ImplicitRole, at: CallSite): ValueId {
  return emitCall(builder, builder.body.implicitCallOf(at.site, role), role, at);
}

/** `call`, which checking resolved at `at.site`; the value its result is in. */
export function resolvedCall(
  builder: FlowBuilder,
  call: ResolvedCall | undefined,
  at: CallSite,
): ValueId {
  return emitCall(builder, call, undefined, at);
}

function emitCall(
  builder: FlowBuilder,
  call: ResolvedCall | undefined,
  role: ImplicitRole | undefined,
  { site, passed, into = builder.temporary(site, call && resultOf(builder, call)) }: CallSite,
): ValueId {
  const arguments_ = passed.map(asArgument);
  if (call === undefined) {
    const operands = arguments_.map((each) =>
      each.kind === 'value' ? each.value : valueAt(builder, each.place),
    );
    builder.emit({ op: 'unknown', site, into, operands });
  } else {
    builder.emit({ op: 'call', site, into, call, role, arguments: arguments_ });
  }
  return into;
}

/** What calling `call` gives, its function's result as the call instantiates it. */
function resultOf({ inputs: { checker, concrete } }: FlowBuilder, call: ResolvedCall): Type {
  return concrete(
    substitute(checker.resultOf(call.function), callSubstitution(call), checker.typeRules),
  );
}

function asArgument(passed: ValueId | Argument): Argument {
  return typeof passed === 'number' ? { kind: 'value', value: passed } : passed;
}

/**
 * The value `place` holds now, read: a variable read at its name, then the part its path reaches,
 * each read of the type its site has as stored; a step into the member a narrowed value holds, of
 * that member (places.ts).
 */
export function valueAt(builder: FlowBuilder, place: Place): ValueId {
  let value = place.root;
  if (builder.valueOf(value).kind === 'variable') {
    value = builder.read(place.root, place.name ?? place.site, builder.valueOf(place.root).type);
  }
  for (const { part, site } of place.path) {
    const type =
      part.kind === 'step' && typeof part.step === 'object' && part.step.kind === 'member'
        ? part.step.member
        : (builder.body.narrowedFrom(site) ?? builder.body.typeOf(site));
    const read = builder.temporary(place.site, type);
    builder.emit({ op: 'read', site: place.site, into: read, from: value, part });
    value = read;
  }
  return value;
}
