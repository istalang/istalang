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
 */

import { callerParameter } from '../../../../foundation/language/well-known/index.ts';
import type { VariableEntity } from '../../../binder/entities/variables.ts';
import { calleeNameOf } from '../../../syntax/expressions/calls/readings.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { nearestFrame, type ProvidedContext } from '../../contexts/body/function-frames.ts';
import type { ContextNaming } from '../../diagnostics/closures.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { type Binding, contextSpreadOf } from '../../surface/calls/call-bindings.ts';
import { isCalling } from '../../surface/calls/call-sites.ts';
import { contextFieldsOf, unfilledFields } from '../../types/fitting/fit/conversions/contexts.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { substitute } from '../../types/parts/substitution.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';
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
    binding,
    argumentOf: call.argumentOf,
  });
}

/** The context the function `call` chose takes, as its instantiation reads it; none for none. */
export function calleeContextOf(
  context: BodyContext,
  { application, instantiation }: Pick<CalleeCall, 'application' | 'instantiation'>,
): Type | undefined {
  const needed = application.signature.context;
  return needed && substitute(needed, instantiation.substitution, context.checker.typeRules);
}

/**
 * A call filling a context: the node its provisions are recorded under, the span reports name, how
 * they name its callee, and the context it takes.
 */
interface ContextCall {
  readonly site: NodeOf<string>;
  readonly span: AnchoredSpan;
  readonly callee: string;
  readonly needed: Type | undefined;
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
  } else if (call.needed !== undefined) {
    checkContextSpread(context, { site: argument.node, given: argument.type }, call.needed);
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
  contexts: readonly (Type | undefined)[],
): void {
  const names = new Set(
    contexts.flatMap((each) => contextFieldsOf(each)?.map(({ name }) => name) ?? []),
  );
  for (const holder of [...names].flatMap((name) => mayProvide(context, name))) {
    context.functions.noteUse(context, holder.name, holder);
  }
}

/**
 * The contexts around the call that may provide `name`: the nearest one known to, and each nearer
 * one still being inferred, which may provide it once solved (`provideContext`).
 */
function mayProvide(context: BodyContext, name: string): readonly VariableEntity[] {
  const holders: VariableEntity[] = [];
  for (const { provides } of context.functions.frames.toReversed()) {
    if (provides !== undefined && fieldOf(provides, name, (type) => type) !== undefined) {
      return [...holders, provides.holder];
    }
    if (provides !== undefined && context.scopes.heldOpen(provides.type)) {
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
  const around = frames.flatMap(({ provides }) => (provides === undefined ? [] : [provides.type]));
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
  { site, span, callee, needed }: ContextCall,
  solved: (type: Type) => Type,
): void {
  const settled = needed === undefined ? undefined : solved(needed);
  if (settled?.kind === 'parameter') {
    context.report(checkerDiagnostics.contextOnlySpread(span, callee, typeText(settled)));
  }
  if (settled?.kind !== 'anonymous') {
    return;
  }
  const provided = new Map<string, Provision>();
  for (const field of settled.fields) {
    const nearest = nearestFrame(context.functions.frames, ({ provides }) => {
      const type = provides === undefined ? undefined : fieldOf(provides, field.name, solved);
      return provides === undefined || type === undefined
        ? undefined
        : { holder: provides.holder, type, whole: solved(provides.type) };
    });
    if (nearest !== undefined) {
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

/** A field provided to a call: its holder, its type, and the whole context it is a field of. */
interface Provision {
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
 * `__caller`, a hidden entry, which never provides (§6.1).
 */
function fieldOf(
  provides: ProvidedContext,
  name: string,
  solved: (type: Type) => Type,
): Type | undefined {
  if (name === callerParameter) {
    return undefined;
  }
  const type = solved(provides.type);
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
