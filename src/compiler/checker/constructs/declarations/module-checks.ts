/**
 * A module's check, and the diagnostics derived from it
 * (docs/work/done/m6-m7/incremental-checking.md §5.1). The check reads each top-level item's check,
 * then the rules over the module as a whole: clashes among its functions, overlapping union
 * witnesses, endless expansion, the checks noted for it by everything it read, the cycles static
 * lifetimes rejects, and the lends its calls break. Each is an entry, so a lookup can read one
 * item's check alone.
 *
 * Static lifetimes and the lend rule run last: they read only what the items' checks already did of this module, so
 * it notes no check of its own, while it reaches the bodies of every std function this
 * module's functions call, which the walk for noted checks would cross on every edit.
 *
 * A module's diagnostics are those reported in it by its check and by everything that check read,
 * transitively, so they never depend on what was asked before; ties at one position are sorted by
 * code and message for the same reason. They leave the checker through an entry of their own,
 * which reads the hints worded for them (rules/annotations/hints/) once the check is done.
 *
 * That entry keeps, beside the module's own, the diagnostics its check reached in std modules: a
 * compile checks no std module whole (compiler/compile.ts `diagnose`), so a mistake in a std body
 * shows where a program's own check reads it, which a lowering of that body would otherwise meet.
 */

import {
  compareDiagnostics,
  type Diagnostic,
} from '../../../../foundation/diagnostics/diagnostic.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { Span } from '../../../../foundation/text/span.ts';
import { isStdModuleId, type ModuleId } from '../../../program/module-ids.ts';
import { programModule } from '../../../program/modules.ts';
import type { Program } from '../../../program/program.ts';
import type { Declaration } from '../../../syntax/declarations/index.ts';
import {
  type AnchoredSpan,
  diagnosticIn,
  type SegmentBases,
} from '../../../syntax/tree/positions.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { Hints } from '../../rules/annotations/hints/index.ts';
import type { Copies } from '../../rules/copies/copies.ts';
import type { Lends } from '../../rules/lends/lends.ts';
import type { Lifetimes } from '../../rules/lifetimes/lifetimes.ts';
import type { MockFits } from '../../rules/testing/mock-fits.ts';
import type { Words } from '../../rules/words/words.ts';
import { checkDeclaration } from './declarations.ts';
import type { Expansion } from './expansion/functions.ts';
import { checkClashes } from './functions/clashes.ts';
import { checkWitnessOverlaps } from './functions/witness-overlaps.ts';
import type { NotedChecks } from './noted-checks/index.ts';

/** The program-wide units whose rules a module's check runs over the module as a whole. */
export interface ModuleRules {
  readonly expansion: Expansion;
  readonly notedChecks: NotedChecks;
  readonly lifetimes: Pick<Lifetimes, 'check'>;
  readonly lends: Pick<Lends, 'check'>;
  readonly words: Pick<Words, 'check'>;
  readonly mockFits: Pick<MockFits, 'check'>;
  readonly copies: Pick<Copies, 'check'>;
}

/** The diagnostics a module's check accounts for, by the module they stand in (the banner). */
type ReachedDiagnostics = ReadonlyMap<ModuleId, readonly Diagnostic<AnchoredSpan, ModuleId>[]>;

export class ModuleChecks {
  readonly #program: Program;
  readonly #modules: EntryTable<CheckerNote, ModuleId, void>;
  readonly #items: EntryTable<CheckerNote, Declaration, void, ModuleId>;
  readonly #clashes: EntryTable<CheckerNote, ModuleId, void>;
  readonly #witnessOverlaps: EntryTable<CheckerNote, ModuleId, void>;
  readonly #expansions: EntryTable<CheckerNote, ModuleId, void>;
  readonly #lifetimes: EntryTable<CheckerNote, ModuleId, void>;
  readonly #lends: EntryTable<CheckerNote, ModuleId, void>;
  readonly #words: EntryTable<CheckerNote, ModuleId, void>;
  readonly #mockFits: EntryTable<CheckerNote, ModuleId, void>;
  readonly #copies: EntryTable<CheckerNote, ModuleId, void>;
  readonly #diagnostics: EntryTable<CheckerNote, ModuleId, ReachedDiagnostics>;

  constructor(checker: CheckerContext & { readonly program: Program }, rules: ModuleRules) {
    this.#program = checker.program;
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
        rules.notedChecks.checkNoted(module);
        this.#lifetimes.get(module);
        this.#lends.get(module);
        this.#words.get(module);
        this.#mockFits.get(module);
        this.#copies.get(module);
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
    this.#lends = checker.entries.table({
      name: 'lends',
      compute: (module) => rules.lends.check(module),
    });
    this.#words = checker.entries.table({
      name: 'words',
      compute: (module) => rules.words.check(module),
    });
    this.#mockFits = checker.entries.table({
      name: 'mock fits',
      compute: (module) => rules.mockFits.check(module),
    });
    this.#copies = checker.entries.table({
      name: 'copies',
      compute: (module) => rules.copies.check(module),
    });
    const hints = new Hints(checker);
    this.#diagnostics = checker.entries.table({
      name: 'module diagnostics',
      compute: (module) => {
        this.#modules.get(module);
        return accountedDiagnostics(module, checker, hints);
      },
    });
  }

  /**
   * Every diagnostic of `module`, once it is checked whole, at text positions in its tree and in
   * those of the modules its related locations stand in: entries keep anchored spans
   * (syntax/tree/positions.ts), and they leave the checker here.
   */
  diagnosticsOf(module: ModuleId): readonly Diagnostic<Span, ModuleId>[] {
    return this.#atTextPositions(module, this.#diagnostics.get(module).get(module) ?? []);
  }

  /**
   * The diagnostics in the std module `std` that checking the program's own modules whole reached,
   * at text positions as `diagnosticsOf` gives them.
   */
  diagnosticsReachedIn(std: ModuleId): readonly Diagnostic<Span, ModuleId>[] {
    const own = [...this.#program.modules.values()].filter(({ isStd }) => !isStd);
    return this.#atTextPositions(
      std,
      own.flatMap(({ id }) => this.#diagnostics.get(id).get(std) ?? []),
    );
  }

  #atTextPositions(
    module: ModuleId,
    diagnostics: readonly Diagnostic<AnchoredSpan, ModuleId>[],
  ): readonly Diagnostic<Span, ModuleId>[] {
    return diagnosticsIn(module, (id) => programModule(this.#program, id).tree, diagnostics);
  }

  /** Checks the top-level item `item` of `module` whole, once. */
  checkItem(module: ModuleId, item: Declaration): void {
    this.#items.get(item, module);
  }
}

/**
 * The diagnostics `module`'s check accounts for, among the notes it reached (the banner): its own,
 * and those in std modules.
 */
function accountedDiagnostics(
  module: ModuleId,
  checker: CheckerContext,
  hints: Hints,
): ReachedDiagnostics {
  const accounted = Map.groupBy(
    checker.entries
      .notesReached()
      .filter((note) => note.module === module || isStdModuleId(note.module)),
    (note) => note.module,
  );
  return new Map([...accounted].map(([at, notes]) => [at, hints.diagnosticsIn(at, notes)]));
}

/**
 * `module`'s `diagnostics`, at text positions, by position, then code and message; one made again
 * at the same place, as each pass of a field loop checks its body's text again (§11.2), once.
 */
function diagnosticsIn(
  module: ModuleId,
  treeOf: (module: ModuleId) => SegmentBases,
  diagnostics: readonly Diagnostic<AnchoredSpan, ModuleId>[],
): readonly Diagnostic<Span, ModuleId>[] {
  const tree = treeOf(module);
  return diagnostics
    .map((diagnostic) => diagnosticIn(tree, diagnostic, treeOf))
    .sort(compareDiagnostics)
    .filter((diagnostic, index, sorted) => {
      const before = sorted[index - 1];
      return before === undefined || compareDiagnostics(before, diagnostic) !== 0;
    });
}
