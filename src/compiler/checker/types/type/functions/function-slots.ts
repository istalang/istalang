/**
 * A function type's children by role (parameter, rest, result, mark, send), in one order every
 * reader shares. Apart from ../form-variance.ts, which reads them by role: there they would make a
 * runtime cycle with `typeChildren`.
 */

import type { FunctionType, Type } from '../index.ts';
import { functionType } from './function-types.ts';
import type { Passing } from './passing.ts';

export type FunctionRole = 'parameter' | 'reference' | 'pack' | 'result' | 'mark' | 'send';

export interface FunctionSlots<Slot> {
  readonly parameters: readonly Slot[];
  readonly pack: Slot | undefined;
  readonly result: Slot;
  readonly qualifiers: readonly Slot[];
}

/**
 * Maps a function's children with their roles, grouped for relations that visit qualifiers first,
 * in `orderedSlots`' order; a parameter's child comes with how it is passed.
 */
export function functionSlots<Slot>(
  type: FunctionType,
  read: (role: FunctionRole, child: Type, passing?: Passing) => Slot,
): FunctionSlots<Slot> {
  return {
    parameters: type.parameters.map((slot) =>
      read(slot.passing.kind === 'reference' ? 'reference' : 'parameter', slot.type, slot.passing),
    ),
    pack: type.pack === undefined ? undefined : read('pack', type.pack),
    result: read('result', type.result),
    qualifiers: [read('mark', type.mark), read('send', type.send)],
  };
}

/** The same child order for identity, substitution and positional variance. */
export function orderedSlots<Slot>({
  parameters,
  pack,
  result,
  qualifiers,
}: FunctionSlots<Slot>): readonly Slot[] {
  return [...parameters, ...(pack === undefined ? [] : [pack]), result, ...qualifiers];
}

/**
 * `type` rebuilt with each child replaced by `next`'s, called in `orderedSlots`' order with the
 * child's role, so a walk rebuilding from `typeChildren` takes its children back in theirs.
 */
export function functionTypeMapped(
  type: FunctionType,
  next: (role: FunctionRole, child: Type) => Type,
): FunctionType {
  const slots = functionSlots(type, next);
  const [mark = type.mark, send = type.send] = slots.qualifiers;
  return functionType({
    ...type,
    parameters: type.parameters.map((parameter, index) => ({
      ...parameter,
      type: slots.parameters[index] ?? parameter.type,
    })),
    pack: slots.pack,
    result: slots.result,
    mark,
    send,
  });
}
