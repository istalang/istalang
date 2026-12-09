/**
 * A Definition built for release (`ista build --release`, §17.3): what only traces, waypoints'
 * locations and messages read is dropped, function names and spans, instructions' spans and
 * modules' line starts, and so are the function keys, which nothing reads at run time
 * (docs/arch/definition.md, "Names"). Each is absent, never emptied, so a reader tells a build that
 * kept none from one that kept an empty one; what the run reads is untouched, so the release build
 * runs as the debug one does, but its traces are empty (§12).
 */

import type { FunctionDefinition } from '../../definition/tables/functions.ts';
import type { Definition } from '../../definition/tables/index.ts';

/** `definition` without what a release build drops. */
export function releaseDefinition(definition: Definition): Definition {
  const { functionKeys: _keys, ...kept } = definition;
  return {
    ...kept,
    modules: definition.modules.map(({ id }) => ({ id })),
    functions: definition.functions.map(withoutSource),
  };
}

/** `entry` without its name and spans. */
function withoutSource(entry: FunctionDefinition): FunctionDefinition {
  const { name: _name, span: _span, ...kept } = entry;
  return kept.kind === 'code'
    ? {
        ...kept,
        instructions: kept.instructions.map(({ span: _at, ...instruction }) => instruction),
      }
    : kept;
}
