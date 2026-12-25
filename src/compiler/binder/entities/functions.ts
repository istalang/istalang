/**
 * Function set entities: one per list of overloads. Only top-level functions form overload sets;
 * the prelude's are joined by a query on Bindings.
 */

import { SequenceMemo, weakly } from '../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';

/**
 * A module’s published overloads (§6.3). Lexical lookup also joins visible prelude overloads. A
 * called name no scope defines denotes a set with no overloads, which argument-dependent lookup may
 * fill.
 */
export interface FunctionsEntity {
  readonly kind: 'functions';
  /** A locally bound name (or one left for ADL). A join has no single owning binding. */
  readonly origin?: { readonly module: ModuleId; readonly name: string };
  readonly overloads: readonly FunctionDeclaration[];
}

/**
 * Whether `entity` is the function set of a called name no scope defines (link/unseen-functions.ts),
 * which holds no overload and declares nothing; a set bound to a declared name holds one at least.
 */
export function declaresNothing(entity: {
  readonly kind: string;
  readonly overloads?: readonly FunctionDeclaration[];
}): boolean {
  return entity.kind === 'functions' && entity.overloads?.length === 0;
}

const functionSets = new SequenceMemo<FunctionDeclaration, FunctionsEntity>(weakly);

/**
 * Intern a set by original declaration identity. Only an original binding has one home and
 * spelling.
 */
export function functionsEntity(
  origin: FunctionsEntity['origin'],
  overloads: readonly FunctionDeclaration[],
): FunctionsEntity {
  return functionSets.get(overloads, () => ({
    kind: 'functions',
    overloads,
    ...(origin ? { origin } : {}),
  }));
}
