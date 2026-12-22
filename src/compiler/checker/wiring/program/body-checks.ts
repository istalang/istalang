/**
 * How the program's checker checks a body of each kind (wiring/body/body-kinds.ts): a function's,
 * in the pass its context reading names (constructs/declarations/functions/functions.ts); a value's
 * of its own, a constant's or an annotation's; one checked within a function, its defaults; each by
 * a body checker of its own, again until its loops' turns settle (constructs/narrowing/loop-turns.ts).
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ContextConstantDeclaration } from '../../../syntax/declarations/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Annotation } from '../../../syntax/items.ts';
import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import { awaits } from '../../../syntax/tokens/words/qualifiers.ts';
import type { PassedBodies, ReadBody } from '../../constructs/declarations/body-passes.ts';
import type { DefaultsBody } from '../../constructs/declarations/functions/parameters.ts';
import { settledChecks } from '../../constructs/narrowing/loop-turns.ts';
import type { ContextReading, ContextRecords } from '../../contexts/body/pass-records.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import type { Type } from '../../types/type/index.ts';
import { BodyChecker } from '../body/body-checker/index.ts';
import type { BodyRoots } from '../body/body-checker/roots.ts';
import type { BodyKind } from '../body/body-kinds.ts';

export class BodyChecks {
  readonly #checker: CheckerContext;

  constructor(checker: CheckerContext) {
    this.#checker = checker;
  }

  /**
   * Checks a function's body, which must produce `declaredResult` if given, reading contexts as
   * `reading` says.
   */
  checkFunction(
    module: ModuleId,
    declaration: FunctionDeclaration,
    declaredResult: Type | undefined,
    reading: ContextReading,
  ): ReadBody {
    const isAsync = awaits(declaration.qualifiers);
    const body =
      this.#checker.inputs.bodyOf(module, declaration) ??
      unreachable('A function with no body had its body checked.');
    const kind: BodyKind = { kind: 'function', declaration, isAsync, declaredResult, reading };
    return this.#checked(module, kind, (roots) =>
      read(roots, roots.checkFunction(body, declaration)),
    );
  }

  /**
   * What `check` gives of a body checking a value of its own: a constant's, an annotation's, or
   * one checked `within` a function, its defaults or a context constant's initializer.
   */
  valueBody<Result>(
    module: ModuleId,
    value: Omit<Extract<BodyKind, { readonly kind: 'value' }>, 'kind'>,
    check: (roots: BodyRoots) => Result,
  ): Result {
    return this.#checked(module, { kind: 'value', ...value }, check);
  }

  /** `value`, a name checked in `module` as a value of its own, once, every context solved. */
  readonly checkValue = (module: ModuleId, value: Expression): CheckedBody =>
    this.valueBody(module, { declaredResult: undefined, reading: 'solved' }, (roots) =>
      roots.checkValue(value),
    );

  /** The values of annotations, each checked as `valueBody` says, nothing expected of it. */
  readonly annotationBodies: PassedBodies<Annotation, ModuleId> = {
    name: 'annotation bodies',
    check: ({ value }, module, reading) =>
      this.valueBody(module, { declaredResult: undefined, reading }, (roots) =>
        read(roots, roots.checkValue(value)),
      ),
  };

  /** A context constant's initializer, in `module`, checked as `valueBody` says. */
  checkInitializer(
    module: ModuleId,
    declared: Type | undefined,
    within: ContextConstantDeclaration,
    reading: ContextReading,
  ): ReadBody {
    return this.valueBody(module, { declaredResult: declared, within, reading }, (roots) =>
      read(roots, roots.checkValue(within.initializer)),
    );
  }

  /** A top-level constant of `module`, checked as `valueBody` says against `declared`. */
  checkConstant(
    module: ModuleId,
    declaration: VariableDeclaration,
    declared: Type | undefined,
    reading: ContextReading,
  ): ReadBody {
    return this.valueBody(module, { declaredResult: declared, reading }, (roots) =>
      read(roots, roots.checkConstant(declaration)),
    );
  }

  /** What `check` gives of the body a function's defaults are checked in, each seeing those before it. */
  withDefaults<Result>(
    declaration: FunctionDeclaration,
    reading: ContextReading,
    check: (body: DefaultsBody, records: () => ContextRecords | undefined) => Result,
  ): Result {
    const module = this.#checker.moduleOf(declaration);
    return this.valueBody(
      module,
      { declaredResult: undefined, within: declaration, reading },
      (roots) => check(roots.parameterDefaults(), () => roots.contextRecords),
    );
  }

  /** What `check` gives of a body of `kind` in `module` (the banner). */
  #checked<Result>(module: ModuleId, kind: BodyKind, check: (roots: BodyRoots) => Result): Result {
    const checker = this.#checker;
    return settledChecks(
      checker.typeRules,
      (work, keeps) => checker.entries.tentatively(work, keeps),
      (turns) => check(new BodyChecker(checker, module, kind, turns).roots),
    );
  }
}

/** `body`, checked from `roots`, with what its pass recorded. */
function read(roots: BodyRoots, body: CheckedBody): ReadBody {
  return { body, records: roots.contextRecords };
}
