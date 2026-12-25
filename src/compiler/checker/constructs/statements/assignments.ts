/**
 * Assignments (§7.1, §10.2, §4.5).
 *
 * - A target is a place, or a tuple or struct literal of targets that takes the value apart, by the
 *   walk a declaration's targets take (constructs/patterns/walk/index.ts); several targets are a
 *   tuple of them. Taking a value apart checks the value on its own first, then fits each part to
 *   the place it goes to.
 * - In a struct target, the shorthand `first` assigns the variable `first`, and a struct with one
 *   field takes a positional target, as a literal takes a positional value (§5.2).
 * - Only a `let` is reassigned. A parameter is the function's own copy (§7.2), so it may be too;
 *   a `const`, and a binding a pattern or loop introduces, never is. Changing part of a variable is
 *   the rule of places (resolution/calls/places.ts).
 * - A compound assignment `x += y` is `x = x + y` (§10.2): the operator's function is resolved for
 *   the place's type and recorded on the assignment, and its result must fit the place.
 * - A value written to an optional place is wrapped into it (§4.2), whether the whole value, a part
 *   of it or an operator's result, so each part records its own fit. A place a key that may name
 *   several fields reads takes a value fitting each of them (§10.2), which converts into whichever
 *   the key names once its fields are concrete: its part records that, not one conversion
 *   (`intoKeyedField`), since an instantiation may leave the key one name or several.
 * - `*x = v` writes the value behind the handle `x` whole (§10.2;
 *   constructs/expressions/access/dereference.ts), as its one part.
 * - `_` as a target holds the value without a name, so it records no part to write (§7.1).
 * - Taking a value apart writes each place once: no target is another's place, or a part of it,
 *   so the order the parts are written in never decides a value (§4.5).
 * - What lowering needs is recorded: each place written, with its part of the value and its fit.
 * - What a value teaches its place (proposal 19, Rules 2 and 3; §11.3) has two rules, an entry
 *   each, so no caller reaches narrowing without choosing one: `teachAssigned` widens, for an
 *   assignment and a declaration with a type written; `teachAsRead` keeps the value as read, for
 *   a declaration without one, whose declared type is that value's widened already.
 */

import type { Expression } from '../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../syntax/expressions/index.ts';
import {
  type CompoundAssignment,
  compoundOperator,
} from '../../../syntax/expressions/operators/assignments.ts';
import type { Assignment } from '../../../syntax/statements/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { Known, Variants } from '../../contexts/narrowing-facts.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import {
  type AssignedPlace,
  checkAssignedPlace,
  immutableKind,
  severalKeyedFields,
} from '../../resolution/calls/places.ts';
import { checkExplicitDiscard } from '../../rules/disposal/must-use.ts';
import type { AssignedPart } from '../../surface/body/checked-fit.ts';
import { variantOfName } from '../../surface/fields/named-variants.ts';
import type { FieldStep } from '../../surface/patterns/checked-steps.ts';
import { membersHolding } from '../../types/algebra/index.ts';
import { isBelow } from '../../types/algebra/questions.ts';
import { isExact } from '../../types/fitting/fit/index.ts';
import type { TypedProducer } from '../../types/fitting/producer.ts';
import { widened } from '../../types/parts/widening.ts';
import type { Type } from '../../types/type/index.ts';
import { errorType } from '../../types/type/primitives.ts';
import { binaryApplied, resolveOperator } from '../expressions/operators/operator-calls.ts';
import { stoppedOperation } from '../expressions/stopped-operations.ts';
import type { ValuePart } from '../patterns/walk/taking/parts.ts';
import { type Take, takenWhole } from '../patterns/walk/taking/takes.ts';
import { type Taking, takeApart, takeTargets } from '../patterns/walk/taking/taking.ts';
import { assignedValue, type PreparedTarget, preparedTargets } from './assignment-destinations.ts';
import { checkDistinctPlaces } from './distinct-places.ts';
import { partPlace, writeByCall } from './undecided-elements.ts';

/** How a place's part of an assigned value converts to fit it. */
type AssignedFits = AssignedPart['fits'];

export function checkAssignment(context: BodyContext, node: Assignment): void {
  const [only, ...more] = node.targets;
  if (only === undefined) {
    return;
  }
  if (more.length === 0 && node.operator !== '=') {
    checkCompound(context, node, only, node.operator);
    return;
  }
  const targets = preparedTargets(node, (target) => {
    const place = assignedPlace(context, target);
    return place.kind === 'undecided'
      ? place
      : { kind: 'place', type: place.type, keyedFields: severalKeyedFields(context, target) };
  });
  const [single] = targets;
  if (more.length === 0 && single?.kind === 'undecided') {
    writeByCall(context, node, single);
    return;
  }
  const type = assignedValue(context, node.value, targets);
  const whole = { type, path: [] };
  const assigning = assigningIn(context, node);
  takeTargets(assigning, targets, whole, node.span);
  checkDistinctPlaces(context, assigning.parts);
  recordWritten(context, node, assigning.parts);
  // A value assigned whole to one target holds the variants the value written does.
  const variants = more.length === 0 ? variantsHeldBy(context, node.value) : undefined;
  for (const part of assigning.parts) {
    const value = { type: part.type, variants: part.target === only ? variants : undefined };
    teachAssigned(context, part.target, value, part.place);
  }
}

/**
 * The variants of an enum the value `from` holds (proposal 19, Rule 3): those its read was
 * recorded to hold (a copy), or the one a variant's constructor builds, called or named alone.
 */
export function variantsHeldBy(context: BodyContext, from: Expression): Variants | undefined {
  const read = context.narrowing.variantsOf(from);
  const scope = { checker: context.checker, module: context.module, body: context };
  const built = read === undefined ? variantOfName(scope, unparenthesized(from)) : undefined;
  return read ?? (built === undefined ? undefined : new Set([built.variant.name.text]));
}

/**
 * Notes what assigning `value` to `target`, of type `place`, teaches: of the members of `place` it
 * may land in, its type widened as a `let` holds a value where `place` holds that widening, else
 * its type as read (D16: `let x: "a" | "b" = "a"` reads as `"a"`, `let y: Int? = one` as an `Int`
 * for `one: 1`), and the variant of an enum it holds.
 */
export function teachAssigned(
  context: BodyContext,
  target: Expression,
  value: Known,
  place: Type,
): void {
  const { typeRules } = context.checker;
  const wide = widened(value.type, 'kept', typeRules);
  const held = isBelow(wide, place, typeRules).kind === 'yes' ? wide : value.type;
  teach(context, target, { ...value, type: membersHolding(place, held, typeRules) }, place);
}

/**
 * Notes that `target`, a declaration's name with no type written, of type `place`, starts holding
 * `value` as read: literal types and function qualifiers kept, which its widened `place` drops.
 */
export function teachAsRead(
  context: BodyContext,
  target: Expression,
  value: Known,
  place: Type,
): void {
  teach(context, target, value, place);
}

/**
 * Notes that `target`, of type `place`, holds `value` from here on. A type a local's uses still
 * decide is known only once the scope settles, after what follows is checked, so it teaches
 * nothing: the place reads as declared.
 */
function teach(context: BodyContext, target: Expression, value: Known, place: Type): void {
  const settled = context.scopes.holds(value.type) ? { type: place } : value;
  context.narrowing.assigned(target, settled, place);
}

/** `x op= v`: one place, read and written. */
function checkCompound(
  context: BodyContext,
  node: Assignment,
  target: Expression,
  operator: CompoundAssignment,
): void {
  const assigned = assignedPlace(context, target);
  // What a compound assignment reads is written as it reads, so nothing is left to its value.
  const place = assigned.kind === 'typed' ? assigned.type : errorType;
  const operands = [
    { node: target, type: compoundOperand(context, target, place) },
    { node: node.value, type: context.expression(node.value) },
  ];
  const result =
    stoppedOperation(context, node, operands) ??
    resolveOperator(context, {
      site: node,
      operator: binaryApplied(compoundOperator(operator)),
      operands,
    });
  const at = node.value.span;
  recordWritten(context, node, [
    {
      target,
      path: [],
      type: result,
      place,
      at,
      keyedFields: severalKeyedFields(context, target),
      source: undefined,
    },
  ]);
  teachAssigned(context, target, { type: result }, place);
}

/**
 * The type `target`, a compound assignment's place of type `place`, is read with: a variable
 * narrowing narrowed as it reads where it stands (proposal 19, Rule 2), written back to its place.
 */
function compoundOperand(context: BodyContext, target: Expression, place: Type): Type {
  return place.kind !== 'error' && context.narrowing.knows(target)
    ? context.expression(target)
    : place;
}

/**
 * A value of `type` written to `place`, the type of `target`, as an assignment reports it at `at`.
 */
interface Written {
  readonly source: Expression | undefined;
  readonly keyedFields: readonly Type[] | undefined;
  readonly type: Type;
  readonly place: Type;
  readonly at: AnchoredSpan;
}

/** A part of an assigned value as taken apart: a place's with what it writes, before it is fitted. */
type WrittenPart = Omit<AssignedPart, 'fits'> & Written;

/**
 * Records `node`'s parts, each place's with how its value fits it: at once, or, where a local's uses
 * still decide either type, once they have, the value bounding the local now as a value flowing in
 * (proposal 21, Rule 3), so a later write may still widen it, as the same `op_setIndex` call does.
 */
function recordWritten(
  context: BodyContext,
  node: Assignment,
  parts: readonly WrittenPart[],
): void {
  const record = (solved: (type: Type) => Type) =>
    context.variables.recordAssigned(
      node,
      parts.map((part) => fittedPart(context, part, solved)),
    );
  for (const part of parts) {
    context.locals.writtenInto(part.type, part.place, part.target);
  }
  context.locals.settledFor(
    parts.flatMap(({ type, place }) => [type, place]),
    record,
  );
}

/** `part` with its types as `solved` gives them, a place's fitted to it. */
function fittedPart(
  context: BodyContext,
  part: WrittenPart,
  solved: (type: Type) => Type,
): AssignedPart {
  const { at, place, keyedFields, source, ...written } = part;
  const type = solved(part.type);
  const producer = context.checker.producerOf(context.module, source, type);
  const fits = writtenFits(context, part.target, {
    producer,
    place: solved(place),
    at,
    keyedFields: keyedFields?.map(solved),
  });
  return { ...written, type, fits };
}

/**
 * How a value written to `target` fits it: as its place's type says, or, where a key that may name
 * several fields reads it, fitting each of their types, then converted into whichever the key names
 * as the instantiation makes it concrete.
 */
function writtenFits(
  context: BodyContext,
  target: Expression,
  {
    producer,
    place,
    at,
    keyedFields,
  }: Omit<Written, 'type' | 'source'> & { readonly producer: TypedProducer },
): AssignedFits {
  /** The conversion into a place of type `into`, where the value fits it and isn't it already. */
  const converted = (into: Type) => {
    const step = context.fitWritten(producer, into, target, at);
    return step === 'misfit' || isExact(step.fit) ? [] : [step];
  };
  return keyedFields === undefined
    ? converted(place)
    : { kind: 'intoKeyedField', numeric: producer.numeric, fields: keyedFields.flatMap(converted) };
}

/**
 * Taking an assigned value apart (constructs/patterns/walk/taking/taking.ts): where the places
 * written are collected. Its parts are tuple positions and struct fields, since an assignment's
 * targets read no array's items.
 */
/** A step an assignment's part is reached by: a tuple position or a struct's field. */
type AssignedStep = number | FieldStep;

interface Assigning extends Taking<PreparedTarget, AssignedStep> {
  readonly parts: WrittenPart[];
  readonly valueSpan: AnchoredSpan;
}

function assigningIn(context: BodyContext, node: Assignment): Assigning {
  const assigning: Assigning = {
    context,
    report: (diagnostic) => context.report(diagnostic),
    site: node,
    parts: [],
    valueSpan: node.value.span,
    take: (target, part) => assignPart(assigning, target, part),
  };
  return assigning;
}

/**
 * A part of the assigned value going to `target`: taken apart further when it destructures, else
 * written to the place it names, which takes any value of its type (`recordWritten` fits it).
 */
function assignPart(
  assigning: Assigning,
  target: PreparedTarget,
  part: ValuePart<AssignedStep>,
): Take {
  switch (target.kind) {
    case 'destructuring':
      // A target always matches, so it takes all of the part it takes apart.
      takeApart(assigning, target.destructuring, part);
      return takenWhole(part);
    case 'unnamed':
      checkExplicitDiscard(assigning.context, target.node, part.type);
      return takenWhole(part);
    case 'undecided':
    case 'place': {
      const at = part.path.length === 0 ? assigning.valueSpan : target.node.span;
      assigning.parts.push({
        target: target.node,
        path: part.path,
        type: part.type,
        place:
          target.kind === 'place'
            ? target.type
            : partPlace(assigning.context, target.element, {
                type: part.type,
                node: target.source,
                at,
              }),
        keyedFields: target.kind === 'place' ? target.keyedFields : undefined,
        source: target.source,
        at,
      });
      return takenWhole(part);
    }
    default: {
      const unhandled: never = target;
      return unhandled;
    }
  }
}

/**
 * The place `target` names, after checking that it may change. A variable as a whole
 * is reassigned; a part of one changes by the rule of places. A target that is no place at all
 * was reported by the parser.
 */
function assignedPlace(context: BodyContext, written: Expression): AssignedPlace {
  const target = unparenthesized(written);
  if (target.kind !== 'Identifier') {
    const place = checkAssignedPlace(context, target);
    // A part narrowing narrowed is written whole, as declared, as a variable is (proposal 19).
    const declared = context.narrowing.narrowedFrom(target);
    return place.kind === 'undecided' || place.type.kind === 'error' || declared === undefined
      ? place
      : { kind: 'typed', type: declared };
  }
  const entity = context.useEntity(target);
  if (entity === undefined) {
    return { kind: 'typed', type: errorType };
  }
  if (entity.kind !== 'variable') {
    context.report(checkerDiagnostics.notAssignable(target.span));
    return { kind: 'typed', type: errorType };
  }
  if (!context.variables.isChangeable(entity)) {
    context.report(
      checkerDiagnostics.constReassigned(target.span, target.text, immutableKind(entity.owner)),
    );
    return { kind: 'typed', type: errorType };
  }
  context.variables.noteChanged(entity);
  return { kind: 'typed', type: context.variables.typeOf(entity) };
}
