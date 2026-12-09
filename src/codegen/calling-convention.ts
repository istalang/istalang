/**
 * The calling convention (ir-first design, decision 3), its one home: which entries take the shape
 * of a frame record the run keeps, `f<i>(frame)`, and which are plain functions,
 * `f<i>(...parameters, closure)`, nesting on the JS stack. The entry's shape reads it (entry.ts), and
 * the code states each plain entry's arity to the run (`plainArityOf`), which reflects on no
 * function. Whether a call starts an execution is the IR's `startsExecution`, which compiled code's
 * calls read and the run tables keep as an entry's frame. Every entry that starts an execution runs
 * on frames, since its execution parks.
 */

import { readsDictionary } from '../definition/tables/extern-signature.ts';
import {
  type CodeFunction,
  type FunctionDefinition,
  startsExecution,
} from '../definition/tables/functions.ts';

/** Whether `entry` is written over a frame record the run keeps, not as a plain function. */
export function runsOnFrames(entry: CodeFunction): boolean {
  return startsExecution(entry);
}

/**
 * How many arguments `entry` takes where it is a plain function, its closure aside, which a call
 * passing exactly that many runs at once; -1 for any other entry. An extern its instances share is
 * one, as it reads its instance from the closure.
 */
export function plainArityOf(entry: FunctionDefinition): number {
  const plain = entry.kind === 'code' ? !runsOnFrames(entry) : readsDictionary(entry);
  return plain ? entry.parameters.length : -1;
}

/**
 * The most arguments a call through a function value passes as they are, through the run's
 * `callValue<n>` for its count (runtime/run/compiled/closure-calls.ts); more go in an array
 * (`callValue`).
 */
export const directCallArities = 3;

/** The run's helper for a call through a function value of `count` arguments, passed as they are. */
export function closureCallHelper(count: number): string {
  return `callValue${count}`;
}
