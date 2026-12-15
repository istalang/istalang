/**
 * A program's lowering with its interface described (`ista build --interface`, proposal 26 §7;
 * description.ts): lowering's one pass (lower.ts), the constants a build exports walked before the
 * starts are listed, so each function they hold is listed as a start whatever the build names; then
 * the interface described from what the pass listed and the externs the Definition holds; and the
 * build's own program writing every exported value's leaves (constant-leaves.ts), lowered apart, so
 * the module described holds none of it.
 */

import type { Definition } from '../../../../../definition/tables/index.ts';
import type { Checker } from '../../../../checker/check.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { type LoweringOptions, lowerProgram, lowerReached, tablesOf } from '../../../lower.ts';
import { startableOf } from '../starts.ts';
import { type ConstantLeaf, leavesIn } from './constant-export.ts';
import { listConstantLeaves } from './constant-leaves.ts';
import {
  type DescribedInterface,
  declarationLocation,
  describedInterface,
  exportedConstants,
} from './description.ts';

/** A program lowered with its interface described (`describeProgram`). */
export interface DescribedProgram {
  readonly definition: Definition;
  /** Those of the start names naming none. */
  readonly unnamed: readonly string[];
  /** Those of the constant names naming none. */
  readonly unnamedConstants: readonly string[];
  readonly described: DescribedInterface;
  /** The program writing the exported values' leaves, in `leaves`' order; none without leaves. */
  readonly leaves: ExportedLeaves | undefined;
}

/** The program writing exported values' leaves, the leaves in the order it writes them, and where it stands. */
interface ExportedLeaves {
  readonly definition: Definition;
  readonly leaves: readonly ConstantLeaf[];
  readonly location: string;
}

/** What a program's interface asks of it: its roots, and the constants exported. */
export interface DescribedRoots {
  readonly main: FunctionDeclaration | undefined;
  /** Every start when undefined. */
  readonly names: readonly string[] | undefined;
  /** By qualified name or name alone (`exportedConstants`). */
  readonly constants: readonly string[];
}

/**
 * The Definition `lowerStarts` gives, its interface described, with the top-level constants
 * `roots.constants` names exported: each function they hold is listed as a start.
 */
export function describeProgram(
  checker: Checker,
  roots: DescribedRoots,
  options: LoweringOptions = {},
): DescribedProgram {
  const lowered = lowerProgram(checker, roots, options, (pass) => {
    const exported = exportedConstants(pass, roots.constants);
    const starts = exported.functions.flatMap((target) => {
      const startable = startableOf(pass, target);
      return startable === undefined ? [] : [startable];
    });
    return { starts, prepared: { lowering: pass, exported } };
  });
  const { lowering, exported } = lowered.prepared;
  const described = describedInterface(lowering, {
    listed: lowered.listed,
    held: hostExternKeys(lowered.definition),
    exported,
  });
  const leaves = exportedJsonsOf(described).flatMap(leavesIn);
  const { anchor } = described;
  return {
    definition: lowered.definition,
    unnamed: lowered.unnamed,
    unnamedConstants: exported.unnamed,
    described,
    leaves:
      anchor === undefined || leaves.length === 0
        ? undefined
        : {
            definition: lowerConstantLeaves(checker, anchor, leaves, options),
            leaves,
            location: declarationLocation(lowering, anchor),
          },
  };
}

/** Every exported value's JSON of `described`: each constant's and its annotations', each extern's annotations'. */
function exportedJsonsOf(described: DescribedInterface) {
  return [
    ...described.constants.flatMap(({ json, annotations }) => [
      json,
      ...annotations.map((each) => each.json),
    ]),
    ...described.externs.flatMap(({ annotations }) => annotations.map((each) => each.json)),
  ];
}

/** The keys of the host externs `definition` holds. */
export function hostExternKeys(definition: Definition): ReadonlySet<string> {
  return new Set(
    definition.functions.flatMap((entry) =>
      entry.kind === 'extern' && entry.host !== undefined ? [entry.key] : [],
    ),
  );
}

/** The program giving `leaves` (constant-leaves.ts), standing at `anchor`. */
function lowerConstantLeaves(
  checker: Checker,
  anchor: NonNullable<DescribedInterface['anchor']>,
  leaves: readonly ConstantLeaf[],
  options: LoweringOptions,
): Definition {
  const tables = tablesOf(checker, false, options);
  listConstantLeaves({ checker, tables }, anchor, leaves);
  lowerReached(checker, tables);
  return tables.finish({ kind: 'program' });
}
