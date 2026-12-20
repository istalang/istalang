/**
 * Emitting calls: the ones checking resolved at a site, and the ones the language makes for a
 * construct with no call written (`ImplicitRole`, resolution/applying/implicit.ts), where the
 * construct makes them, with the arguments it passes them. One checking resolved no function for runs its arguments, a place passed
 * by `&` read where it stands (`valueAt`), and gives what is unknown. Whether calling a function
 * value may run an async function lives here too, shared by a written call and a `for` loop's cursor.
 */

import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { Binding } from '../../../surface/calls/call-bindings.ts';
import type { ImplicitRole } from '../../../surface/calls/call-sites.ts';
import type { ResolvedCall } from '../../../surface/calls/resolved-call.ts';
import { callSubstitution } from '../../../surface/calls/witness-closing/index.ts';
import type {
  Argument,
  ContextFill,
  Place,
  ProvidedField,
  ValueId,
} from '../../../surface/flow/flow-ir.ts';
import { substitute } from '../../../types/parts/substitution.ts';
import type { Type } from '../../../types/type/index.ts';
import { unfolded } from '../../../types/type/recursive-types.ts';
import { wellKnownArguments } from '../../../types/type/well-known.ts';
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
    const context = contextFill(builder, { site, binding: call.binding, passed: arguments_ });
    builder.emit({ op: 'call', site, into, call, role, arguments: arguments_, context });
  }
  return into;
}

/** A call filling no context of its own: a cursor's, or one whose callee takes none. */
export const noContext: ContextFill = { kind: 'provided', fields: [] };

/**
 * How the call at `site`, binding `passed` by `binding`, fills its callee's context (§6.1): of the
 * struct its binding's context source spreads, else of what the functions around it provide, each
 * read from the context providing it, as checking found it (checked-body.ts `provisionsAt`).
 */
export function contextFill(
  builder: FlowBuilder,
  {
    site,
    binding,
    passed,
  }: {
    readonly site: NodeOf<string>;
    readonly binding: Binding | undefined;
    readonly passed: readonly Argument[];
  },
): ContextFill {
  const source = binding?.find((each) => each.kind === 'context');
  const spread = source?.kind === 'context' ? source.spread : undefined;
  const given = spread === undefined ? undefined : passed[spread];
  if (given !== undefined) {
    return {
      kind: 'spread',
      value: given.kind === 'value' ? given.value : valueAt(builder, given.place),
    };
  }
  return { kind: 'provided', fields: providedFields(builder, site) };
}

/** The fields the functions around the call at `site` provide its callee's context (`contextFill`). */
function providedFields(builder: FlowBuilder, site: NodeOf<string>): ProvidedField[] {
  return [...builder.body.provisionsAt(site)].map(([name, holder]) => {
    const whole = builder.variable(holder);
    const of = builder.valueOf(whole).type ?? unreachable('A context is typed.');
    const field = builder.inputs.checker.fieldsOf(of)?.find((each) => each.name === name);
    const value = builder.temporary(site, field?.type);
    const step = { kind: 'field', of, name } as const;
    builder.emit({ op: 'read', site, into: value, from: whole, part: { kind: 'step', step } });
    return { name, value };
  });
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
 * each read of the type it has there as stored (places.ts).
 */
export function valueAt(builder: FlowBuilder, place: Place): ValueId {
  let value = place.root;
  if (builder.valueOf(value).kind === 'variable') {
    value = builder.read(place.root, place.name ?? place.site, builder.valueOf(place.root).type);
  }
  for (const { part, type } of place.path) {
    const read = builder.temporary(place.site, type);
    builder.emit({ op: 'read', site: place.site, into: read, from: value, part });
    value = read;
  }
  return value;
}

/**
 * Whether calling `callee`, a function value, may run an async function: its type gives a future
 * (flow-ir.ts `callValue`'s `async`).
 */
export function callsAsyncValue(builder: FlowBuilder, callee: ValueId): boolean {
  const { type } = builder.valueOf(callee);
  const own = type === undefined ? undefined : unfolded(type);
  return (
    own?.kind === 'function' &&
    wellKnownArguments(builder.inputs.checker, wellKnown.future, own.result) !== undefined
  );
}
