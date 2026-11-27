/**
 * A module's check, and the diagnostics derived from it
 * (docs/work/done/m6-m7/incremental-checking.md §5.1). The check reads each top-level item's check,
 * then the rules over the module as a whole: clashes among its functions, overlapping union
 * witnesses, endless expansion, the constraint checks noted for it by everything it read, and the
 * cycles static lifetimes rejects. Each is an entry, so a lookup can read one item's check alone.
 *
 * Static lifetimes runs last: it reads only what the items' checks already did of this module, so
 * it notes no constraint check of its own, while it reaches the bodies of every std function this
 * module's functions call, which the walk for noted checks would cross on every edit.
 *
 * A module's diagnostics are those reported in it by its check and by everything that check read,
 * transitively, so they never depend on what was asked before; ties at one position are sorted by
 * code and message for the same reason.
 */

import {
  compareDiagnostics,
  type Diagnostic,
} from '../../../../foundation/diagnostics/diagnostic.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { Span } from '../../../../foundation/text/span.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { Declaration } from '../../../syntax/declarations/index.ts';
import { diagnosticIn, type SegmentBases } from '../../../syntax/tree/positions.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import type { Expansion } from '../../rules/expansion/functions.ts';
import type { Lifetimes } from '../../rules/lifetimes/lifetimes.ts';
import { checkDeclaration } from './declarations.ts';
import { checkClashes } from './functions/clashes.ts';
import { checkWitnessOverlaps } from './functions/witness-overlaps.ts';
import type { TypeParameters } from './type-parameters.ts';

/** The program-wide units whose rules a module's check runs over the module as a whole. */
interface ModuleRules {
  readonly expansion: Expansion;
  readonly typeParameters: TypeParameters;
  readonly lifetimes: Pick<Lifetimes, 'check'>;
}

export class ModuleChecks {
  readonly #modules: EntryTable<CheckerNote, ModuleId, void>;
  readonly #items: EntryTable<CheckerNote, Declaration, void, ModuleId>;
  readonly #clashes: EntryTable<CheckerNote, ModuleId, void>;
  readonly #witnessOverlaps: EntryTable<CheckerNote, ModuleId, void>;
  readonly #expansions: EntryTable<CheckerNote, ModuleId, void>;
  readonly #lifetimes: EntryTable<CheckerNote, ModuleId, void>;

  constructor(checker: CheckerContext, rules: ModuleRules) {
    this.#modules = checker.entries.table({
      name: 'module checks',
      compute: (module) => {
        for (const item of checker.inputs.itemsOf(module)) {
          if (item.kind !== 'Invalid') {
            this.checkItem(module, item);
          }
        }
        this.#clashes.get(module);
        this.#witnessOverlaps.get(module);
        this.#expansions.get(module);
        rules.typeParameters.checkNoted(module);
        checker.annotations.checkWarnedUses(module);
        this.#lifetimes.get(module);
      },
    });
    this.#items = checker.entries.table({
      name: 'item checks',
      compute: (item, module) => checkDeclaration(checker, module, item),
    });
    this.#clashes = checker.entries.table({
      name: 'clashes',
      compute: (module) => checkClashes(checker, module),
    });
    this.#witnessOverlaps = checker.entries.table({
      name: 'witness overlaps',
      compute: (module) => checkWitnessOverlaps(checker, module),
    });
    this.#expansions = checker.entries.table({
      name: 'expansions',
      compute: (module) => rules.expansion.check(module),
    });
    this.#lifetimes = checker.entries.table({
      name: 'lifetimes',
      compute: (module) => rules.lifetimes.check(module),
    });
  }

  /**
   * Every diagnostic of `module`, once it is checked whole, at text positions in the trees
   * `treeOf` gives, its own and those of the modules its related locations stand in: entries keep
   * anchored spans (syntax/tree/positions.ts), and they leave the checker here.
   */
  diagnosticsOf(
    module: ModuleId,
    treeOf: (module: ModuleId) => SegmentBases,
  ): readonly Diagnostic<Span, ModuleId>[] {
    this.#modules.get(module);
    return diagnosticsIn(module, treeOf, this.#modules.notesFrom(module));
  }

  /** Checks the top-level item `item` of `module` whole, once. */
  checkItem(module: ModuleId, item: Declaration): void {
    this.#items.get(item, module);
  }
}

/**
 * The diagnostics in `notes` reported in `module`, by position, then code and message; one made
 * again at the same place, as each pass of a field loop checks its body's text again (§11.2), once.
 */
function diagnosticsIn(
  module: ModuleId,
  treeOf: (module: ModuleId) => SegmentBases,
  notes: readonly CheckerNote[],
): readonly Diagnostic<Span, ModuleId>[] {
  const tree = treeOf(module);
  return notes
    .flatMap((note) =>
      note.kind === 'diagnostic' && note.module === module
        ? [diagnosticIn(tree, note.diagnostic, treeOf)]
        : [],
    )
    .sort(compareDiagnostics)
    .filter((diagnostic, index, sorted) => {
      const before = sorted[index - 1];
      return before === undefined || compareDiagnostics(before, diagnostic) !== 0;
    });
}
