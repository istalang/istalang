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
 * - A constant's type and its value are entries apart: a body reading a constant checks against
 *   its type alone (`constantTypeNamed`), so checking a body never computes a value, whose calls
 *   run at build time (orm-foundations design §2) and lower the code they reach, bodies included.
 * - A call computes through the program's evaluator (`ConstantEvaluator`), which runs it only where
 *   everything it reaches is checked clean (checked-clean.ts); its failure, or the lack of an
 *   evaluator, is reported at the call. A module an app reads as data computes no call (§13.2).
 * - A constant is checked once, on first demand, and one defined through itself, directly or
 *   through others, its type or its value, a call's reach included, is reported at every constant
 *   of the cycle, which all stand unchecked (foundation/structures/memo/entries/); their
 *   initializers keep their checking.
 */

import { sameItems } from '../../../../../foundation/structures/equality.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { Call } from '../../../../syntax/expressions/calls/index.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { targetNames } from '../../../../syntax/patterns/readings.ts';
import type { VariableDeclaration } from '../../../../syntax/statements/index.ts';
import type { Identifier, NodeOf } from '../../../../syntax/tree/node.ts';
import type { CheckedConstant } from '../../../check.ts';
import type { ContextReading, ContextRecords } from '../../../contexts/body/pass-records.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import {
  type CallRefusal,
  computed,
  type Outcome,
  refused,
  unknown,
} from '../../../rules/computation/forms.ts';
import { computeConstant, computedValues } from '../../../rules/computation/index.ts';
import type { ConstantCalls } from '../../../rules/computation/scope.ts';
import type { CheckedBody } from '../../../surface/body/checked-body.ts';
import type { FunctionInstance } from '../../../surface/calls/witness-closing/index.ts';
import type {
  CheckedClean,
  ConstantFailure,
} from '../../../surface/declared/constants/constant-evaluator.ts';
import {
  type ConstantForm,
  formAt,
  sameForm,
} from '../../../surface/declared/constants/constant-form.ts';
import type { TargetBinding } from '../../../surface/patterns/checked-pattern.ts';
import { sameNormalFormSpelled } from '../../../types/parts/spellings.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { BodyPasses, type ReadBody } from '../body-passes.ts';
import { checkedCleanOf } from './checked-clean.ts';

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

/** A top-level declaration's type checked: its whole value's, and what each of its names binds. */
interface TypedDeclaration {
  readonly type: Type;
  readonly bindings: readonly TargetBinding[];
}

const untyped: TypedDeclaration = { type: errorType, bindings: [] };

/** Whether two checks of a declaration give the same type, and bind its names alike. */
function sameTyped(first: TypedDeclaration, second: TypedDeclaration): boolean {
  return (
    sameNormalFormSpelled(first.type, second.type) && sameBindings(first.bindings, second.bindings)
  );
}

const sameBindings = sameItems<TargetBinding>(
  (first, second) =>
    first.name === second.name &&
    sameNormalFormSpelled(first.type, second.type) &&
    sameItems()(first.path, second.path),
);

/** Whether two computations of a constant give the same value, or both none. */
function sameValue(first: ConstantForm | undefined, second: ConstantForm | undefined): boolean {
  return (
    first === second || (first !== undefined && second !== undefined && sameForm(first, second))
  );
}

export class ConstantChecks {
  readonly #seams: ConstantSeams;
  /** Each constant's type and its names' (the banner): what a body reading one checks against. */
  readonly #types: EntryTable<CheckerNote, VariableDeclaration, TypedDeclaration, ModuleId>;
  /** Each constant's value, computed once its type checks, its calls run (the banner). */
  readonly #values: EntryTable<
    CheckerNote,
    VariableDeclaration,
    ConstantForm | undefined,
    ModuleId
  >;
  /**
   * Each initializer's checking, kept apart so that a constant's cycle keeps it, and so that a
   * constant whose value checks alike again cuts off there; in two passes (../body-passes.ts), its
   * targets read off the provisional one and its value off the final one, the only one that sees
   * which contexts a called function infers.
   */
  readonly #bodies: BodyPasses<VariableDeclaration, ModuleId>;
  /** Each name checked as a value of its own (`namedValueType`), by its node. */
  readonly #namedValues: EntryTable<CheckerNote, Identifier, Type, ModuleId>;

  constructor(seams: ConstantSeams) {
    this.#seams = seams;
    const { checker } = seams;
    const cyclic = <Answer>(standIn: Answer) => ({
      standIn: () => standIn,
      reportMember: (member: VariableDeclaration) => {
        const [name] = member.targets.flatMap(targetNames);
        const module = seams.moduleOfItem(member);
        if (name !== undefined && module !== undefined) {
          checker.report(module, checkerDiagnostics.constantCycle(name.span, name.text));
        }
      },
    });
    this.#types = checker.entries.table({
      name: 'constants',
      compute: (declaration, module) => this.#typed(module, declaration),
      equal: sameTyped,
      cyclic: cyclic(untyped),
    });
    this.#values = checker.entries.table({
      name: 'constant values',
      compute: (declaration, module) => this.#computed(module, declaration),
      equal: sameValue,
      cyclic: cyclic(undefined),
    });
    this.#bodies = new BodyPasses(checker, {
      name: 'constant bodies',
      check: (declaration, module, reading) => {
        const written = declaration.type;
        const declared = written === undefined ? undefined : checker.resolveType(module, written);
        return this.#seams.checkConstant(module, declaration, declared, reading);
      },
    });
    this.#namedValues = checker.entries.table({
      name: 'named values',
      compute: (name, module) => seams.checkValue(module, name).result,
    });
  }

  /** The type `name`, in `module`, checks to as a value of its own: what `const copy = name` gives. */
  namedValueType(module: ModuleId, name: Identifier): Type {
    return this.#namedValues.get(name, module);
  }

  /**
   * The whole value `declaration` checks to, its type and its computed form, before its targets
   * take it apart; undefined when it isn't a top-level constant.
   */
  constantOf(declaration: VariableDeclaration): CheckedConstant | undefined {
    const module = this.#seams.moduleOfItem(declaration);
    return module === undefined
      ? undefined
      : {
          type: this.#types.get(declaration, module).type,
          form: this.#values.get(declaration, module),
        };
  }

  /**
   * The checking of `declaration`'s initializer, which holds its lambdas (§6.4). It is reached
   * through the constant's type, so a cycle through it always reaches the constant first.
   */
  bodyOf(declaration: VariableDeclaration): CheckedBody | undefined {
    const module = this.#seams.moduleOfItem(declaration);
    if (module === undefined) {
      return undefined;
    }
    this.#types.get(declaration, module);
    return this.#bodies.final(declaration, module);
  }

  /** What the provisional pass of `declaration`'s initializer recorded; none for a local variable. */
  contextRecordsOf(declaration: VariableDeclaration): ContextRecords | undefined {
    const module = this.#seams.moduleOfItem(declaration);
    return module && this.#bodies.provisional(declaration, module).records;
  }

  /**
   * The type of the constant `name` denotes in `module`, never computing its value; undefined when
   * it denotes anything else.
   */
  constantTypeNamed(module: ModuleId, name: Identifier): Type | undefined {
    return this.#binding(module, name)?.binding.type;
  }

  /** The checked constant `name` denotes in `module`; undefined when it denotes anything else. */
  constantNamed(module: ModuleId, name: Identifier): CheckedConstant | undefined {
    const named = this.#binding(module, name);
    if (named === undefined) {
      return undefined;
    }
    const { binding, declaration, module: declaredIn } = named;
    if (binding.type.kind === 'error') {
      return uncomputed;
    }
    const form = this.#values.get(declaration, declaredIn);
    return {
      type: binding.type,
      form:
        form === undefined
          ? undefined
          : formAt(form, binding.path, (type) => this.#seams.checker.fieldsOf(type)),
    };
  }

  /**
   * What `name` binds in `module`, where it names a top-level constant's target: its binding, of
   * the error type where it binds none, and the constant declaring it.
   */
  #binding(module: ModuleId, name: Identifier) {
    const entity = this.#seams.checker.bindings.entityOf(module, name);
    if (entity?.kind !== 'variable' || entity.owner.kind !== 'VariableDeclaration') {
      return;
    }
    const declaration = entity.owner;
    const declaredIn = this.#seams.moduleOfItem(declaration);
    if (declaredIn === undefined) {
      return;
    }
    const { bindings } = this.#types.get(declaration, declaredIn);
    const binding = bindings.find((each) => each.name === entity.name) ?? {
      name: entity.name,
      type: errorType,
      path: [],
    };
    return { binding, declaration, module: declaredIn };
  }

  #typed(module: ModuleId, declaration: VariableDeclaration): TypedDeclaration {
    const checked = this.#bodies.typed(declaration, module);
    return checked === undefined
      ? untyped
      : { type: checked.result, bindings: checked.targetsOf(declaration) };
  }

  #computed(module: ModuleId, declaration: VariableDeclaration): ConstantForm | undefined {
    const { checker } = this.#seams;
    const { type } = this.#types.get(declaration, module);
    if (type.kind === 'error') {
      return undefined;
    }
    const checked = this.#bodies.final(declaration, module);
    const calls = this.#callsIn(module, declaration);
    const outcome = computeConstant(declaration.initializer, {
      checker,
      owner: { kind: 'constant', declaration },
      body: checked,
      module,
      valueNamed: (name) => this.constantNamed(module, name),
      calls,
    });
    if (outcome.kind === 'refused') {
      const { part, why } = outcome;
      checker.report(
        module,
        why === undefined
          ? checkerDiagnostics.notConstant(part.span, computedValues(calls))
          : refusalDiagnostic(part.span, why),
      );
    }
    if (outcome.kind === 'failed') {
      checker.report(module, failureDiagnostic(outcome.part.span, outcome.failure));
    }
    return outcome.kind === 'computed' ? outcome.form : undefined;
  }

  /** How `declaration`, of `module`, computes a call: as data, without running code, or run (calls.ts). */
  #callsIn(module: ModuleId, declaration: VariableDeclaration): ConstantCalls {
    return this.#seams.checker.inputs.isDataModule(module)
      ? { kind: 'data' }
      : {
          kind: 'run',
          run: (call, instance, args) =>
            this.#run(
              call,
              instance,
              args,
              checkedCleanOf(this.#seams.checker, module, declaration),
            ),
        };
  }

  /**
   * What calling `instance` with `args` at `call` computes: what the program's evaluator gives, a
   * failure reported at the call, or nothing new where what it reaches isn't `checkedClean`.
   */
  #run(
    call: Call,
    instance: FunctionInstance,
    args: readonly ConstantForm[],
    checkedClean: CheckedClean,
  ): Outcome {
    const evaluator = this.#seams.checker.constantEvaluator;
    if (evaluator === undefined) {
      return refused(call, { kind: 'unevaluated' });
    }
    const evaluation = evaluator.evaluate(instance, args, checkedClean);
    if ('reachesMistake' in evaluation) {
      return unknown;
    }
    return 'form' in evaluation ? computed(evaluation.form) : failed(call, evaluation.failure);
  }
}

/** What a constant that has no value checks to: the error type, already reported. */
const uncomputed: CheckedConstant = { type: errorType, form: undefined };

/** The diagnostic a call's run `failure` is reported by, at `span`. */
function failureDiagnostic(span: NodeOf<string>['span'], failure: ConstantFailure) {
  switch (failure.kind) {
    case 'panicked':
      return checkerDiagnostics.constantCallPanicked(span, failure.message, failure.trace);
    case 'refused':
      return checkerDiagnostics.constantCallRefused(span, failure.capability, failure.trace);
    case 'outOfFuel':
      return checkerDiagnostics.constantCallOutOfFuel(span, failure.trace);
    case 'unconvertible':
      return checkerDiagnostics.constantCallUnconvertible(span, failure.what);
    default: {
      const unhandled: never = failure;
      return unhandled;
    }
  }
}

/** The diagnostic a call refused before it runs is reported by, at `span`. */
function refusalDiagnostic(span: NodeOf<string>['span'], why: CallRefusal) {
  switch (why.kind) {
    case 'unevaluated':
      return checkerDiagnostics.constantCallUnevaluated(span);
    case 'dataModule':
      return checkerDiagnostics.dataModuleCall(span);
    case 'instanceResult':
      return checkerDiagnostics.constantCallResult(span, typeText(why.type));
    case 'openInstance':
      return checkerDiagnostics.constantCallOpen(span);
    default: {
      const unhandled: never = why;
      return unhandled;
    }
  }
}

function failed(part: NodeOf<string>, failure: ConstantFailure): Outcome {
  return { kind: 'failed', part, failure };
}
