/**
 * The runtime module's functions lowering treats specially (`runtimeFunctions`), resolved once per
 * checker and recognized by declaration, never by spelling: reaching `delegate` adds the job
 * server, and a call of `keyOf` lists the function it names as a start (flow/key-of-starts.ts). A
 * program that imports no runtime module has none of them.
 */

import {
  runtimeFunctions,
  runtimeModule,
} from '../../../foundation/language/well-known/runtime.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { stdModuleId } from '../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { LoweringChecker } from '../declared-types.ts';

/** Each runtime function lowering knows, by its role. */
export type RuntimeFunctions = {
  readonly [Role in keyof typeof runtimeFunctions]: FunctionDeclaration;
};

const resolved = new WeakMap<LoweringChecker, RuntimeFunctions | undefined>();

/** The runtime functions of `checker`'s program; none where it has no runtime module. */
export function runtimeFunctionsOf(checker: LoweringChecker): RuntimeFunctions | undefined {
  return memo(resolved, checker, () => {
    const runtime = stdModuleId(runtimeModule);
    if (!checker.program.modules.has(runtime)) {
      return;
    }
    const declared = (name: string): FunctionDeclaration =>
      checker.topLevelFunctions(runtime, name)[0] ??
      unreachable(`The runtime module declares no '${name}'.`);
    return {
      delegate: declared(runtimeFunctions.delegate),
      jobServer: declared(runtimeFunctions.jobServer),
      keyOf: declared(runtimeFunctions.keyOf),
    };
  });
}
