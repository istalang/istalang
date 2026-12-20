/**
 * What a function's context provides the calls written in it (§6.1, proposal 24): the fields of its
 * hidden `__context`, read from the variable the parser named it by (implicit-contexts.ts), or a
 * block's, which binding made. A call takes each field its callee's context names from the nearest
 * function around it providing that name (applying/context-provisions.ts).
 */

import type { ModuleId } from '../../../program/module-ids.ts';
import type { NestedParameter } from '../../check.ts';
import type { ProvidedContext } from '../../contexts/body/function-frames.ts';
import type { CheckerContext } from '../../contexts/context.ts';

/** What a function taking `parameters` in `module` provides: its hidden one, if any. */
export function providedBy(
  { bindings }: Pick<CheckerContext, 'bindings'>,
  module: ModuleId,
  parameters: readonly Pick<NestedParameter, 'node' | 'type' | 'hidden'>[],
): ProvidedContext | undefined {
  const hidden = parameters.find((parameter) => parameter.hidden);
  const name = hidden?.node.name;
  const holder = name === undefined ? undefined : bindings.entityOf(module, name);
  return hidden === undefined || holder?.kind !== 'variable'
    ? undefined
    : { holder, type: hidden.type };
}
