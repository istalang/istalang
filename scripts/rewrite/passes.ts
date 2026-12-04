/**
 * Every pass the rewriter runs, by the name the command line gives it. A new pass is one entry.
 */

import type { Pass } from './pass.ts';
import { conditions, conditionsExact } from './passes/conditions/index.ts';
import { contexts } from './passes/contexts/index.ts';
import { hostFutures } from './passes/host-futures/index.ts';
import { importPaths } from './passes/import-paths/index.ts';
import { kindMarks } from './passes/kind-marks/index.ts';
import { kinds } from './passes/kinds/index.ts';

export const passes = {
  kinds,
  'kind-marks': kindMarks,
  contexts,
  'host-futures': hostFutures,
  'import-paths': importPaths,
  'conditions-exact': conditionsExact,
  conditions,
} satisfies Record<string, Pass>;

export type PassName = keyof typeof passes;

export function isPassName(name: string): name is PassName {
  return Object.hasOwn(passes, name);
}
