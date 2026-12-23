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
 * That entry keeps the diagnostics the check reached in every module, by module, not only its own:
 * whoever checks some modules no further than others use them, as a compile does the std's, asks
 * what the checks of those others reached there (`diagnosticsReachedIn`).
 *
 * A build checks no module whole, but the items it uses (used-code.ts), by the same rules.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { Span } from '../../../../foundation/text/span.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { Program } from '../../../program/program.ts';
import type { Declaration } from '../../../syntax/declarations/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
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
import { WitnessOverlaps } from './functions/witness-overlaps.ts';
import type { NotedChecks } from './noted-checks/index.ts';
import { placedDiagnostics } from './placed-diagnostics.ts';
import { UsedCode } from './used-code.ts';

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

/** The diagnostics a module's check reached, by the module they stand in (the banner). */
type ReachedDiagnostics = ReadonlyMap<ModuleId, readonly Diagnostic<AnchoredSpan, ModuleId>[]>;

/**
 * Each item's check. One reached again while it runs, through a constant's call reaching the item
 * from its own annotation (§5.1), adds nothing: the check running finishes it, and the annotation
 * reports the cycle (rules/annotations/cycles.ts).
 */
function itemChecks(checker: CheckerContext) {
  return checker.entries.table({
    name: 'item checks',
    compute: (item: Declaration, module: ModuleId) => checkDeclaration(checker, module, item),
    cyclic: { standIn: () => undefined },
  });
}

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
  readonly #usedCode: () => UsedCode;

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
    this.#items = itemChecks(checker);
    this.#clashes = checker.entries.table({
      name: 'clashes',
      compute: (module) => checkClashes(checker, module),
    });
    const overlaps = new WitnessOverlaps(checker);
    this.#witnessOverlaps = checker.entries.table({
      name: 'witness overlaps',
      compute: (module) => overlaps.check(module),
    });
    this.#expansions = checker.entries.table({
      name: 'expansions',
      compute: (module) => rules.expansion.check(module),
    });
    this.#lifetimes = moduleRule(checker, 'lifetimes', rules.lifetimes);
    this.#lends = moduleRule(checker, 'lends', rules.lends);
    this.#words = moduleRule(checker, 'words', rules.words);
    this.#mockFits = moduleRule(checker, 'mock fits', rules.mockFits);
    this.#copies = moduleRule(checker, 'copies', rules.copies);
    const hints = new Hints(checker);
    this.#usedCode = usedCodeOf(checker, {
      rules,
      hints,
      checkItem: (module, item) => this.checkItem(module, item),
      amongFunctions: [this.#clashes, this.#witnessOverlaps],
    });
    this.#diagnostics = checker.entries.table({
      name: 'module diagnostics',
      compute: (module) => {
        this.#modules.get(module);
        return reachedDiagnostics(checker, hints);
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
   * The diagnostics in `module` that checking each module of `from` whole reached, at text
   * positions as `diagnosticsOf` gives them.
   */
  diagnosticsReachedIn(
    module: ModuleId,
    from: readonly ModuleId[],
  ): readonly Diagnostic<Span, ModuleId>[] {
    return this.#atTextPositions(
      module,
      from.flatMap((reacher) => this.#diagnostics.get(reacher).get(module) ?? []),
    );
  }

  #atTextPositions(
    module: ModuleId,
    diagnostics: readonly Diagnostic<AnchoredSpan, ModuleId>[],
  ): readonly Diagnostic<Span, ModuleId>[] {
    return placedDiagnostics(this.#program, module, diagnostics);
  }

  /** The program checked by what it uses, nothing used yet (used-code.ts). */
  usedCode(): UsedCode {
    return this.#usedCode();
  }

  /** Checks the top-level item `item` of `module` whole, once. */
  checkItem(module: ModuleId, item: Declaration): void {
    this.#items.get(item, module);
  }
}

/** The diagnostics among the notes a module's check reached, by the module each stands in. */
function reachedDiagnostics(checker: CheckerContext, hints: Hints): ReachedDiagnostics {
  const reached = Map.groupBy(checker.entries.notesReached(), (note) => note.module);
  return new Map([...reached].map(([at, notes]) => [at, hints.diagnosticsIn(at, notes)]));
}

/** `rule`'s run over all of a module's items, an entry of its own. */
function moduleRule(
  checker: CheckerContext,
  name: string,
  rule: ModuleRules['lifetimes'],
): EntryTable<CheckerNote, ModuleId, void> {
  return checker.entries.table({
    name,
    compute: (module: ModuleId) => rule.check(module, checker.inputs.itemsOf(module)),
  });
}

/** Makes the program checked by what it uses, each item by its check and every rule over it. */
function usedCodeOf(
  checker: CheckerContext & { readonly program: Program },
  {
    rules,
    hints,
    checkItem,
    amongFunctions,
  }: {
    readonly rules: ModuleRules;
    readonly hints: Hints;
    readonly checkItem: (module: ModuleId, item: Declaration) => void;
    readonly amongFunctions: readonly EntryTable<CheckerNote, ModuleId, void>[];
  },
): () => UsedCode {
  const { notedChecks, expansion, lifetimes, lends, words, mockFits, copies } = rules;
  const items = checker.entries.table({
    name: 'used items',
    compute: (item: Declaration, module: ModuleId) => {
      checkItem(module, item);
      for (const rule of [lifetimes, lends, words, mockFits, copies]) {
        rule.check(module, [item]);
      }
    },
  });
  return () =>
    new UsedCode(checker.program, {
      checker,
      items,
      amongFunctions,
      expansion,
      notedChecks,
      hints,
    });
}
