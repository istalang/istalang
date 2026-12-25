/**
 * Which module may import which (§13.1, §18), as a question: the binder reports a refusal, an
 * editor offers only paths that pass, and a report advising an import asks before naming one. A
 * rule stated only where it is reported gets written again by whoever needs to ask it.
 */

import type { ModuleId } from './module-ids.ts';
import { inOnePackage, isInternalModule, isTestModule } from './modules.ts';
import type { Program } from './program.ts';

/**
 * Why `reader` may not import `imported` (§13.1, §18), the one rule the binder reports, an editor
 * offers paths by and a report advising an import asks: a module internal to another package; or
 * `testing` or a test module, to a module that is no test. Undefined where it may.
 */
export function importRefusal(
  program: Program,
  reader: ModuleId,
  imported: ModuleId,
): 'internal' | 'forTests' | undefined {
  if (isInternalModule(imported) && !inOnePackage(reader, imported)) {
    return 'internal';
  }
  const forTests = imported === program.roles.testing || isTestModule(program, imported);
  return forTests && !isTestModule(program, reader) ? 'forTests' : undefined;
}
