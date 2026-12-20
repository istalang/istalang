/**
 * Where a call takes its callee's context from (§6.1, proposal 24): each field the callee's context
 * names, by name, from the nearest function around the call providing that name, as any name
 * resolves, nearest wins (contexts/body/function-frames.ts `nearestFrame`). One rule for every
 * call that fills a context: a resolved call, and a value call.
 *
 * - The nearest provider of a name shadows every outer one: its value must be within the field's
 *   type, and is reported where it isn't, never looked for further out.
 * - A field nothing provides is `none` where its type admits it, and reported where it doesn't.
 * - `__caller` is the call's own to give (§6.1), so it is never looked for.
 * - The provider's context is captured as any variable a nested function reads is.
 * - A context an instantiation decides, a type parameter's, names no field here: only a spread
 *   fills it (constructs/expressions/calls/context-spreads.ts), and a call without one is reported.
 */

import { callerParameter } from '../../../../foundation/language/well-known/index.ts';
import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { nearestFrame, type ProvidedContext } from '../../contexts/body/function-frames.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { admitsNone } from '../../types/algebra/index.ts';
import { isBelow } from '../../types/algebra/questions.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';

/** What filling a call's context reads: where it is, how reports name its callee, what it takes. */
interface ContextCall {
  readonly site: NodeOf<string>;
  readonly callee: string;
  readonly needed: Type | undefined;
}

/**
 * Fills the context `needed` of `callee`, called at `site`, from the functions around it; once the
 * current scope settles where a context around it is still being inferred, as a block's its call's
 * type parameter is, inside the functions it was written in.
 */
export function provideContext(context: BodyContext, call: ContextCall): void {
  const { frames } = context.functions;
  const open = frames.some(
    ({ provides }) => provides !== undefined && context.scopes.holds(provides.type),
  );
  if (!open) {
    provideSolved(context, call, (type) => type);
    return;
  }
  context.scopes.whenSolved((solved) => {
    context.functions.within(frames, () => provideSolved(context, call, solved));
  });
}

/** `provideContext`, each type around the call read as `solved` gives it. */
function provideSolved(
  context: BodyContext,
  { site, callee, needed }: ContextCall,
  solved: (type: Type) => Type,
): void {
  const settled = needed === undefined ? undefined : solved(needed);
  if (settled?.kind === 'parameter') {
    context.report(checkerDiagnostics.contextOnlySpread(site.span, callee, typeText(settled)));
  }
  if (settled?.kind !== 'anonymous') {
    return;
  }
  const provisions = new Map<string, VariableEntity>();
  for (const field of settled.fields.filter(({ name }) => name !== callerParameter)) {
    const holder = providerOf(context, { site, callee, field, solved });
    if (holder !== undefined) {
      context.functions.noteUse(context, holder.name, holder);
      provisions.set(field.name, holder);
    }
  }
  context.recordProvisions(site, provisions);
}

/**
 * The field `name` of the context `provides`, its type read as `solved` gives it; none for
 * `__caller`, a hidden entry, which never provides (§6.1).
 */
function providedField(
  provides: ProvidedContext,
  name: string,
  solved: (type: Type) => Type,
): FieldMember | undefined {
  if (name === callerParameter) {
    return undefined;
  }
  const type = solved(provides.type);
  return type.kind === 'anonymous' ? type.fields.find((field) => field.name === name) : undefined;
}

/** The variable holding the context that provides `field` at `site`, reporting a mistake. */
function providerOf(
  context: BodyContext,
  {
    site,
    callee,
    field,
    solved,
  }: Omit<ContextCall, 'needed'> & {
    readonly field: FieldMember;
    readonly solved: (type: Type) => Type;
  },
): VariableEntity | undefined {
  const rules = context.checker.typeRules;
  const nearest = nearestFrame(context.functions.frames, ({ provides }) => {
    const provided =
      provides === undefined ? undefined : providedField(provides, field.name, solved);
    return provides === undefined || provided === undefined
      ? undefined
      : { holder: provides.holder, type: provided.type };
  });
  if (nearest === undefined) {
    if (admitsNone(field.type, rules).kind !== 'yes') {
      const type = typeText(field.type);
      context.report(checkerDiagnostics.contextUnprovided(site.span, callee, field.name, type));
    }
    return undefined;
  }
  const { holder, type } = nearest.found;
  if (isBelow(type, field.type, rules).kind === 'no') {
    const [expected, found] = [typeText(field.type), typeText(type)];
    context.report(
      checkerDiagnostics.contextMistyped(site.span, callee, field.name, expected, found),
    );
  }
  return holder;
}
