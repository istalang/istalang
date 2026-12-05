/**
 * The program's conditions (proposal 22), one store for every site that writes one: a binder's
 * (a type parameter's, an associated type's, an `infer` variable's), a `shape` declaration's and a
 * nested position's, each resolved from syntax once (resolve.ts), as `Condition`s in normal form.
 * A case pattern's (bodies/) and an `any(…)` operand's (any-types.ts) resolve through the same
 * readers, held where their sites are.
 *
 * A binder's condition is kept three ways, since three readers ask different questions of it: as
 * written (`#written`, what its spelling says), to its bounds' stage (`#bounds`, what set questions
 * read before a whole condition can be built), and with the kinds it implies (`#conditions`, §9.2).
 * A condition needing itself to be known stands for `reportedCondition` once reported.
 */

import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import type { ShapeDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import { parentOf } from '../../../../syntax/tree/traversal.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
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
import { impliedCondition } from './implied.ts';
import { resolveBinderCondition, resolveDeclaredShape, resolveNestedCondition } from './resolve.ts';

export class Conditions {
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

  /**
   * `moduleOf` answers the module declaring a binder, a local one's (a local function's, a mapped
   * type's, an `infer` variable's) and an associated type requirement's too; none for a binder of
   * an earlier revision's tree, which a replayed entry may still ask of (its answer, unconstrained,
   * then differs, so the entry computes again).
   */
  constructor(checker: CheckerContext, moduleOf: (binder: TypeBinder) => ModuleId | undefined) {
    this.#checker = checker;
    this.#moduleOf = moduleOf;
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
