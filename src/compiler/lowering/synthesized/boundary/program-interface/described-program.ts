/**
 * A build describing its interface (`ista build --interface`, proposal 26 §7): the constants it
 * exports walked before the starts are listed, so each function they hold is listed as a start
 * whatever the build names; then the interface described (synthesized/boundary/program-interface/);
 * and the build's side program writing every exported value's leaves, lowered apart
 * (synthesized/side-programs/side-lowering.ts), so the module described holds none of it.
 */

import { heldHostExterns } from '../../../../../definition/analysis/host-externs.ts';
import type { ProgramInterface } from '../../../../../definition/formats/interface.ts';
import type { SideProgram } from '../../../../../definition/run/side-programs.ts';
import type { Definition } from '../../../../../definition/tables/index.ts';
import type { Checker } from '../../../../checker/check.ts';
import { type LoweringOptions, lowerProgram, type ProgramRoots } from '../../../lower.ts';
import { lowerSideProgram } from '../../side-programs/side-lowering.ts';
import type { StartClash, UnnamedStart } from '../starts/start-names.ts';
import { startableOf } from '../starts/starts.ts';
import { assembledInterface, type InterfaceOutcome } from './assemble.ts';
import { leavesIn } from './constant-export.ts';
import { leavesRequest } from './constant-leaves.ts';
import { describedInterface, exportedConstants, exportedJsonsOf } from './description.ts';
import { declarationLocation } from './locations.ts';

/** What a program's interface asks of it: its roots, and the constants exported by name. */
export interface DescribedRoots extends ProgramRoots {
  /** By qualified name or name alone (`exportedConstants`). */
  readonly constants: readonly string[];
}

/** A program lowered with its interface still to describe (`describeProgram`). */
export interface DescribedProgram {
  readonly definition: Definition;
  /** Those of the start names naming none. */
  readonly unnamed: readonly UnnamedStart[];
  readonly clashes: readonly StartClash[];
  /** Those of the constant names naming none. */
  readonly unnamedConstants: readonly string[];
  /**
   * The interface of the module `optimized` is, the optimized `definition`, whose host externs it
   * lists: the one input every extern listed and every start's reach reads.
   */
  readonly describedAt: (optimized: Definition) => DescribedModule;
}

/** A module's interface: the build's side program writing its exported values' leaves, then the interface. */
export interface DescribedModule {
  /** The side program writing the leaves, and where it stands; none without leaves. */
  readonly leaves: { readonly program: SideProgram; readonly location: string } | undefined;
  /** The interface, given what only the build has: its packages and each leaf's JSON text. */
  readonly interfaceOf: (built: {
    readonly packages: ProgramInterface['packages'];
    readonly written: readonly string[] | undefined;
  }) => InterfaceOutcome;
}

/**
 * The Definition `lowerStarts` gives, with the top-level constants `roots.constants` names
 * exported: each function they hold is listed as a start; its interface described once the module
 * is optimized.
 */
export function describeProgram(
  checker: Checker,
  roots: DescribedRoots,
  options: LoweringOptions = {},
): DescribedProgram {
  const lowered = lowerProgram(checker, roots, options, (pass) => {
    const exported = exportedConstants(pass, roots.constants, options.used);
    const starts = exported.functions.flatMap((target) => {
      const startable = startableOf(pass, target);
      return startable === undefined ? [] : [startable];
    });
    return { starts, prepared: { lowering: pass, exported } };
  });
  const { lowering, exported } = lowered.prepared;
  const describedAt = (optimized: Definition): DescribedModule => {
    const held = heldHostExterns(optimized);
    const described = describedInterface(lowering, { listed: lowered.listed, held, exported });
    const leaves = exportedJsonsOf(described).flatMap(leavesIn);
    const { anchor } = described;
    return {
      leaves:
        anchor === undefined || leaves.length === 0
          ? undefined
          : {
              program: lowerSideProgram(
                checker,
                (apart) => leavesRequest(apart, anchor, leaves),
                options,
              ).program,
              location: declarationLocation(lowering, anchor),
            },
      interfaceOf: (built) =>
        assembledInterface(described, { ...built, definition: optimized, leaves }),
    };
  };
  return {
    definition: lowered.definition,
    unnamed: lowered.unnamed,
    clashes: lowered.clashes,
    unnamedConstants: exported.unnamed,
    describedAt,
  };
}
