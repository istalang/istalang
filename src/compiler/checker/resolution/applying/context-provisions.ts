/**
 * How a call fills its callee's context (§6.1, proposal 24), the one rule every call that fills one
 * reads, a resolved call's and a value call's alike, once its binding says how:
 *
 * - **Of a struct a spread gives** (`Binding`'s context source): each field the field of its name,
 *   fitting its type, `none` where it lacks one its type admits (`unfilledFields`). A context a type
 *   parameter is takes a value of it, or of a struct spreading its fields (`Using<S>`).
 * - **Of what the functions around it provide:** each field from the nearest function providing its
 *   name, as any name resolves, nearest wins (contexts/body/function-frames.ts `nearestFrame`). The
 *   nearest provider of a name shadows every outer one: its value must fit the field's type,
 *   and is reported where it isn't, never looked for further out; a field nothing provides is
 *   `none` where its type admits it, and reported where it doesn't. `__caller` is the call's own
 *   to give (§6.1), so it is never looked for, and a context an instantiation decides, a type
 *   parameter's, names no field here: only a spread fills it.
 *
 * A nested function captures each context around it that may provide a call in it when the call is
 * checked (`captureProviders`), by the names its candidates' contexts read, as a variable it names
 * is captured where it reads it: what it captures is whole before it is recorded. A context still
 * being inferred then may provide any name, so it is captured too, beside the nearest known one.
 *
 * A call the language makes on its own (an ordering's `op_compare`, a `for`'s `iterate`, …) is filled
 * as a written call is (`fillCalleeContext`): its callee's clause is the same promise to its body.
 *
 * A function's provisional pass reads contexts as declared (contexts/body/context-records.ts): a
 * field nothing nearer provides is one its own open frame needs, recorded, never reported; a call
 * to a function whose context is still inferred is an edge, recorded with the names its nearer
 * frames provide, filled by nothing and capturing nothing, since only the final pass, reading it
 * solved, decides what fills it.
 */

import { callerParameter } from '../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { VariableEntity } from '../../../binder/entities/variables.ts';
import { calleeNameOf } from '../../../syntax/expressions/calls/readings.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { ContextEdge, FrameRecorder } from '../../contexts/body/context-records.ts';
import { nearestFrame, type ProvidedContext } from '../../contexts/body/function-frames.ts';
import { type ContextRecorder, readingOf } from '../../contexts/body/pass-records.ts';
import type { ContextNaming } from '../../diagnostics/closures.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { type Binding, contextSpreadOf } from '../../surface/calls/call-bindings.ts';
import { isCalling } from '../../surface/calls/call-sites.ts';
import { contextFieldsOf, unfilledFields } from '../../types/fitting/fit/conversions/contexts.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { substitute } from '../../types/parts/substitution.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';
import { errorType } from '../../types/type/primitives.ts';
import {
  knownTypeOf,
  type ReadContext,
  readContext,
} from '../choosing/binding/signature-contexts.ts';
import type { Application } from '../choosing/choice.ts';
import type { ChosenInstantiation } from '../chosen-instantiation.ts';

/** A chosen function's call: where it is, what it chose, and how its binding numbers arguments. */
interface CalleeCall extends Pick<ContextCall, 'site' | 'span'> {
  readonly application: Application;
  readonly instantiation: ChosenInstantiation;
  readonly argumentOf: (argument: number) => ContextArgument | undefined;
}

/** Fills the context of the function `call` chose, as its instantiation reads it (the banner). */
export function fillCalleeContext(context: BodyContext, call: CalleeCall): void {
  const { signature, binding } = call.application;
  // A call names its function as written: `s()` calls `op_call`, but reads as `s`.
  const written = isCalling(call.site) ? calleeNameOf(call.site)?.text : undefined;
  fillContext(context, {
    site: call.site,
    span: call.span,
    callee: `'${written ?? signature.declaration.name.text}'`,
    needed: calleeContextOf(context, call),
    through: 'direct',
    inferred: { callee: signature.declaration, substitution: call.instantiation.substitution },
    binding,
    argumentOf: call.argumentOf,
  });
}

/**
 * The context the function `call` chose takes, as its instantiation and the body's pass read it
 * (choosing/binding/signature-contexts.ts); none for none.
 */
export function calleeContextOf(
  context: BodyContext,
  { application, instantiation }: Pick<CalleeCall, 'application' | 'instantiation'>,
): ReadContext | undefined {
  const needed = readContext(application.signature.context, readingOf(context.provisional));
  return needed?.kind === 'inferred' || needed === undefined
    ? needed
    : {
        ...needed,
        type: substitute(needed.type, instantiation.substitution, context.checker.typeRules),
      };
}

/**
 * A call filling a context: the node its provisions are recorded under, the span reports name, how
 * they name its callee, whether it calls a function directly or through a value, the context it
 * takes, and the function it calls where that context is still inferred.
 */
interface ContextCall {
  readonly site: NodeOf<string>;
  readonly span: AnchoredSpan;
  readonly callee: string;
  /** A call through a value needs nothing of an open frame: inference follows direct calls. */
  readonly through: 'direct' | 'value';
  readonly needed: ReadContext | undefined;
  readonly inferred?: Pick<ContextEdge, 'callee' | 'substitution'> | undefined;
}

/**
 * Fills the context `needed` of `callee`, called at `site`, by `binding`: of the argument
 * `argumentOf` gives at the context's spread, else of what the functions around it provide (the
 * banner).
 */
export function fillContext(
  context: BodyContext,
  call: ContextCall & {
    readonly binding: Binding;
    readonly argumentOf: (argument: number) => ContextArgument | undefined;
  },
): void {
  const spread = contextSpreadOf(call.binding);
  const argument = spread === undefined ? undefined : call.argumentOf(spread);
  if (argument?.type === undefined) {
    provideContext(context, call);
  } else if (call.needed?.kind === 'inferred') {
    recordEdge(context, call, 'spread');
  } else if (call.needed !== undefined) {
    checkContextSpread(context, { site: argument.node, given: argument.type }, call.needed.type);
  }
}

/** An argument as a call passes it: what it is written as, and its type. */
interface ContextArgument {
  readonly node: NodeOf<string>;
  readonly type: Type | undefined;
}

/**
 * Captures, in the functions being checked, each context around a call that provides a field the
 * `contexts` of the call's candidates read (the banner).
 */
export function captureProviders(
  context: BodyContext,
  contexts: readonly (ReadContext | undefined)[],
): void {
  const names = new Set(
    contexts.flatMap((each) => contextFieldsOf(knownTypeOf(each))?.map(({ name }) => name) ?? []),
  );
  for (const holder of [...names].flatMap((name) => mayProvide(context, name))) {
    context.functions.noteUse(context, holder.name, holder);
  }
}

/**
 * The contexts around the call that may provide `name`: the nearest one known to, and each nearer
 * one a block's position is still inferring, which may provide it once solved (`provideContext`).
 * An open frame, which only a provisional pass has, provides by being needed, and a provisional
 * pass's captures are never read.
 */
function mayProvide(context: BodyContext, name: string): readonly VariableEntity[] {
  const holders: VariableEntity[] = [];
  for (const { provides } of context.functions.frames.toReversed()) {
    if (provides?.kind === 'known' && fieldOf(provides, name, (type) => type) !== undefined) {
      return [...holders, provides.holder];
    }
    if (provides?.kind === 'known' && context.scopes.heldOpen(provides.type)) {
      holders.push(provides.holder);
    }
  }
  return holders;
}

/** Reports the fields of `needed` the struct `given`, spread at `site`, doesn't fill. */
function checkContextSpread(
  context: BodyContext,
  { site, given }: { readonly site: NodeOf<string>; readonly given: Type },
  needed: Type,
): void {
  const { checker } = context;
  if (needed.kind !== 'anonymous') {
    // A type parameter's: a value of it, or a struct of no fields but those spread from it.
    const open = checker.openSpreadOf(given);
    const spread = open?.own.length === 0 ? open.spread : given;
    if (needed.kind !== 'error' && !sameNormalForm(spread, needed)) {
      context.report(
        checkerDiagnostics.contextSpreadMisfit(site.span, typeText(needed), undefined),
      );
    }
    return;
  }
  const fields = checker.fieldsOf(given) ?? [];
  const found = (name: string) => fields.find((field) => field.name === name)?.type;
  for (const field of unfilledFields(needed.fields, found, (type, wanted) =>
    fitsWithin(context, type, wanted),
  )) {
    const wanted = `${field.name}: ${typeText(field.type)}`;
    const foundType = found(field.name);
    context.report(
      checkerDiagnostics.contextSpreadMisfit(site.span, wanted, foundType && typeText(foundType)),
    );
  }
}

/**
 * Fills the context `needed` of `callee`, called at `site`, from the functions around it; where a
 * context around it is still being inferred, as a block's its call's type parameter is, once the
 * scope holding it, the current one or one around it, is solved, inside the functions it was
 * written in.
 */
function provideContext(context: BodyContext, call: ContextCall): void {
  const { frames } = context.functions;
  const around = frames.flatMap(({ provides }) =>
    provides?.kind === 'known' ? [provides.type] : [],
  );
  const deferred = context.scopes.whenHeldSolved(around, (solved) => {
    context.functions.within(frames, () => provideSolved(context, call, solved));
  });
  if (!deferred) {
    provideSolved(context, call, (type) => type);
  }
}

/** `provideContext`, each type around the call read as `solved` gives it. */
function provideSolved(
  context: BodyContext,
  call: ContextCall,
  solved: (type: Type) => Type,
): void {
  const { site, span, callee, needed, through } = call;
  if (needed?.kind === 'inferred') {
    recordEdge(context, call, solved);
    return;
  }
  const settled = needed === undefined ? undefined : solved(needed.type);
  if (settled?.kind === 'parameter') {
    context.report(checkerDiagnostics.contextOnlySpread(span, callee, typeText(settled)));
  }
  if (settled?.kind !== 'anonymous') {
    return;
  }
  const provided = new Map<string, Provision>();
  for (const field of settled.fields) {
    const nearest = nearestFrame(context.functions.frames, ({ provides }) =>
      provisionOf(provides, field, { solved, through }),
    );
    if (nearest?.found.kind === 'needed') {
      nearest.found.records.need({ name: field.name, type: field.type, origin: { span, callee } });
    } else if (nearest !== undefined) {
      provided.set(field.name, nearest.found);
    }
  }
  const unfilled = unfilledFields(
    settled.fields,
    (name) => provided.get(name)?.type,
    (type, wanted) => fitsWithin(context, type, wanted),
  );
  for (const field of unfilled) {
    const found = provided.get(field.name);
    const naming = contextNaming(settled, field.type);
    context.report(
      found === undefined
        ? checkerDiagnostics.contextUnprovided(span, callee, field.name, naming)
        : checkerDiagnostics.contextMistyped(
            span,
            callee,
            field.name,
            naming,
            contextNaming(found.whole, found.type),
          ),
    );
  }
  context.recordProvisions(
    site,
    new Map([...provided].map(([name, { holder }]) => [name, holder] as const)),
  );
}

/**
 * What `provides` gives the field `field` a call made `through` needs, read as `solved` gives it: a
 * provision of it; `needed`, with where it is recorded, where it is an open frame and the call
 * direct, which needs every field nothing nearer provides but `__caller`, the call's own; none
 * where it gives nothing.
 */
function provisionOf(
  provides: ProvidedContext | undefined,
  field: FieldMember,
  { solved, through }: { readonly solved: (type: Type) => Type } & Pick<ContextCall, 'through'>,
): Provision | Needed | undefined {
  if (provides?.kind === 'open') {
    return field.name === callerParameter || through === 'value'
      ? undefined
      : { kind: 'needed', records: provides.records };
  }
  const type = provides === undefined ? undefined : fieldOf(provides, field.name, solved);
  return provides === undefined || type === undefined
    ? undefined
    : { kind: 'provided', holder: provides.holder, type, whole: solved(provides.type) };
}

/**
 * Records the call `call`, to a function whose context is inferred, as an edge of the nearest open
 * frame around it (the banner): one spreading a struct as the context, or one filled by the frames
 * nearer than that one, with the names they provide, read as `solved` gives them. The body's own
 * records take it where no frame around it is open, its own function's context written, which
 * solving never reads.
 */
function recordEdge(
  context: BodyContext,
  call: ContextCall,
  filled: 'spread' | ((type: Type) => Type),
): void {
  const { span, callee, inferred } = call;
  const { callee: declaration, substitution } =
    inferred ?? unreachable('A call to an inferred context names its function.');
  const { frames } = context.functions;
  const open = frames.findLastIndex(({ provides }) => provides?.kind === 'open');
  const provided =
    filled === 'spread'
      ? []
      : frames
          .slice(open + 1)
          .flatMap(({ provides }) =>
            provides?.kind === 'known' ? (contextFieldsOf(filled(provides.type)) ?? []) : [],
          );
  const around = frames[open]?.provides;
  const records = around?.kind === 'open' ? around.records : provisionalRecords(context);
  records.edge({
    callee: declaration,
    substitution,
    provided: new Set(provided.map(({ name }) => name)),
    spreads: filled === 'spread',
    origin: { span, callee },
  });
}

/** The records of the provisional pass checking the body, the only one reading an open context. */
function provisionalRecords(context: BodyContext): ContextRecorder {
  return context.provisional ?? unreachable('Only a provisional pass reads a context as declared.');
}

/** A field an open frame needs, and where that frame records it. */
interface Needed {
  readonly kind: 'needed';
  readonly records: FrameRecorder;
}

/** A field provided to a call: its holder, its type, and the whole context it is a field of. */
interface Provision {
  readonly kind: 'provided';
  readonly holder: VariableEntity;
  readonly type: Type;
  readonly whole: Type;
}

/**
 * How a report names the context `whole` where it reads a field of type `field`: by the shape its
 * clause was written as, else by that field's type.
 */
function contextNaming(whole: Type, field: Type): ContextNaming {
  return whole.alias?.kind === 'shape'
    ? { kind: 'shape', shape: typeText(whole) }
    : { kind: 'field', type: typeText(field) };
}

/**
 * The type of the field `name` of the context `provides`, read as `solved` gives it; none for
 * `__caller`, a hidden entry, which never provides (§6.1). A context of the error type, reported
 * where it was made, provides any, so no call reports it again.
 */
function fieldOf(
  provides: Extract<ProvidedContext, { readonly kind: 'known' }>,
  name: string,
  solved: (type: Type) => Type,
): Type | undefined {
  if (name === callerParameter) {
    return undefined;
  }
  const type = solved(provides.type);
  if (type.kind === 'error') {
    return errorType;
  }
  return type.kind === 'anonymous'
    ? type.fields.find((field: FieldMember) => field.name === name)?.type
    : undefined;
}

/**
 * Whether a value of `found` fits `wanted`, as a context's field takes it: by the fit any value
 * takes, conversions included, as a function value's and a witness's context fit, since lowering
 * converts the provided value by that fit.
 */
function fitsWithin(context: BodyContext, found: Type, wanted: Type): boolean {
  return context.checker.fitOf(found, wanted) !== undefined;
}
