/**
 * The program's conditions (proposal 22), one store for every site that writes one: a binder's (a
 * type parameter's, an associated type's, an `infer` variable's), a `shape` declaration's and a
 * nested position's, each resolved from syntax once (resolve.ts), as `Condition`s in normal form;
 * and what each trait extends (head-clauses/extends-clauses.ts), which every condition naming it
 * joins in. A case pattern's (bodies/) and an `any(…)` operand's (any-types.ts) resolve through the
 * same readers, held where their sites are.
 *
 * A binder's condition is kept as written to each stage (`#written`: what its spelling says, and
 * its bounds, what set questions read before a whole condition can be built), and whole with the
 * kinds it implies (`#conditions`, §9.2), since readers ask each of these.
 * A condition needing itself to be known stands for `reportedCondition` once reported. A binder's
 * bounds read the bounds of each open type they are within (`dependOnOpenBounds`), so bounds within each
 * other (`T: U, U: T`) are such a cycle, reported once at each binder, rather than a walk every
 * reader of an open bound would follow without end.
 */

import { sameItems } from '../../../../../foundation/structures/equality.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import type {
  ShapeDeclaration,
  TraitDeclaration,
} from '../../../../syntax/declarations/type-declarations.ts';
import { parentOf } from '../../../../syntax/tree/traversal.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { conditionOf, shapeOf, unconstrained } from '../../../types/conditions/condition/index.ts';
import {
  sameConditionSpelled,
  shapeKey,
  spelledSorted,
} from '../../../types/conditions/condition/keys.ts';
import { distributedOf } from '../../../types/conditions/reading/distributed.ts';
import { relationBoundOf } from '../../../types/conditions/reading/guarantees.ts';
import { openTypeBoundOf } from '../../../types/conditions/reading/open-bounds.ts';
import { sameTraitBound } from '../../../types/identity/identity.ts';
import { type KindBounding, withKindBounds } from '../../../types/traits/derived/kind-bounds.ts';
import type {
  Condition,
  ConditionStage,
  Shape,
} from '../../../types/type/conditions/conditions.ts';
import type { NestedCondition, TraitBound, Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import type { TypeRules } from '../../../types/type/type-rules.ts';
import { resolveDeclaredShape, resolveExtendedTraits } from './head-clauses/extends-clauses.ts';
import { resolveBinderCondition, resolveNestedCondition } from './resolve.ts';

export class Conditions {
  readonly #checker: CheckerContext;
  readonly #moduleOf: (binder: TypeBinder) => ModuleId | undefined;
  /** What each binder's condition says, to each stage, with what an `infer` variable carries. */
  readonly #written: Readonly<
    Record<ConditionStage, EntryTable<CheckerNote, TypeBinder, Condition>>
  >;
  /**
   * Each written condition with the kinds it implies (§9.2), which may read the binder itself, as
   * `next: Self.Child` does: a kind derived only through itself is simple, as where none is.
   */
  readonly #conditions: EntryTable<CheckerNote, TypeBinder, Condition>;
  /** Each shape declaration's, by `resolveDeclaredShape`. */
  readonly #shapes: EntryTable<CheckerNote, ShapeDeclaration, Shape>;
  /** What each trait declaration extends, by `resolveExtendedTraits`. */
  readonly #extendedTraits: EntryTable<CheckerNote, TraitDeclaration, readonly TraitBound[]>;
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
    const writtenTable = (stage: ConditionStage) =>
      checker.entries.table({
        name: `written conditions to ${stage}`,
        compute: (binder: TypeBinder) => this.#writtenTo(binder, stage, reported),
        equal: sameConditionSpelled,
        cyclic: {
          standIn: () => reported,
          reportMember: (binder: TypeBinder) => {
            const module = moduleOf(binder);
            if (module !== undefined) {
              checker.report(
                module,
                checkerDiagnostics.boundCycle(binder.name.span, binder.name.text),
              );
            }
          },
        },
      });
    this.#written = { whole: writtenTable('whole'), bounds: writtenTable('bounds') };
    const whole = (binder: TypeBinder) => this.#written.whole.get(binder);
    this.#conditions = checker.entries.table({
      name: 'conditions',
      compute: (binder: TypeBinder) => this.#kinded(binder, whole(binder)),
      equal: sameConditionSpelled,
      cyclic: { standIn: (binder) => this.#kinded(binder, whole(binder), 'simple') },
    });
    this.#shapes = checker.entries.table({
      name: 'declared shapes',
      compute: (declaration: ShapeDeclaration) => resolveDeclaredShape(checker, declaration),
      equal: (first, second) => shapeKey(first, spelledSorted) === shapeKey(second, spelledSorted),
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
    this.#extendedTraits = extendedTraitsTable(checker);
    const nestedTable = (stage: ConditionStage) =>
      checker.entries.table({
        name: `nested conditions to ${stage}`,
        compute: (key: NestedCondition) => resolveNestedCondition(checker, key, stage),
        equal: sameConditionSpelled,
        cyclic: { standIn: () => reported },
      });
    this.#nested = { whole: nestedTable('whole'), bounds: nestedTable('bounds') };
  }

  conditionOf(
    binder: TypeBinder,
    stage: ConditionStage = 'whole',
    resolve?: (node: TypeNode) => Type,
  ): Condition {
    if (stage === 'bounds') {
      return resolve === undefined
        ? this.#written.bounds.get(binder)
        : this.#resolved(binder, stage, resolve);
    }
    return resolve === undefined
      ? this.#conditions.get(binder)
      : this.#kinded(binder, this.#resolved(binder, stage, resolve));
  }

  declaredShapeOf(declaration: ShapeDeclaration): Shape {
    return this.#shapes.get(declaration);
  }

  extendedTraitsOf(declaration: TraitDeclaration): readonly TraitBound[] {
    return this.#extendedTraits.get(declaration);
  }

  nestedConditionOf(key: NestedCondition, stage: ConditionStage = 'whole'): Condition {
    return this.#nested[stage].get(key);
  }

  /**
   * `binder`'s condition as written, to `stage` (`#written`): its bounds read what they are within
   * (`dependOnOpenBounds`), and its whole condition is `reported` where its bounds are, a key only a
   * reported cycle's stand-in has, so no reader of the whole condition walks the cycle either.
   */
  #writtenTo(binder: TypeBinder, stage: ConditionStage, reported: Condition): Condition {
    if (stage === 'whole') {
      const bounds = this.#written.bounds.get(binder);
      return bounds.key === reported.key ? bounds : this.#resolved(binder, stage);
    }
    const condition = this.#resolved(binder, stage);
    dependOnOpenBounds(condition, this.#checker.typeRules);
    return condition;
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
    return resolveBinderCondition(this.#checker, module, binder, { stage, resolve });
  }

  /**
   * `written` with the kinds it implies, `binder`'s own only for an associated type requirement's
   * (`withKindBounds`); simple ones where implied ones would read the condition itself.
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
  const error = conditionOf([{ exactly: errorType }], rules);
  return conditionOf([{ memberOf: errorType }, { shape: shapeOf([], error, rules) }], rules);
}

/**
 * Reads the bound of each open type `condition`'s relations are within, a union's members and a
 * meet's parts each, for the read alone: the entry computing records it, so bounds within each other
 * are a cycle its table reports (B243); without it every reader of an open bound walks them forever.
 */
function dependOnOpenBounds(condition: Condition, rules: TypeRules): void {
  const read = (type: Type): void => {
    if (type.kind === 'union' || type.kind === 'meet') {
      (type.kind === 'union' ? type.members : type.parts).forEach(read);
      return;
    }
    openTypeBoundOf(type, rules);
  };
  for (const conjunction of distributedOf(condition)) {
    const bound = relationBoundOf(conjunction);
    if (bound !== undefined) {
      read(bound);
    }
  }
}

/**
 * What each trait declaration extends (`resolveExtendedTraits`); a member of a cycle reported at
 * its clause, extending none of the others.
 */
function extendedTraitsTable(
  checker: CheckerContext,
): EntryTable<CheckerNote, TraitDeclaration, readonly TraitBound[]> {
  return checker.entries.table({
    name: 'extended traits',
    compute: (declaration: TraitDeclaration) => resolveExtendedTraits(checker, declaration),
    equal: sameItems(sameTraitBound),
    cyclic: {
      standIn: () => [],
      reportMember: (declaration) => {
        const { extends: clause, name } = declaration;
        checker.report(
          checker.moduleOf(declaration),
          checkerDiagnostics.extendsCycle((clause ?? name).span, name.text),
        );
      },
    },
  });
}
