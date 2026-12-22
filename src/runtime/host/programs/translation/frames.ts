/**
 * A parked call of a snapshot in the running program (index.ts): the same function, its code
 * unchanged (`InstancePlan.unchanged`), standing at the same wait, each register it keeps by what
 * it holds there.
 *
 * A reference a register holds (§7.3) steps into its cell by position, so its path follows the
 * cell's value as the older program laid it out, each field found where it stands now: the frame
 * may be of code that never names the types it steps through, which can have changed though it
 * didn't.
 */

import type { Label } from '../../../../definition/operands.ts';
import type { ClosureTarget } from '../../../../definition/references.ts';
import { closureValue } from '../../../../definition/values/builders.ts';
import { closureOf } from '../../../../definition/values/kinds.ts';
import {
  type CompositeValue,
  childValues,
  type Value,
} from '../../../../definition/values/values.ts';
import { allOf } from '../../../../foundation/structures/stated-fields.ts';
import type { PersistedObject, PersistedRegister } from '../../instances/snapshot/format.ts';
import { Unmapped } from './unmapped.ts';
import type { ValueTranslation } from './values.ts';

/** A persisted object of one kind. */
export type ObjectOf<Kind extends PersistedObject['kind']> = Extract<
  PersistedObject,
  { readonly kind: Kind }
>;

type Execution = ObjectOf<'execution'>;

type Reference = Extract<
  NonNullable<PersistedRegister>,
  { readonly reference: unknown }
>['reference'];

/** `execution`, a call parked in the older program, in the running one. */
export function translatedExecution(values: ValueTranslation, execution: Execution): Execution {
  const { kind, id, disposed, future, registers, closure } = execution;
  const { given, awaiting, transients } = execution;
  const plan = values.instance({
    function: execution.function,
    dictionary: closureOf(values.whole(closure))?.dictionary,
  });
  values.object(future);
  if (plan === undefined) {
    return execution;
  }
  const parked = values.found(
    plan.unchanged
      ? values.plan.park(execution.function, execution.parkedAt, plan)
      : new Unmapped(`function ${plan.name} as it was, where the instance waits`),
  );
  if (parked === undefined) {
    return execution;
  }
  const register = (each: PersistedRegister) => translatedRegister(values, each);
  return allOf<Execution>({
    kind,
    id,
    disposed,
    future,
    function: plan.runs.function,
    parkedAt: parked.at as Label,
    registers: parked.keeps.map((from) => register(registers[from] ?? null)),
    closure: carriedClosure(values, closure, plan.runs),
    parked: execution.parked,
    given: given.map(register),
    awaiting: awaiting.map(values.value),
    transients: transients?.map(({ instance, key, cell }) =>
      allOf<NonNullable<Execution['transients']>[number]>({
        instance: values.reference(instance),
        key,
        cell: values.object(cell),
      }),
    ),
  });
}

/** The closure a frame running `runs` carries: its own, else one naming its dictionary, if any. */
function carriedClosure(
  values: ValueTranslation,
  closure: Value | undefined,
  { function: entry, dictionary }: ClosureTarget,
): Value | undefined {
  if (closure !== undefined) {
    return values.value(closure);
  }
  return dictionary === undefined ? undefined : closureValue(entry, [], 0, dictionary);
}

function translatedRegister(
  values: ValueTranslation,
  register: PersistedRegister,
): PersistedRegister {
  if (register === null) {
    return null;
  }
  if ('value' in register) {
    return { value: values.value(register.value) };
  }
  const { cell, path } = register.reference;
  values.object(cell);
  return { reference: { cell, path: translatedPath(values, cell, path) } };
}

/** `path`, into the older cell `id`, each field it steps into where it stands now. */
function translatedPath(
  values: ValueTranslation,
  id: number,
  path: Reference['path'],
): Reference['path'] {
  const cell = values.older.get(id);
  let within = cell?.kind === 'cell' ? values.whole(cell.value) : undefined;
  let shared = cell?.kind === 'cell' ? cell.shared : undefined;
  return path.map((step) => {
    const index = steppedInto(values, { within, shared }, step.index);
    within = within === undefined ? undefined : values.whole(childValues(within)[step.index]);
    shared = undefined;
    return { ...step, index };
  });
}

/** Where part `at` of the older composite `within`, a shared struct's if `shared`, stands now. */
function steppedInto(
  values: ValueTranslation,
  {
    within,
    shared,
  }: { readonly within: CompositeValue | undefined; readonly shared?: number | undefined },
  at: number,
): number {
  if (within?.kind !== 'struct' && within?.kind !== 'variant') {
    return at;
  }
  const row = within.kind === 'variant' ? within.variant : 0;
  const plan = values.found(values.plan.row(shared ?? within.type, row));
  const index = plan?.fields.findIndex((field) => field.kind === 'field' && field.from === at);
  if (index === -1) {
    values.missing.add(`the field of ${plan?.name ?? ''} a call holds a reference to`);
  }
  return index ?? at;
}
