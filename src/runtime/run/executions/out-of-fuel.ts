/**
 * The panic of a step over its budget (§14, fuel.ts): a panic as any other, a class of its own only
 * so a run's end says it ran out of fuel (`RunFailure`'s `outOfFuel`) without reading its message.
 */

import { outOfFuelMessage } from '../../../foundation/language/failure-messages.ts';
import { Panic } from '../../natives/panic.ts';

export class OutOfFuel extends Panic {
  constructor() {
    super(outOfFuelMessage);
  }
}
