/**
 * The arguments given for type parameters' conditions (§8.1), checked once the module that gave
 * them is checked (types/written/resolve-type.ts explains why later, and why every check is noted
 * by then), with the type `match`es an instantiation reaches, which must all reduce
 * (reduction-requirements.ts), and the witnesses sought there
 * (unowned-witnesses.ts). The conditions themselves are resolved in
 * constructs/declarations/conditions/.
 *
 * A check is noted in the entry that resolved the arguments, so the module's check finds each
 * one among what it read, whatever was asked before. Each runs once per site and what it checks;
 * running one may note more, which run too. Each runs as an entry keyed by what it checks, spelled
 * (`checkKey`), so after an edit elsewhere in the module a later revision takes it over instead of
 * running it again, whether the entry noting it was taken over or computed again alike.
 */

import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type {
  CheckerContext,
  CheckerNote,
  ConstraintCheck,
  ConstraintNote,
  Instantiable,
} from '../../../contexts/context.ts';
import { useSite } from '../../../contexts/use-site.ts';
import {
  argumentWitnesses,
  parameterBounds,
} from '../../../resolution/conformance/parameter-bounds.ts';
import { rootGoalsAt } from '../../../resolution/conformance/witnesses/root-goals.ts';
import { typeKeys } from '../../../types/identity/type-keys.ts';
import type { Substitution } from '../../../types/parts/substitution.ts';
import { traitBoundSubstitution } from '../../../types/traits/trait-bounds/index.ts';
import { failureDiagnostic, ReductionRequirements } from './reduction-requirements.ts';
import { UnownedWitnesses } from './unowned-witnesses.ts';

export class TypeParameters {
  readonly #checker: CheckerContext;
  /** Each check by `checkKey`, run with the note that asked for it. */
  readonly #checks: EntryTable<CheckerNote, string, void, ConstraintNote>;
  readonly #requirements: ReductionRequirements;
  readonly #unownedWitnesses: UnownedWitnesses;

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    this.#requirements = new ReductionRequirements(checker);
    this.#unownedWitnesses = new UnownedWitnesses(checker);
    this.#checks = checker.entries.table({
      name: 'constraint checks',
      compute: (_key, { module, check }) => this.#check(module, check),
    });
  }

  constrainLater(module: ModuleId, check: ConstraintCheck): void {
    this.#checker.entries.note({ kind: 'constraint', module, check });
  }

  /**
   * Runs the checks noted for `module` by the entry computing now (its check) and by everything it
   * read, including any noted while running them, each once per site and what it checks.
   */
  checkNoted(module: ModuleId): void {
    const done = new Set<string>();
    for (
      let pending = this.#noted(module, done);
      pending.length > 0;
      pending = this.#noted(module, done)
    ) {
      for (const note of pending) {
        const key = checkKey(note);
        if (!done.has(key)) {
          done.add(key);
          this.#checks.get(key, note);
        }
      }
    }
  }

  /** The checks noted for `module` among what the entry computing now reached, not yet `done`. */
  #noted(module: ModuleId, done: ReadonlySet<string>): readonly ConstraintNote[] {
    return this.#checker.entries
      .notesReached()
      .flatMap((note) =>
        note.kind === 'constraint' && note.module === module && !done.has(checkKey(note))
          ? [note]
          : [],
      );
  }

  #check(module: ModuleId, check: ConstraintCheck): void {
    const site = useSite(this.#checker, module, check.at);
    switch (check.kind) {
      case 'reduces': {
        const failure = this.#requirements.failure(check.declaration, check.typeArguments);
        if (failure !== undefined) {
          site.report((at) => failureDiagnostic(this.#checker.typeMatches, at, failure));
        }
        return;
      }
      case 'witness':
        this.#unownedWitnesses.check(site, module, check);
        return;
      default: {
        const { parameter, typeArguments } = check;
        const argument = typeArguments.get(parameter);
        if (argument !== undefined) {
          argumentWitnesses(
            argument,
            parameterBounds(this.#checker, parameter, typeArguments),
            rootGoalsAt(site),
          );
        }
      }
    }
  }
}

/**
 * What a check checks at its site: a parameter's constraints, a declaration's reductions, or a
 * requirement's witnesses.
 */
type Checked = TypeBinder | Instantiable | FunctionDeclaration;

/** What `check` checks, and the types it checks it with. */
function checkedBy(check: ConstraintCheck): {
  readonly checked: Checked;
  readonly typeArguments: Substitution;
} {
  switch (check.kind) {
    case 'meets':
      return { checked: check.parameter, typeArguments: check.typeArguments };
    case 'reduces':
      return { checked: check.declaration, typeArguments: check.typeArguments };
    default:
      return {
        checked: check.required,
        typeArguments: traitBoundSubstitution(check.traitBound, check.type),
      };
  }
}

/** Each note's `checkKey`: a note taken over keeps its key in every later revision. */
const checkKeys = new WeakMap<ConstraintNote, string>();

/**
 * What `note` checks, spelled whole: its module, its site's segment and offsets, what it checks by
 * identity, and its arguments by their spelled keys. An entry computed again, its value alike,
 * notes its checks again as new objects; keyed this way, they are the checks it noted before.
 */
function checkKey(note: ConstraintNote): string {
  const { module, check } = note;
  return memo(checkKeys, note, () => {
    const { checked, typeArguments } = checkedBy(check);
    return JSON.stringify([
      module,
      check.kind,
      typeKeys.identityOf(check.at.segment),
      check.at.from,
      check.at.to,
      typeKeys.identityOf(checked),
      ...[...typeArguments].flatMap(([parameter, argument]) => [
        typeKeys.identityOf(parameter),
        typeKeys.spelledKey(argument),
      ]),
    ]);
  });
}
