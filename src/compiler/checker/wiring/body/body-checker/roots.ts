/**
 * Each separately checked body has its own function frame and result. Its root determines which
 * bindings are present initially and which values, including omitted defaults, lowering can enter.
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { Block, VariableDeclaration } from '../../../../syntax/statements/index.ts';
import { blockTail } from '../../../constructs/agreement/agreement.ts';
import {
  declareOwnContext,
  ownContextParameter,
} from '../../../constructs/closures/provided-contexts.ts';
import type { ReturnScope } from '../../../constructs/closures/returns.ts';
import {
  type DefaultsBody,
  defaultsBody,
} from '../../../constructs/declarations/functions/parameters.ts';
import { declareParameter, declareTargets } from '../../../constructs/patterns/targets.ts';
import { initializedType } from '../../../constructs/statements/variables.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { type ContextRecords, readingOf } from '../../../contexts/body/pass-records.ts';
import type { FlowRoot } from '../../../rules/flow/build/index.ts';
import type { CheckedBody } from '../../../surface/body/checked-body.ts';
import { codeParameters } from '../../../surface/declared/parameters.ts';
import type { Type } from '../../../types/type/index.ts';
import { unitType } from '../../../types/type/primitives.ts';

type Finish = (roots: readonly FlowRoot[], type: Type) => CheckedBody;

export class BodyRoots {
  readonly #context: BodyContext;
  readonly #result: ReturnScope;
  readonly #finished: Finish;

  constructor(context: BodyContext, result: ReturnScope, finish: Finish) {
    this.#context = context;
    this.#result = result;
    this.#finished = finish;
  }

  /**
   * What a provisional pass, its body checked, recorded of the contexts it read as declared, the
   * local functions it named as values among them; none for a final one.
   */
  get contextRecords(): ContextRecords | undefined {
    const { provisional, valueCalls } = this.#context;
    return (
      provisional && {
        ...provisional,
        values: [...provisional.values, ...valueCalls.localValues().values()],
      }
    );
  }

  /** Checks a function's body against its parameters and its declared result, if any. */
  checkFunction(body: Block, declaration: FunctionDeclaration): CheckedBody {
    const context = this.#context;
    const { checker, module } = context;
    const written = checker.parametersOf(declaration);
    const own = ownContextParameter(checker, module, declaration, readingOf(context.provisional));
    for (const parameter of written) {
      declareParameter(context, parameter);
    }
    declareOwnContext(context, declaration, own);
    const parameters = codeParameters(written, own);
    const result = this.#result.result(this.#context, () =>
      blockTail(this.#context, body, this.#context.block(body, this.#result.declared)),
    );
    // It runs only with a value for each parameter (surface/body/decisions.ts).
    this.#context.decisions.test(body, {
      holding: parameters.map(({ type }) => type),
      failing: [],
    });
    return this.#finished([{ root: body, parameters }], result);
  }

  /**
   * Parameter defaults share a checking context. A parameter enters scope after its default,
   * so each expression sees the preceding parameters.
   */
  parameterDefaults(): DefaultsBody {
    return defaultsBody({
      expect: (value, declared) => this.#context.expect(value, declared),
      declare: (parameter) => declareParameter(this.#context, parameter),
      finished: (roots) => this.#finished(roots, unitType),
    });
  }

  /** Checks a value of its own, such as a constant's initializer, against the declared result. */
  checkValue(node: Expression): CheckedBody {
    const { declared } = this.#result;
    const type = this.#context.expect(node, declared);
    return this.#finished([{ root: node, parameters: [] }], declared ?? type);
  }

  /** Checks a top-level constant (§5.1): its initializer as `checkValue` does, then its targets. */
  checkConstant(declaration: VariableDeclaration): CheckedBody {
    const value = initializedType(this.#context, declaration, this.#result.declared);
    declareTargets(this.#context, declaration, value);
    return this.#finished([{ root: declaration.initializer, parameters: [] }], value);
  }
}
