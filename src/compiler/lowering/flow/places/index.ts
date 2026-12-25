/**
 * Places (§7.3, §10.2; docs/arch/definition.md, "Places") as a flow names them (`Place`): a value
 * and the parts into it, which a `write` writes and a call passes by `&`. An `Array`'s or a `Map`'s
 * element is an `element` step by its key; any other container's the flow reads and writes back
 * through its accessors.
 *
 * - A Definition place is a root, how it is reached, and the steps into its value: a variable's
 *   register, the cell a captured or `&`-passed variable lives in, the cell behind a shared struct's
 *   handle (§5.4), or the place a `&` parameter refers to. A write is a `store`, in place where
 *   nothing else holds the values along it.
 * - A field a key of several names reaches is the one the key's value names: a switch on it, each
 *   case reaching its field and the steps past it, the value converted into that field's own type
 *   (`intoKeyedField`), as it is where an instantiation left the key one name.
 * - A place passed by `&` is a reference to it. One reaching through an element is lent (`lend`),
 *   its containers held until the call returns (`endLend`), since its container may move the slot
 *   (proposal 25B, rule 7). One a register roots, a temporary's, has its root moved into a cell of
 *   its own for the call and moved back once it returns: the cell is then its one holder, so the
 *   callee writes it in place (§7.2). One a switch reaches, or whose register only borrows its
 *   value, is copied into a cell of its own and written back once the call returns.
 * - A narrowed variable's place steps into the member its union holds; a member with one value, a
 *   literal or `none`, holds nothing there, so its place is a temporary of that value, which is all
 *   a write through it can write. Where several `any` members may hold it, the union's variant
 *   says which, so reaching it switches on that, as a key of several fields does.
 * - Appending an item to an array or a `Map` being built changes it in place where nothing else
 *   holds it (`append`, `appendEntry`).
 */

import type { Argument as DefinitionArgument } from '../../../../definition/instructions/calls.ts';
import type { Place as DefinitionPlace } from '../../../../definition/instructions/places.ts';
import type { Register } from '../../../../definition/operands.ts';
import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type {
  Argument,
  OperationOf,
  Part,
  Place,
  ValueId,
} from '../../../checker/surface/flow/flow-ir.ts';
import type { PartStep } from '../../../checker/surface/patterns/checked-steps.ts';
import type { Type } from '../../../checker/types/type/index.ts';
import { isLiteralOrNone, keyName } from '../../../checker/types/type/literals.ts';
import { tupleElements } from '../../../checker/types/type/tuples.ts';
import { keyedFieldType } from '../../../checker/types/type/type-rules.ts';
import { elementSlotOf, wellKnownArguments } from '../../../checker/types/type/well-known.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { referenceTo } from '../../calls/emit-call.ts';
import { heldSteps } from '../../values/members/held-steps.ts';
import { oneValueIn } from '../../values/members/index.ts';
import { concreteType } from '../variables.ts';
import type { FlowWriter } from '../writer.ts';
import {
  cellPlace,
  deeper,
  handlePlace,
  heldLocation,
  keyedLocation,
  type Located,
  loadAt,
  writeAt,
} from './locations.ts';
import { laidOutFieldOf } from './parts.ts';

/** Writes `value` at `place`, or appends it to the array or `Map` being built there. */
export function writePlace(writer: FlowWriter, operation: OperationOf<'write'>): void {
  const { place, value, site } = operation;
  const { span } = site;
  if (place.path.at(-1)?.part.kind === 'item') {
    appended(writer, place.root, writer.registerOf(value), span);
    return;
  }
  const root = writer.valueOf(place.root);
  const throughReference =
    writer.context.code.typeOf(writer.registerOf(place.root)).kind === 'reference';
  if (
    place.path.length === 0 &&
    root.kind === 'variable' &&
    !throughReference &&
    writer.keyed.get(value) === undefined
  ) {
    writer.define(place.root, writer.registerOf(value), span, operation);
    return;
  }
  // The checker typed the value as the place; a keyed one is written from its source, per field.
  const target = { location: locate(writer, place, span).location, type: writer.typeOf(value) };
  const source = writer.keyed.get(value);
  const from =
    source === undefined
      ? writer.typed(value)
      : { ...writer.typed(source.from), numeric: source.numeric };
  writeAt(writer, target, from, span);
}

/**
 * `item` appended to the array in `collection`, or, a key and value pair, to the `Map` there, in
 * place where nothing else holds it.
 */
function appended(writer: FlowWriter, root: ValueId, item: Register, span: AnchoredSpan): void {
  const { code, checker, tables } = writer.context;
  const collection = writer.registerOf(root);
  const type = writer.typeOf(root);
  const entries = wellKnownArguments(checker, wellKnown.map, type);
  if (entries === undefined) {
    code.emit({ kind: 'append', span, dst: collection, collection, item: code.take(item, span) });
  } else {
    const [keyType, valueType] = entries.map((each) => tables.types.reference(each));
    const key = code.copy(
      code.tupleItem(item, 0, keyType ?? unreachable('A key type.'), span),
      span,
    );
    const value = code.copy(
      code.tupleItem(item, 1, valueType ?? unreachable('A value type.'), span),
      span,
    );
    code.emit({ kind: 'appendEntry', span, dst: collection, collection, key, value });
  }
}

/**
 * The arguments `given` passes at `site`: a value as it is, and a place by `&` as a reference to it,
 * lent where it reaches through an element (proposal 25B, rule 7), the lend ended once the call
 * returns; and what ends those lends, the last first. A place a register roots has its root moved
 * into a cell for the call; one a switch reaches (a narrowed `any` member, a key of several names),
 * or whose register only borrows its value, is copied into a cell of its own and written back once
 * the call returns.
 */
export function passedArguments(
  writer: FlowWriter,
  given: readonly Argument[],
): { readonly arguments: readonly DefinitionArgument[]; readonly leave: () => void } {
  const leaves: (() => void)[] = [];
  const passed = given.map((argument): DefinitionArgument => {
    if (argument.kind === 'value') {
      return { kind: 'value', register: writer.registerOf(argument.value) };
    }
    // A lend panics, for a key no element stands at or a place moved under it, where it is written.
    const at = argument.place.site.span;
    const { register, leave } = referenceOf(writer, argument.place, at);
    leaves.push(leave);
    return { kind: 'value', register };
  });
  const leave = () => {
    for (const each of leaves.toReversed()) {
      each();
    }
  };
  return { arguments: passed, leave };
}

/** A reference to `place`, and what ends it once the call returns (`passedArguments`). */
function referenceOf(writer: FlowWriter, place: Place, span: AnchoredSpan): Reference {
  const { code, tables, checker } = writer.context;
  const { location, type } = locate(writer, place, span);
  const cellOf = (of: Type) => code.allocate(tables.types.reference(checker.cellOf(of)));
  const rooted = location.kind === 'place' ? location.place : undefined;
  if (rooted !== undefined && rooted.root.kind !== 'register') {
    return referenceInto(writer, rooted, type, span);
  }
  if (rooted !== undefined && !code.isBorrowed(rooted.root.register)) {
    // Moved, not copied: a copy would leave the register a second holder, which the callee's write
    // would copy the value for with no `clone` written (a map literal building a type of the
    // program's own). `newCell` moves its value in, and the load gives the register it back.
    const { register } = rooted.root;
    const cell = cellOf(writer.typeOf(place.root));
    code.emit({ kind: 'newCell', span, dst: cell, value: register });
    const root = { kind: 'cell', register: cell } as const;
    const inner = referenceInto(writer, { root, path: rooted.path }, type, span);
    return {
      register: inner.register,
      leave: () => {
        inner.leave();
        code.emit({ kind: 'load', span, dst: register, place: { root, path: [] } });
        code.letGo([cell], span);
      },
    };
  }
  // A place a switch reaches has no one root to move. Nor has a register borrowing its value one
  // to move out of (the ownership verifier refuses it); no place the flow writes is rooted at one
  // today, since a root is a variable's or a computed value's own register.
  const cell = cellOf(type);
  code.emit({ kind: 'newCell', span, dst: cell, value: loadAt(writer, location, type, span) });
  return {
    register: referenceTo(writer.context, cell, tables.types.reference(type), span),
    leave: () => {
      const copied = { register: loadAt(writer, cellPlace(cell), type, span), type };
      writeAt(writer, { location, type }, copied, span);
      code.letGo([cell], span);
    },
  };
}

/** A reference a call is passed, and what ends it once the call returns. */
interface Reference {
  readonly register: Register;
  readonly leave: () => void;
}

/** A reference to `place`, of a `type` value a cell or a reference roots: lent through an element. */
function referenceInto(
  writer: FlowWriter,
  place: DefinitionPlace,
  type: Type,
  span: AnchoredSpan,
): Reference {
  const { code, tables } = writer.context;
  const dst = code.borrow({ kind: 'reference', to: tables.types.reference(type) });
  if (place.path.some((step) => step.kind === 'element')) {
    code.emit({ kind: 'lend', span, into: dst, place });
    return { register: dst, leave: () => code.emit({ kind: 'endLend', span, reference: dst }) };
  }
  code.emit({ kind: 'reference', span, dst, place });
  return { register: dst, leave: () => undefined };
}

/**
 * What a place rooted at `value` is rooted at: the reference its register holds, the cell a captured
 * or `&`-passed variable lives in, or its register.
 */
export function rootKindOf(writer: FlowWriter, value: ValueId): DefinitionPlace['root']['kind'] {
  if (writer.context.code.typeOf(writer.registerOf(value)).kind === 'reference') {
    return 'reference';
  }
  const known = writer.valueOf(value);
  return known.kind === 'variable' && known.inCell ? 'cell' : 'register';
}

/** Locates `place`, entered at `span`: its root, then each part into it. */
function locate(writer: FlowWriter, { root, path }: Place, span: AnchoredSpan): Located {
  const register = writer.registerOf(root);
  const start: Located = {
    location: {
      kind: 'place',
      place: { root: { kind: rootKindOf(writer, root), register }, path: [] },
      behind: false,
    },
    type: writer.typeOf(root),
  };
  return path.reduce((located, { part }) => stepped(writer, located, part, span), start);
}

/** `located`, then `part` into it: the value behind its handle, a field, an element of a tuple. */
function stepped(
  writer: FlowWriter,
  { location, type }: Located,
  part: Part,
  span: AnchoredSpan,
): Located {
  const { checker } = writer.context;
  switch (part.kind) {
    case 'behind': {
      const handle =
        location.kind === 'place' &&
        location.place.path.length === 0 &&
        location.place.root.kind === 'register'
          ? location.place.root.register
          : loadAt(writer, location, type, span);
      return {
        location: handlePlace(handle),
        type:
          writer.context.tables.declared.sharedValueOf(type) ??
          unreachable('A handle holds no shape.'),
      };
    }
    case 'keyed': {
      const key = writer.typed(part.key);
      const name = keyName(key.type);
      return name === undefined
        ? {
            location: keyedLocation(writer, location, { on: type, key }, span),
            type: keyedFieldType(checker.typeRules, type, key.type),
          }
        : fieldOf(writer, { location, type }, name);
    }
    case 'step':
      return steppedInto(writer, { location, type }, part.step, span);
    case 'element':
      return {
        location: deeper(location, [{ kind: 'element', key: writer.registerOf(part.key) }]),
        type:
          elementSlotOf(checker, type, writer.typeOf(part.key)) ??
          unreachable('An element part steps into a slot of an Array or a Map.'),
      };
    default:
      return unreachable(`A place reaches a part '${part.kind}' into it.`);
  }
}

/** `located`, then `step` into it: an element of a tuple, a field, or a union's member. */
function steppedInto(
  writer: FlowWriter,
  located: Located,
  step: PartStep,
  span: AnchoredSpan,
): Located {
  const { location, type } = located;
  if (typeof step === 'number') {
    const element = tupleElements(type)?.[step] ?? unreachable(`No element ${step}.`);
    return { location: deeper(location, [{ kind: 'tuple', index: step }]), type: element };
  }
  switch (step.kind) {
    case 'field':
      return fieldOf(writer, located, step.name);
    case 'member': {
      // A narrowed variable changed where it is: into the member its storage holds.
      const member = concreteType(writer.context, step.member);
      if (isLiteralOrNone(member)) {
        const register = oneValueIn(writer.context, member, member, span);
        const place: DefinitionPlace = { root: { kind: 'register', register }, path: [] };
        return { location: { kind: 'place', place, behind: false }, type: member };
      }
      const held =
        heldSteps(writer.context, type, step.member) ??
        unreachable('A place steps into a value converted out of an `any` one.');
      return {
        location:
          held.kind === 'steps'
            ? deeper(location, held.steps)
            : heldLocation(location, { held, member: step.member }),
        type: step.member,
      };
    }
    default:
      return unreachable(`A place steps into a ${step.kind}.`);
  }
}

/** `located`, then its field `name`, where the field is laid out. */
function fieldOf(writer: FlowWriter, { location, type }: Located, name: string): Located {
  const { member, read } = laidOutFieldOf(writer, type, name);
  return { location: deeper(location, [{ kind: 'field', field: read.index }]), type: member.type };
}
