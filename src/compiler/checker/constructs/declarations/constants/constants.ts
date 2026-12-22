/**
 * Top-level constants (§5.1): values computable at compile time, which a Definition stores as
 * constants rather than code. ProgramChecker composes this unit and answers `constantOf`,
 * `constantNamed` and `namedValueType` (a name checked as a value of its own, which `typeof` reads
 * of a function, §5.2) through it.
 *
 * - A constant's initializer is checked like any expression, as a value of its own: its type is the
 *   annotation, which the initializer must fit, or else the initializer's own.
 * - Its targets take the value apart as a local declaration's do
 *   (constructs/patterns/walk/index.ts), so each name is a constant of its own: its part's type,
 *   and its part of the computed value.
 * - One walk both decides what compile time computes and computes it (rules/computation/), into a
 *   `ConstantForm` lowering only maps to a value. What it refuses is reported here. A lambda's
 *   form is lowered from the initializer's checking, which the unit keeps (`bodyOf`).
 * - A constant is checked once, on first demand, and one defined through itself, directly or
 *   through others, is reported at every constant of the cycle, which all stand unchecked
 *   (foundation/structures/memo/entries/); their initializers keep their checking.
 */

import { sameItems } from '../../../../../foundation/structures/equality.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { targetNames } from '../../../../syntax/patterns/readings.ts';
import type { VariableDeclaration } from '../../../../syntax/statements/index.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import type { CheckedConstant } from '../../../check.ts';
import type { ContextReading, ContextRecords } from '../../../contexts/body/pass-records.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { computeConstant, computedValues } from '../../../rules/computation/index.ts';
import type { CheckedBody } from '../../../surface/body/checked-body.ts';
import { formAt, sameForm } from '../../../surface/declared/constants/constant-form.ts';
import type { TargetBinding } from '../../../surface/patterns/checked-pattern.ts';
import { sameNormalFormSpelled } from '../../../types/parts/spellings.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { BodyPasses, type ReadBody } from '../body-passes.ts';

/** What ProgramChecker gives the unit: how to find a constant's module, and to check a value. */
interface ConstantSeams {
  readonly checker: CheckerContext;
  /** The module whose top-level item `declaration` is; undefined for a local variable. */
  readonly moduleOfItem: (declaration: VariableDeclaration) => ModuleId | undefined;
  /**
   * Checks `declaration` in `module` as a value of its own, its initializer against `declared`,
   * then its targets, which take the value apart as a local declaration's do.
   */
  readonly checkConstant: (
    module: ModuleId,
    declaration: VariableDeclaration,
    declared: Type | undefined,
    reading: ContextReading,
  ) => ReadBody;
  /** Checks `value` in `module` as a value of its own, nothing expected of it. */
  readonly checkValue: (module: ModuleId, value: Expression) => CheckedBody;
}

/** What a constant that has no value checks to: the error type, already reported. */
const uncomputed: CheckedConstant = { type: errorType, form: undefined };

/** A top-level declaration checked: its whole value, and what each of its names binds. */
interface CheckedDeclaration {
  readonly whole: CheckedConstant;
  readonly bindings: readonly TargetBinding[];
}

const unchecked: CheckedDeclaration = { whole: uncomputed, bindings: [] };

/** Whether two checks of a declaration give the same constant, and bind its names alike. */
function sameDeclaration(first: CheckedDeclaration, second: CheckedDeclaration): boolean {
  const [one, other] = [first.whole, second.whole];
  const sameWhole =
    sameNormalFormSpelled(one.type, other.type) &&
    (one.form === other.form ||
      (one.form !== undefined && other.form !== undefined && sameForm(one.form, other.form)));
  return sameWhole && sameBindings(first.bindings, second.bindings);
}

const sameBindings = sameItems<TargetBinding>(
  (first, second) =>
    first.name === second.name &&
    sameNormalFormSpelled(first.type, second.type) &&
    sameItems()(first.path, second.path),
);

export class ConstantChecks {
  readonly #seams: ConstantSeams;
  readonly #checks: EntryTable<CheckerNote, VariableDeclaration, CheckedDeclaration, ModuleId>;
  /**
   * Each initializer's checking, kept apart so that a constant's cycle keeps it, and so that a
   * constant whose value checks alike again cuts off there; in two passes (../body-passes.ts), its
   * value and targets read off the provisional one.
   */
  readonly #bodies: BodyPasses<VariableDeclaration, ModuleId>;
  /** Each name checked as a value of its own (`namedValueType`), by its node. */
  readonly #namedValues: EntryTable<CheckerNote, Identifier, Type, ModuleId>;

  constructor(seams: ConstantSeams) {
    this.#seams = seams;
    this.#checks = seams.checker.entries.table({
      name: 'constants',
      compute: (declaration, module) => this.#check(module, declaration),
      equal: sameDeclaration,
      cyclic: {
        standIn: () => unchecked,
        reportMember: (member) => {
          const [name] = member.targets.flatMap(targetNames);
          const module = seams.moduleOfItem(member);
          if (name !== undefined && module !== undefined) {
            seams.checker.report(module, checkerDiagnostics.constantCycle(name.span, name.text));
          }
        },
      },
    });
    this.#bodies = new BodyPasses(seams.checker, {
      name: 'constant bodies',
      check: (declaration, module, reading) => {
        const { checker } = this.#seams;
        const written = declaration.type;
        const declared = written === undefined ? undefined : checker.resolveType(module, written);
        return this.#seams.checkConstant(module, declaration, declared, reading);
      },
    });
    this.#namedValues = seams.checker.entries.table({
      name: 'named values',
      compute: (name, module) => seams.checkValue(module, name).result,
    });
  }

  /** The type `name`, in `module`, checks to as a value of its own: what `const copy = name` gives. */
  namedValueType(module: ModuleId, name: Identifier): Type {
    return this.#namedValues.get(name, module);
  }

  /**
   * The whole value `declaration` checks to, before its targets take it apart; undefined when it
   * isn't a top-level constant.
   */
  constantOf(declaration: VariableDeclaration): CheckedConstant | undefined {
    return this.#checked(declaration)?.whole;
  }

  /**
   * The checking of `declaration`'s initializer, which holds its lambdas (§6.4). It is reached
   * through the constant, so a cycle through it always reaches the constant first.
   */
  bodyOf(declaration: VariableDeclaration): CheckedBody | undefined {
    const module = this.#seams.moduleOfItem(declaration);
    if (module === undefined) {
      return undefined;
    }
    this.#checked(declaration);
    return this.#bodies.final(declaration, module);
  }

  /** What the provisional pass of `declaration`'s initializer recorded; none for a local variable. */
  contextRecordsOf(declaration: VariableDeclaration): ContextRecords | undefined {
    const module = this.#seams.moduleOfItem(declaration);
    return module && this.#bodies.provisional(declaration, module).records;
  }

  /** The checked constant `name` denotes in `module`; undefined when it denotes anything else. */
  constantNamed(module: ModuleId, name: Identifier): CheckedConstant | undefined {
    const entity = this.#seams.checker.bindings.entityOf(module, name);
    if (entity?.kind !== 'variable' || entity.owner.kind !== 'VariableDeclaration') {
      return undefined;
    }
    const checked = this.#checked(entity.owner);
    if (checked === undefined) {
      return undefined;
    }
    const binding = checked.bindings.find((each) => each.name === entity.name);
    const { form } = checked.whole;
    if (binding === undefined || binding.type.kind === 'error') {
      return uncomputed;
    }
    return {
      type: binding.type,
      form:
        form === undefined
          ? undefined
          : formAt(form, binding.path, (type) => this.#seams.checker.fieldsOf(type)),
    };
  }

  #checked(declaration: VariableDeclaration): CheckedDeclaration | undefined {
    const module = this.#seams.moduleOfItem(declaration);
    if (module === undefined) {
      return undefined;
    }
    return this.#checks.get(declaration, module);
  }

  #check(module: ModuleId, declaration: VariableDeclaration): CheckedDeclaration {
    const { checker } = this.#seams;
    const checked = this.#bodies.typed(declaration, module);
    if (checked === undefined) {
      return unchecked;
    }
    const outcome = computeConstant(declaration.initializer, {
      checker,
      owner: { kind: 'constant', declaration },
      body: checked,
      module,
      valueNamed: (name) => this.constantNamed(module, name),
    });
    if (outcome.kind === 'refused') {
      checker.report(module, checkerDiagnostics.notConstant(outcome.part.span, computedValues));
    }
    const form = outcome.kind === 'computed' ? outcome.form : undefined;
    return {
      whole: { type: checked.result, form },
      bindings: checked.targetsOf(declaration),
    };
  }
}
