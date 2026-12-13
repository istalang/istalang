/**
 * Every pass the rewriter runs, by the name the command line gives it. A new pass is one entry.
 */

import type { Pass } from './pass.ts';
import { clones } from './passes/clones/index.ts';
import { contexts } from './passes/contexts/index.ts';
import { importPaths } from './passes/import-paths/index.ts';
import { marksAsSets } from './passes/marks-as-sets/index.ts';
import { parameterWords } from './passes/parameter-words/index.ts';

export const passes = {
  'marks-as-sets': marksAsSets,
  contexts,
  'import-paths': importPaths,
  'parameter-words': parameterWords,
  clones,
} satisfies Record<string, Pass>;

export type PassName = keyof typeof passes;

export function isPassName(name: string): name is PassName {
  return Object.hasOwn(passes, name);
}
