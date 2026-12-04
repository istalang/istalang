/**
 * Type parameters across the program (§8.1): where each is declared, its condition resolved there
 * once (constructs/declarations/type-parameters/conditions/), and the arguments given for those
 * constraints, checked once the module that gave them is checked (types/written/resolve-type.ts
 * explains why later, and why every check is noted by then), with the type `match`es an
 * instantiation reaches, which must all reduce
 * (constructs/declarations/type-parameters/reduction-requirements.ts).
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
import type { ShapeDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import { parentOf } from '../../../../syntax/tree/traversal.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type {
  CheckerContext,
  CheckerNote,
  ConstraintCheck,
  ConstraintNote,
  Instantiable,
} from '../../../contexts/context.ts';
import { useSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import {
  argumentWitnesses,
  parameterBounds,
} from '../../../resolution/conformance/parameter-bounds.ts';
import { rootGoalsAt } from '../../../resolution/conformance/witnesses/root-goals.ts';
import { conditionOf, shapeOf, unconstrained } from '../../../types/conditions/condition/index.ts';
import { sameConditionSpelled, shapeKeyedBy } from '../../../types/conditions/condition/keys.ts';
import { typeKeys } from '../../../types/identity/type-keys.ts';
import { type KindBounding, withKindBounds } from '../../../types/traits/derived/kind-bounds.ts';
import type {
  Condition,
  ConditionStage,
  Shape,
} from '../../../types/type/conditions/conditions.ts';
import type { NestedCondition, Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import type { TypeRules } from '../../../types/type/type-rules.ts';
import { impliedCondition } from './conditions/implied.ts';
import {
  resolveBinderCondition,
  resolveDeclaredShape,
  resolveNestedCondition,
} from './conditions/resolve.ts';
import { failureDiagnostic, ReductionRequirements } from './reduction-requirements.ts';

export class TypeParameters {
  readonly #checker: CheckerContext;
  readonly #moduleOf: (binder: TypeBinder) => ModuleId | undefined;
  /** What each binder's condition says, with what an `infer` variable carries where it stands. */
  readonly #written: EntryTable<CheckerNote, TypeBinder, Condition>;
  /** Each condition to its bounds' stage (`ConditionStage`), what set questions read. */
  readonly #bounds: EntryTable<CheckerNote, TypeBinder, Condition>;
  /**
   * Each written condition with the kinds it implies (§9.2), which may read the binder itself, as
   * `next: Self.Child` does: a kind derived only through itself is `"simple"`, as where none is.
   */
  readonly #conditions: EntryTable<CheckerNote, TypeBinder, Condition>;
  /** Each shape declaration's, by `resolveDeclaredShape`. */
  readonly #shapes: EntryTable<CheckerNote, ShapeDeclaration, Shape>;
  /** Each condition written at a nested position, whole and to its bounds' stage. */
  readonly #nested: Readonly<
    Record<ConditionStage, EntryTable<CheckerNote, NestedCondition, Condition>>
  >;
  /** Each check by `checkKey`, run with the note that asked for it. */
  readonly #checks: EntryTable<CheckerNote, string, void, ConstraintNote>;
  readonly #requirements: ReductionRequirements;

  /**
   * `moduleOf` answers the module declaring a binder, a local one's (a local function's, a mapped
   * type's, an `infer` variable's) and an associated type requirement's too; none for a binder of
   * an earlier revision's tree, which a replayed entry may still ask of (its answer, unconstrained,
   * then differs, so the entry computes again).
   */
  constructor(checker: CheckerContext, moduleOf: (binder: TypeBinder) => ModuleId | undefined) {
    this.#checker = checker;
    this.#moduleOf = moduleOf;
    this.#requirements = new ReductionRequirements(checker);
    const reported = reportedCondition(checker.typeRules);
    const reportMember = boundCycleReport(checker, moduleOf);
    this.#written = checker.entries.table({
      name: 'written conditions',
      compute: (binder: TypeBinder) => this.#resolved(binder, 'whole'),
      equal: sameConditionSpelled,
      cyclic: { standIn: () => reported, reportMember },
    });
    this.#bounds = checker.entries.table({
      name: 'condition bounds',
      compute: (binder: TypeBinder) => this.#resolved(binder, 'bounds'),
      equal: sameConditionSpelled,
      cyclic: { standIn: () => reported, reportMember },
    });
    this.#conditions = checker.entries.table({
      name: 'conditions',
      compute: (binder: TypeBinder) => this.#kinded(binder, this.#written.get(binder)),
      equal: sameConditionSpelled,
      cyclic: { standIn: (binder) => this.#kinded(binder, this.#written.get(binder), 'simple') },
    });
    this.#shapes = checker.entries.table({
      name: 'declared shapes',
      compute: (declaration: ShapeDeclaration) =>
        resolveDeclaredShape(checker, checker.moduleOf(declaration), declaration),
      equal: (first, second) =>
        shapeKeyedBy(first, typeKeys.spelledKey) === shapeKeyedBy(second, typeKeys.spelledKey),
      cyclic: {
        standIn: () => shapeOf([], undefined, checker.typeRules),
        reportMember: (declaration) => {
          const { name } = declaration;
          checker.report(
            checker.moduleOf(declaration),
            checkerDiagnostics.shapeCycle(name.span, name.text),
          );
        },
      },
    });
    const nestedTable = (stage: ConditionStage) =>
      checker.entries.table({
        name: `nested conditions to ${stage}`,
        compute: (key: NestedCondition) => resolveNestedCondition(checker, key, stage),
        equal: sameConditionSpelled,
        cyclic: { standIn: () => reported },
      });
    this.#nested = { whole: nestedTable('whole'), bounds: nestedTable('bounds') };
    this.#checks = checker.entries.table({
      name: 'constraint checks',
      compute: (_key, { module, check }) => this.#check(module, check),
    });
  }

  conditionOf(binder: TypeBinder, resolve?: (node: TypeNode) => Type): Condition {
    return resolve === undefined
      ? this.#conditions.get(binder)
      : this.#kinded(binder, this.#resolved(binder, 'whole', resolve));
  }

  boundsConditionOf(binder: TypeBinder): Condition {
    return this.#bounds.get(binder);
  }

  declaredShapeOf(declaration: ShapeDeclaration): Shape {
    return this.#shapes.get(declaration);
  }

  nestedConditionOf(key: NestedCondition, stage: ConditionStage = 'whole'): Condition {
    return this.#nested[stage].get(key);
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

  /**
   * `binder`'s condition as written, to `stage`, its types resolved as `resolve` says, where one
   * is given.
   */
  #resolved(
    binder: TypeBinder,
    stage: ConditionStage,
    resolve?: (node: TypeNode) => Type,
  ): Condition {
    const module = this.#moduleOf(binder);
    if (module === undefined) {
      return unconstrained;
    }
    const checker = this.#checker;
    return conditionOf(
      [
        {
          kind: 'condition',
          condition: resolveBinderCondition(checker, module, binder, { stage, resolve }),
        },
        { kind: 'condition', condition: impliedCondition(checker, module, binder, stage) },
      ],
      checker.typeRules,
    );
  }

  /**
   * `written` with the kinds it implies, `binder`'s own only for an associated type requirement's
   * (`withKindBounds`); `"simple"` ones where implied ones would read the condition itself.
   */
  #kinded(
    binder: TypeBinder,
    written: Condition,
    kinds: KindBounding['kinds'] = 'implied',
  ): Condition {
    const module = this.#moduleOf(binder);
    if (module === undefined) {
      return written;
    }
    const parent = parentOf(this.#checker.inputs.treeOf(module), binder);
    const subject = parent?.kind === 'RequiredAssociatedType' ? 'requirement' : 'none';
    return withKindBounds(this.#checker, written, { subject, kinds });
  }

  #check(module: ModuleId, check: ConstraintCheck): void {
    const site = useSite(this.#checker, module, check.at);
    if (check.kind === 'reduces') {
      const failure = this.#requirements.failure(check.declaration, check.typeArguments);
      if (failure !== undefined) {
        site.report((at) => failureDiagnostic(this.#checker.typeMatches, at, failure));
      }
      return;
    }
    const { parameter, typeArguments } = check;
    const argument = typeArguments.get(parameter);
    if (argument === undefined) {
      return;
    }
    argumentWitnesses(
      argument,
      parameterBounds(this.#checker, parameter, typeArguments),
      rootGoalsAt(site),
    );
  }
}

/** What a check checks at its site: a parameter's constraints, or a declaration's reductions. */
type Checked = TypeBinder | Instantiable;

function checkedBy(check: ConstraintCheck): Checked {
  return check.kind === 'meets' ? check.parameter : check.declaration;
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
  return memo(checkKeys, note, () =>
    JSON.stringify([
      module,
      check.kind,
      typeKeys.identityOf(check.at.segment),
      check.at.from,
      check.at.to,
      typeKeys.identityOf(checkedBy(check)),
      ...[...check.typeArguments].flatMap(([parameter, argument]) => [
        typeKeys.identityOf(parameter),
        typeKeys.spelledKey(argument),
      ]),
    ]),
  );
}

/**
 * What a condition that needs itself to be known stands for once reported: one member of the error
 * type, with fields of it, so what is read through it is the error type (known.ts).
 */
function reportedCondition(rules: TypeRules): Condition {
  const error = conditionOf([{ kind: 'exactly', type: errorType }], rules);
  return conditionOf(
    [
      { kind: 'memberOf', type: errorType },
      { kind: 'shape', shape: shapeOf([], error, rules) },
    ],
    rules,
  );
}

/**
 * Reports a bound that needs itself to be known while it resolves (§8.1, §8.2), at the parameter
 * or associated type it bounds: `S: { b: S["a"] }`, `T: Into<any(Into<T>) | T>`,
 * `type Child: { next: Self.Child.Child }`. Each stands for `reportedCondition` once reported.
 */
function boundCycleReport(
  checker: CheckerContext,
  moduleOf: (binder: TypeBinder) => ModuleId | undefined,
): (binder: TypeBinder) => void {
  return (binder) => {
    const module = moduleOf(binder);
    const { name } = binder;
    if (module !== undefined) {
      checker.report(module, checkerDiagnostics.boundCycle(name.span, name.text));
    }
  };
}
