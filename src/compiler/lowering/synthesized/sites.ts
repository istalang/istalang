/**
 * Where an entry lowering synthesizes stands, the module and span its header names. One met
 * wherever a value needs it is placed apart from every site it was met at, or which site lowering
 * reached first would show in the Definition: at the trait it serves when that trait is written,
 * else at the prelude as a whole, the language's own code, as a conversion is and a converted
 * trait's entries are (checker/types/type/traits/trait.ts).
 */

import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { Trait } from '../../checker/types/type/traits/trait.ts';
import { traitOriginOf } from '../../checker/types/type/traits/trait.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import { programModule } from '../../program/modules.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { Lowering } from '../context.ts';

/** A module, and a span in it, an entry stands at. */
export interface Site {
  readonly module: ModuleId;
  readonly span: AnchoredSpan;
}

/** The prelude as a whole: where an entry no declaration writes stands. */
export function languageSite(lowering: Lowering): Site {
  const { program } = lowering.checker;
  const prelude =
    program.roles.prelude ?? unreachable('A program lowering synthesized code has a prelude.');
  return { module: prelude, span: programModule(program, prelude).tree.root.span };
}

/** Where an entry serving `trait` stands: at its name where it is written, else the prelude. */
export function traitSite(lowering: Lowering, trait: Trait): Site {
  const origin = traitOriginOf(trait);
  return origin === undefined
    ? languageSite(lowering)
    : { module: lowering.checker.moduleOf(origin), span: origin.name.span };
}
