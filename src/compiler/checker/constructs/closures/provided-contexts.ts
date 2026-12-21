/**
 * What a function's context provides the calls written in it (§6.1, proposal 24): the fields of its
 * hidden `__context`, read from the variable binding holds it in
 * (binder/entities/implicit-parameters.ts `contextEntity`). A call takes each field its callee's
 * context names from the nearest function around it providing that name
 * (applying/context-provisions.ts).
 */

import { contextEntity } from '../../../binder/entities/implicit-parameters.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { ContextParameter } from '../../check.ts';
import type { ProvidedContext } from '../../contexts/body/function-frames.ts';

/** What a function in `module` taking the context parameter `hidden` provides, if any. */
export function providedBy(
  module: ModuleId,
  hidden: Pick<ContextParameter, 'node' | 'type'> | undefined,
): ProvidedContext | undefined {
  return hidden && { holder: contextEntity(module, hidden.node.function), type: hidden.type };
}
