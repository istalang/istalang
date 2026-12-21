/**
 * Call patterns (§11.3): `Ok(v)`, `Rejected(by: "legal")`, `Group(title, ...children)`. The variant
 * is tested first, as a struct pattern naming it is; then the arguments bind to its fields as a
 * call's bind to its constructor's parameters (resolution/choosing/binding/binding.ts), so a value
 * is taken apart as it was built: by position in declared order, then by name, a spread starting
 * the rest field. Each argument's field is recorded, by its name or as itself (`fieldGivenBy`), for
 * tools to read what it gives.
 *
 * - Only a variant is taken apart as a call: one naming anything else is reported before anything
 *   else is asked of it, in a target too, and then takes anything (`refusedCall`,
 *   walk/outcomes/refusals.ts). A variant named before braces, `case Rejected{by}`, is the call
 *   pattern misspelled: refused here (`refusedBraces`), its items still taken.
 * - One with nothing in its parentheses is warned of where it says no more than its name, a variant
 *   without fields, or less than it seems to, one whose fields all have defaults or are a rest,
 *   which `V(...)` matches whatever they hold.
 * - A field a call may leave out, one with a default or the rest, may be left out, and a last
 *   `...` leaves every field no argument gives: such a field matches any value. Any other must be
 *   given, as a call must give it.
 * - The arguments a call's rest field would collect match its items as an array pattern's do, its
 *   length included (arrays.ts), the call pattern standing as their site, and a last `...` leaves
 *   the items past them too; a lone spread takes the rest field whole, with nothing to test.
 * - Arguments that can't all bind are reported once. Each still takes the field it names or stands
 *   at where it can (`argumentsReach`, surface/fields/struct-items.ts), so its field is recorded
 *   and its names bind at the field's type, else at the error type; the pattern then covers its
 *   variant whatever its fields hold, as a struct pattern naming a field its variant lacks does, so
 *   nothing more is reported around it.
 */

import type { Diagnostic } from '../../../../../../foundation/diagnostics/diagnostic.ts';
import { unreachable } from '../../../../../../foundation/structures/unreachable.ts';
import type { Entity } from '../../../../../binder/entities/index.ts';
import type { VariantNaming } from '../../../../../binder/entities/types.ts';
import { hasDefault, isRestField } from '../../../../../syntax/declarations/fields.ts';
import type { Pattern, PatternPart } from '../../../../../syntax/patterns/index.ts';
import type {
  NamedPatternArgument,
  StructPattern,
  VariantCallPattern,
} from '../../../../../syntax/patterns/structs.ts';
import { lastName } from '../../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../../syntax/tree/positions.ts';
import type { NamedType } from '../../../../../syntax/types/index.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import {
  type BindingFailure,
  type BoundSlot,
  bindArguments,
  isBinding,
} from '../../../../resolution/choosing/binding/binding.ts';
import { argumentsOf, type Binding } from '../../../../surface/calls/call-bindings.ts';
import { declaredPositionOf } from '../../../../surface/declared/checked-layout.ts';
import {
  argumentsReach,
  type BoundPatternArgument,
  callPatternArguments,
} from '../../../../surface/fields/struct-items.ts';
import type { FieldMember, Type } from '../../../../types/type/index.ts';
import { errorType } from '../../../../types/type/primitives.ts';
import { anyShape, guardShape, type Shape } from '../../exhaustiveness/shape-forms.ts';
import { bindAt, type Refused, type Refusing } from '../outcomes/refusals.ts';
import type { PatternHead } from '../taking/covers.ts';
import { ownTypeOf, type ValuePart } from '../taking/parts.ts';
import { byHead, type KindTake, type Take, takenWhole } from '../taking/takes.ts';
import { constructed, type ItemTaking } from '../taking/taking.ts';
import type { ArrayItems } from './arrays.ts';
import { takeArray } from './arrays.ts';
import type { VariantPart } from './named-variants.ts';
import { namedVariant } from './named-variants.ts';

/**
 * A struct pattern naming a variant, `case Rejected{by}`, which only its call pattern takes apart.
 */
interface VariantBraced {
  readonly node: StructPattern;
  readonly type: NamedType;
  readonly named: VariantNaming;
  /** The variant's name, as the refusal writes it. */
  readonly name: string;
}

/** `node` when it is a struct pattern naming a variant (§11.3); undefined for any other. */
function variantBraced(
  named: Entity | undefined,
  node: Pattern | PatternPart,
): VariantBraced | undefined {
  if (node.kind !== 'StructPattern' || node.type === undefined) {
    return undefined;
  }
  const head = lastName(node.type.path);
  return named?.kind === 'variant' || named?.kind === 'variants'
    ? { node, type: node.type, named, name: head.text }
    : undefined;
}

/**
 * A variant named before braces, `case Rejected{by}`, refused where it is matched (../index.ts,
 * §11.3): its items are taken over the error type, so their names bind and what they compare with
 * is checked. Against its own enum it still tests its variant, covering it when its items only
 * bind, as the call pattern it stands for would, so nothing more is reported of its `match`;
 * against anything else it covers nothing.
 */
function takeVariantBraces(walk: ItemTaking, braced: VariantBraced, part: ValuePart): Shape {
  const { node } = braced;
  const errorPart = { type: errorType, path: part.path };
  for (const item of [...node.fields, ...(node.rest === undefined ? [] : [node.rest])]) {
    walk.take(item, errorPart);
  }
  const variant = declaresVariant(part.type, braced)
    ? namedVariant(walk, braced.type, braced.named, part)
    : undefined;
  if (variant === undefined) {
    return guardShape;
  }
  walk.found.push(variant.test);
  const bindsOnly =
    node.rest === undefined && node.fields.every(({ kind }) => kind === 'BindFieldPattern');
  return bindsOnly
    ? constructed(
        variant.key,
        variant.fields.map(() => anyShape),
      )
    : guardShape;
}

/** Whether `type` is an enum's that declares the variant `braced` names. */
function declaresVariant(type: Type, { named, name }: VariantBraced): boolean {
  if (type.kind !== 'nominal' || type.entity.declaration.kind !== 'EnumDeclaration') {
    return false;
  }
  const { declaration } = type.entity;
  return named.kind === 'variant'
    ? named.enum === declaration
    : declaration.variants.some(
        (variant) => variant.kind === 'Variant' && variant.name.text === name,
      );
}

/** A call pattern as its arguments bind: the pattern, what binds, and the fields as slots. */
interface BoundCall {
  readonly node: VariantCallPattern;
  readonly given: readonly BoundPatternArgument[];
  readonly slots: readonly BoundSlot[];
  /** Whether a last `...` leaves what no argument gives. */
  readonly leavesOthers: boolean;
}

/**
 * `node`, naming a variant, over `part`: its variant's test, then each field against the argument
 * bound to it.
 */
export function takeVariantCall(
  walk: ItemTaking,
  node: VariantCallPattern,
  part: ValuePart,
  naming: Entity | undefined,
): KindTake {
  if (naming?.kind !== 'variant' && naming?.kind !== 'variants') {
    return unreachable('A call pattern naming no variant is refused before it is taken.');
  }
  const { given, refused } = callPatternArguments(node.arguments);
  const variant = namedVariant(walk, node.callee, naming, part);
  for (const argument of variant === undefined ? [...given, ...refused] : refused) {
    walk.take(argument, { type: errorType, path: part.path });
  }
  if (variant === undefined) {
    return byHead(() => anyShape);
  }
  walk.context.patterns.recordFields(node, variant.declared);
  walk.found.push(variant.test);
  const leavesOthers = node.arguments.some(({ kind }) => kind === 'OtherFieldsPattern');
  // Past an argument the parser refused, no field is missing: it may have meant to give it.
  const slots = variant.declared.map((field) => slotOf(field, leavesOthers || refused.length > 0));
  if (node.arguments.length === 0) {
    warnEmpty(walk, node, slots);
  }
  const call: BoundCall = { node, given, slots, leavesOthers };
  const binding = bindArguments({ slots, takesContext: false }, given.map(boundArgument));
  if (!isBinding(binding)) {
    walk.report(failureReport(call, variant, binding));
    takeReached(walk, call, variant, part);
    const shaped = () =>
      constructed(
        variant.key,
        variant.fields.map(() => anyShape),
      );
    return byHead(shaped);
  }
  // Bound by position as declared, taken in the order the variant lays its fields out.
  const parts = variant.fields.map((field) => {
    const taken = fieldPart(part, { variant, field });
    const source = binding[declaredPositionOf(variant, field.name)];
    const take = takeField(walk, { call, field, source }, taken);
    return { own: ownTypeOf(taken), take };
  });
  return byHead((rows) => constructed(variant.key, rows), parts);
}

/**
 * Warns of a call pattern with nothing in its parentheses that says no more than its name, or less
 * than it seems to (§11.3): `case Expired()`, a variant without fields and no type arguments, is
 * `case Expired`, as its call is; `case List()`, whose fields a call may all leave out, matches
 * every `List`, not only the one its defaults build, which `List(...)` says.
 */
function warnEmpty(walk: ItemTaking, node: VariantCallPattern, slots: readonly BoundSlot[]): void {
  const { text } = lastName(node.callee.path);
  if (slots.length === 0) {
    if (node.callee.typeArguments.length === 0) {
      walk.report(checkerDiagnostics.fieldlessCalled(node.span, text));
    }
  } else if (slots.every((slot) => slot.hasDefault || slot.rest !== undefined)) {
    walk.report(checkerDiagnostics.defaultsCallPattern(node.span, text));
  }
}

/** The parameter a field is to a call pattern's arguments: one it may leave out, if `leaves`. */
function slotOf(field: FieldMember, leaves: boolean): BoundSlot {
  const declared = field.declared?.node;
  const isRest = declared !== undefined && isRestField(declared);
  return {
    name: field.name,
    hasDefault: leaves || (declared !== undefined && hasDefault(declared)),
    rest: isRest ? { kind: 'array' } : undefined,
  };
}

function boundArgument(argument: BoundPatternArgument) {
  return {
    name: argument.kind === 'NamedPatternArgument' ? argument.name.text : undefined,
    isSpread: argument.kind === 'RestPattern',
  };
}

/** The part of a value of `part` holding `variant` its field `field` holds, at its laid-out index. */
function fieldPart(
  part: ValuePart,
  { variant, field }: { readonly variant: VariantPart; readonly field: FieldMember },
): ValuePart {
  const index = variant.fields.indexOf(field);
  return {
    type: field.type,
    path: [
      ...part.path,
      { kind: 'variantField', variant: variant.key, name: field.name, index, type: field.type },
    ],
  };
}

/** A field of a call pattern's variant, and what its arguments give it. */
interface TakenField {
  readonly call: BoundCall;
  readonly field: FieldMember;
  readonly source: Binding[number] | undefined;
}

/** The field `taken` names over `part`: its argument, the rest's items, or all of it when left. */
function takeField(walk: ItemTaking, { call, field, source }: TakenField, part: ValuePart): Take {
  switch (source?.kind) {
    case 'argument': {
      const argument = call.given[source.index];
      if (argument === undefined) {
        return takenWhole(part);
      }
      recordGiven(walk, argument, field);
      return walk.take(argument, part);
    }
    case 'rest': {
      const elements = argumentsOf(source.items).flatMap((index) => {
        const item = call.given[index];
        return item === undefined || item.kind === 'NamedPatternArgument' ? [] : [item];
      });
      for (const item of elements) {
        recordGiven(walk, item, field);
      }
      const items = { site: call.node, elements, isOpen: call.leavesOthers };
      return takeRestItems(walk, items, part);
    }
    default:
      return takenWhole(part);
  }
}

/**
 * The rest field of `part` against the arguments it collects, `items` at their call pattern: all
 * of it for none, a lone spread taking it whole, else its items as an array pattern's.
 */
function takeRestItems(walk: ItemTaking, items: ArrayItems, part: ValuePart): Take {
  const [only] = items.elements;
  if (only === undefined) {
    return takenWhole(part);
  }
  if (items.elements.length === 1 && only.kind === 'RestPattern') {
    return walk.take(only, part);
  }
  return takeArray(walk, items, part);
}

/**
 * Each argument of `call`, which can't all bind, over the field it reaches (`argumentsReach`,
 * surface/fields/struct-items.ts), its field recorded; one reaching none over the error type.
 */
function takeReached(
  walk: ItemTaking,
  call: BoundCall,
  variant: VariantPart,
  part: ValuePart,
): void {
  const reached = argumentsReach(variant.declared, call.given);
  for (const [index, argument] of call.given.entries()) {
    const fieldReached = reached[index];
    const field = fieldReached === undefined ? undefined : variant.declared[fieldReached.index];
    if (field !== undefined) {
      recordGiven(walk, argument, field);
    }
    // An item of the rest field is matched by no array test here: its names take the error type.
    if (fieldReached === undefined || fieldReached.isItem || field === undefined) {
      walk.take(argument, { type: errorType, path: part.path });
    } else {
      walk.take(argument, fieldPart(part, { variant, field }));
    }
  }
}

/** Records the field `argument` gives: by its name, or as itself, written by position (§11.3). */
function recordGiven(walk: ItemTaking, argument: BoundPatternArgument, field: FieldMember): void {
  walk.context.recordField(
    argument.kind === 'NamedPatternArgument' ? argument.name : argument,
    field,
  );
}

/** The report saying why `call`'s arguments can't bind to `variant`'s fields. */
function failureReport(
  { node, given, slots }: BoundCall,
  variant: VariantPart,
  failure: BindingFailure,
): Diagnostic<AnchoredSpan> {
  const written = node.callee.path.map((name) => name.text).join('.');
  const positional = given.filter((argument) => argument.kind !== 'NamedPatternArgument');
  // The last argument naming the field: the one a field given before it is given twice by.
  const namedAt = (field: string) =>
    given.findLast(
      (argument): argument is NamedPatternArgument =>
        argument.kind === 'NamedPatternArgument' && argument.name.text === field,
    )?.name.span ?? node.span;
  switch (failure.kind) {
    case 'arity': {
      const extra = positional[failure.maximum];
      if (extra !== undefined) {
        return checkerDiagnostics.callPatternArity(
          extra.span,
          written,
          failure.maximum,
          positional.length,
        );
      }
      const byPosition = given.findIndex(({ kind }) => kind === 'RestPattern');
      const fixedGiven = byPosition === -1 ? positional.length : byPosition;
      const missing = slots.findIndex(
        (slot, index) => index >= fixedGiven && !slot.hasDefault && slot.rest === undefined,
      );
      return checkerDiagnostics.callPatternMissing(
        node.span,
        written,
        variant.declared[missing]?.name ?? '',
      );
    }
    case 'missing':
      return checkerDiagnostics.callPatternMissing(node.span, written, failure.name);
    case 'unnamed':
      return checkerDiagnostics.unknownField(namedAt(failure.name), written, failure.name);
    case 'twice':
      return checkerDiagnostics.callPatternTwice(namedAt(failure.name), failure.name);
    case 'spread': {
      const spread = given.find((argument) => argument.kind === 'RestPattern');
      return checkerDiagnostics.callPatternSpread(spread?.span ?? node.span, written);
    }
    case 'packNamed':
      return unreachable('A variant has no pack to name.');
    case 'takesNoTrailing':
      return unreachable('A call pattern gives no trailing lambda.');
    default: {
      const unhandled: never = failure;
      return unhandled;
    }
  }
}

/**
 * `head`'s node, braces after a variant's name, reported (§11.3), nothing selected of its part
 * first; undefined for any other pattern. A target's binds at the error type (`bindAt`,
 * ../outcomes/refusals.ts).
 */
export function refusedBraces(
  walk: Refusing,
  { node, name }: PatternHead,
  part: ValuePart,
): Refused | undefined {
  const braced = variantBraced(name?.binding?.entity, node);
  if (braced === undefined) {
    return undefined;
  }
  walk.report(checkerDiagnostics.variantInBracesPattern(node.span, braced.name));
  if (!walk.refutable) {
    bindAt(walk, node, part, errorType);
    return { shape: anyShape, part };
  }
  return { shape: takeVariantBraces(walk, braced, part), part };
}
