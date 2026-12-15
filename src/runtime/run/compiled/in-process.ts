/**
 * A program compiled in the process that runs it, as a host deploying a Definition and the test
 * runner do: emitted (codegen/emit.ts) and made a function with `new Function`, which a built
 * module, bringing its code, never needs, so the runtime library a browser loads reaches no
 * codegen (live/program.ts).
 */

import { type Emitting, emitProgram } from '../../../codegen/emit.ts';
import type { Definition } from '../../../definition/tables/index.ts';
import type { CompiledProgram, Instantiator } from './instantiation.ts';

/** The code of `definition`, its functions emitted as `emitting` says (`emitProgram`). */
export function compiledInProcess(
  definition: Definition,
  emitting: Emitting = {},
): CompiledProgram {
  const { body, debug } = emitProgram(definition, emitting);
  return { instantiate: new Function('rt', body) as Instantiator, debug };
}
