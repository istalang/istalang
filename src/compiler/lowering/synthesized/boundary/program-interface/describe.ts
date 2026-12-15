/**
 * A program's lowering with its interface described (`ista build --interface`, proposal 26 §7;
 * synthesized/boundary/program-interface/description.ts): the lowering of ../../../lower.ts, the
 * constants a build exports walked for their JSON before the starts are listed, so each function
 * they hold is listed as a start whatever the build names; and the build's own program writing
 * their leaves (synthesized/boundary/program-interface/constant-leaves.ts), lowered apart, so the
 * module described holds none of it.
 */

import type { Definition } from '../../../../../definition/tables/index.ts';
import type { Checker } from '../../../../checker/check.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { ConstantDeclaration } from '../../../../syntax/declarations/index.ts';
import type { Lowering } from '../../../context.ts';
import type { LoweringChecker } from '../../../declared-types.ts';
import { type LoweringOptions, lowerProgram, lowerReached, tablesOf } from '../../../lower.ts';
import { declaredNameOf, qualifiedNameOf } from '../../../tables/keys/names.ts';
import { startableOf } from '../starts.ts';
import { type ConstantExport, constantExportOf, type LeavesAnchor } from './constant-export.ts';
import { listConstantLeaves } from './constant-leaves.ts';
import {
  type DescribedConstant,
  type DescribedExtern,
  type DescribedInterface,
  Description,
} from './description.ts';

/** A program lowered with its interface described (`describeProgram`). */
export interface DescribedProgram {
  readonly definition: Definition;
  /** Those of the start names naming none. */
  readonly unnamed: readonly string[];
  /** Those of the constant names naming none. */
  readonly unnamedConstants: readonly string[];
  readonly described: DescribedInterface;
  /** The program writing the exported values' leaves; none without leaves. */
  readonly leaves: ExportedLeaves | undefined;
}

/** The program writing exported values' leaves, and how many it gives. */
export interface ExportedLeaves {
  readonly definition: Definition;
  readonly count: number;
}

/** What a program's interface asks of it: its roots, and the constants exported. */
export interface DescribedRoots {
  readonly main: FunctionDeclaration | undefined;
  /** Every start when undefined. */
  readonly names: readonly string[] | undefined;
  /** By qualified name or name alone (`exportedConstants`). */
  readonly constants: readonly string[];
}

/** What describing a program keeps of its lowering, made before its starts are listed. */
interface Prepared {
  readonly description: Description;
  readonly exported: ConstantExport;
  readonly constants: readonly DescribedConstant[];
  readonly externs: readonly DescribedExtern[];
  readonly unnamedConstants: readonly string[];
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
  const lowered = lowerProgram(checker, roots, options, (lowering) =>
    prepared(lowering, roots.constants),
  );
  const { description, exported, constants, externs, unnamedConstants } = lowered.prepared;
  const { anchor, leaves } = exported;
  return {
    definition: lowered.definition,
    unnamed: lowered.unnamed,
    unnamedConstants,
    described: {
      starts: description.starts(lowered.listed),
      externs,
      constants,
      types: description.types(),
      problems: description.problems,
    },
    leaves:
      anchor === undefined || leaves.length === 0
        ? undefined
        : {
            definition: lowerConstantLeaves(checker, anchor, leaves, options),
            count: leaves.length,
          },
  };
}

/** What describing makes of `lowering` before its starts are listed, and the starts it adds. */
function prepared(lowering: Lowering, names: readonly string[]) {
  const exported = constantExportOf(lowering);
  const description = new Description(lowering, exported);
  const found = exportedConstants(lowering.checker, names);
  const constants = found.map(({ declaration }) => description.constant(declaration));
  const externs = description.externs();
  const starts = description.functions.flatMap((target) => {
    const startable = startableOf(lowering, target);
    return startable === undefined ? [] : [startable];
  });
  const unnamedConstants = names.filter((name) => !found.some((each) => each.name === name));
  return {
    starts,
    prepared: { description, exported, constants, externs, unnamedConstants } satisfies Prepared,
  };
}

/** The program giving `leaves` (constant-leaves.ts), standing at `anchor`. */
function lowerConstantLeaves(
  checker: Checker,
  anchor: LeavesAnchor,
  leaves: ConstantExport['leaves'],
  options: LoweringOptions,
): Definition {
  const tables = tablesOf(checker, false, options);
  listConstantLeaves({ checker, tables }, anchor, leaves);
  lowerReached(checker, tables);
  return tables.finish({ kind: 'program' });
}

/**
 * The top-level constants of the program's own modules `names` names, as a person names one: by
 * its qualified name, or its name alone; each with the name that found it.
 */
function exportedConstants(
  checker: LoweringChecker,
  names: readonly string[],
): readonly { readonly name: string; readonly declaration: ConstantDeclaration }[] {
  const declared = [...checker.program.modules].flatMap(([, module]) =>
    module.isStd === true
      ? []
      : module.tree.root.items.flatMap((item) =>
          item.kind === 'VariableDeclaration' ? [item] : [],
        ),
  );
  return names.flatMap((name) =>
    declared
      .filter(
        (declaration) =>
          name === qualifiedNameOf(checker, declaration) ||
          name === declaredNameOf(checker, declaration).name,
      )
      .map((declaration) => ({ name, declaration })),
  );
}
