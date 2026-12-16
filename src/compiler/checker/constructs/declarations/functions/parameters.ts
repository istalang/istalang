/**
 * Functions' parameters (§6.1), each function's computed once: their types, and the checked body
 * of their defaults.
 *
 * - A parameter's type is its annotation. Only a parameter with a default and no annotation takes
 *   its type from its default, so only then do the types need the defaults checked; otherwise the
 *   defaults are checked apart, when their diagnostics or lowering ask. Choosing a call therefore
 *   never checks the defaults of a function it doesn't choose.
 * - A default reaching its own function through calls, while that function's types wait on it, is a
 *   cycle, reported at the function, whose parameters then stand as written, a type taken from a
 *   default read as the error type (foundation/structures/memo/entries/); its defaults keep their
 *   checking. Read meanwhile, by a constant a default builds, they are none yet (`defaultsOf`): a
 *   stand-in would answer for every member of such a cycle, whose defaults must stay checked.
 * - A default building its own declaration with a parameter left to its default (decision 9), as
 *   `retries = Order{id: "x"}.retries` or `fn f(x: Int = f())`, would compute that default again
 *   before it ends: the defaults ending table follows each call a default makes while it computes
 *   to the defaults it leaves parameters to, and a cycle there is reported at the function (5112).
 *   A call inside a lambda the default builds counts for nothing, called there or not (decision
 *   10). A default reading its own defaults through a constant is the same report, from the
 *   defaults table.
 */

import { sameItems } from '../../../../../foundation/structures/equality.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { defaultValuesOf, writesType } from '../../../../syntax/expressions/closures/parameters.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { SignatureParameter } from '../../../check.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { FlowRoot } from '../../../rules/flow/build/index.ts';
import type { CheckedBody } from '../../../surface/body/checked-body.ts';
import { childrenRunning } from '../../../surface/body/sugars.ts';
import { sameNormalFormSpelled } from '../../../types/parts/spellings.ts';
import type { RestSlot } from '../../../types/type/functions/function-types.ts';
import type { Type } from '../../../types/type/index.ts';
import {
  type DefaultValues,
  declaredParameters,
  takenParametersOf,
  writtenParameters,
  writtenPassing,
} from './signatures.ts';

/** A body in which a function's defaults are checked, and what checking `values` found. */
export interface DefaultsBody extends DefaultValues {
  readonly checked: (values: readonly Expression[]) => CheckedBody;
}

/** What a body checking defaults does: check a value, declare a parameter, finish. */
interface DefaultsChecking {
  readonly expect: (value: Expression, declared: Type | undefined) => Type;
  readonly declare: (parameter: SignatureParameter) => void;
  readonly finished: (roots: readonly FlowRoot[]) => CheckedBody;
}

/**
 * A body checking a function's defaults through `checking`, each default seeing the parameters
 * declared before it, and its flow taking them, as a call leaving it out runs it with them.
 */
export function defaultsBody(checking: DefaultsChecking): DefaultsBody {
  const declared: SignatureParameter[] = [];
  const before = new Map<Expression, readonly SignatureParameter[]>();
  return {
    check: (value, type) => {
      before.set(value, [...declared]);
      return checking.expect(value, type);
    },
    declare: (node, type) => {
      // A rest parameter before a default, which only a callback may follow (§6.1), is read as
      // the array it collected.
      const parameter = { node, type, passing: writtenPassing(node), rest: undefined };
      declared.push(parameter);
      checking.declare(parameter);
    },
    checked: (values) =>
      checking.finished(values.map((root) => ({ root, parameters: before.get(root) ?? [] }))),
  };
}

interface ParameterUnit {
  readonly checker: CheckerContext;
  /** What `check` gives of a fresh body checking `declaration`'s defaults. */
  readonly withDefaults: <Result>(
    declaration: FunctionDeclaration,
    check: (body: DefaultsBody) => Result,
  ) => Result;
}

interface Checked {
  readonly parameters: readonly SignatureParameter[];
  readonly defaults: CheckedBody | undefined;
}

/** Whether two lists of parameters are the same nodes, each typed and passed alike. */
const sameParameters = sameItems<SignatureParameter>(
  (first, second) =>
    first.node === second.node &&
    first.passing === second.passing &&
    sameNormalFormSpelled(first.type, second.type) &&
    sameRest(first.rest, second.rest),
);

function sameRest(first: RestSlot | undefined, second: RestSlot | undefined): boolean {
  if (first?.kind === 'array') {
    return second?.kind === 'array' && sameNormalFormSpelled(first.item, second.item);
  }
  return first?.kind === second?.kind;
}

export class Parameters {
  readonly #unit: ParameterUnit;
  /** Each function's parameters; a function's whose defaults reach them stand as written. */
  readonly #types: EntryTable<CheckerNote, FunctionDeclaration, readonly SignatureParameter[]>;
  /** The defaults of a function whose parameters all declare their types; none in a cycle. */
  readonly #defaults: EntryTable<CheckerNote, FunctionDeclaration, CheckedBody | undefined>;
  /** Types and defaults together, for a function whose types wait on a default. */
  readonly #together: EntryTable<CheckerNote, FunctionDeclaration, Checked>;
  /** Whether each function's defaults end: no only for a member of a cycle of them (the banner). */
  readonly #ends: EntryTable<CheckerNote, FunctionDeclaration, boolean>;

  constructor(unit: ParameterUnit) {
    this.#unit = unit;
    const { checker } = unit;
    const reportMember = (member: FunctionDeclaration) =>
      checker.report(
        checker.moduleOf(member),
        checkerDiagnostics.defaultCycle(member.name.span, member.name.text),
      );
    this.#types = checker.entries.table({
      name: 'parameters',
      compute: (declaration) =>
        typesWaitOnDefaults(declaration)
          ? this.#together.get(declaration).parameters
          : declaredParameters(checker, checker.moduleOf(declaration), declaration, undefined),
      equal: sameParameters,
      cyclic: {
        standIn: (declaration) =>
          writtenParameters(checker, checker.moduleOf(declaration), declaration),
        reportMember,
      },
    });
    // A default reaching its own function's defaults, `retries = o.retries` for a constant `o`
    // built by the struct, has nothing checked to read: readers take none, as for no defaults.
    this.#defaults = checker.entries.table({
      name: 'parameter defaults',
      compute: (declaration): CheckedBody | undefined => this.#checkDefaults(declaration),
      cyclic: { standIn: () => undefined, reportMember },
    });
    this.#together = checker.entries.table({
      name: 'parameters with defaults',
      compute: (declaration): Checked => {
        const module = checker.moduleOf(declaration);
        return this.#unit.withDefaults(declaration, (body) => {
          const parameters = declaredParameters(checker, module, declaration, body);
          return {
            parameters,
            defaults: body.checked(defaultValuesOf(takenParametersOf(declaration))),
          };
        });
      },
    });
    this.#ends = checker.entries.table({
      name: 'defaults ending',
      compute: (declaration) => this.#endsOf(declaration),
      cyclic: { standIn: () => false, reportMember },
    });
  }

  parametersOf(declaration: FunctionDeclaration): readonly SignatureParameter[] {
    return this.#types.get(declaration);
  }

  /** Whether a function's defaults are being checked to type its parameters. */
  typingDefaults(): boolean {
    return this.#together.anyRunning();
  }

  /**
   * The checked defaults of `declaration`; none, without an entry, where it writes none, or where
   * they never end, reaching themselves (5112). Those its types wait on are checked with its types, and are none
   * yet while those are being checked: what reads them then (a constant its default builds) reads
   * no defaults, as the types read through their own stand-in.
   */
  defaultsOf(declaration: FunctionDeclaration): CheckedBody | undefined {
    const checked = this.#checkedDefaults(declaration);
    return checked !== undefined && this.#ends.get(declaration) ? checked : undefined;
  }

  #checkedDefaults(declaration: FunctionDeclaration): CheckedBody | undefined {
    if (defaultValuesOf(takenParametersOf(declaration)).length === 0) {
      return undefined;
    }
    if (typesWaitOnDefaults(declaration)) {
      this.parametersOf(declaration);
      return this.#together.running(declaration)
        ? undefined
        : this.#together.get(declaration).defaults;
    }
    return this.#defaults.get(declaration);
  }

  /**
   * Whether `declaration`'s defaults end: each call they make while they compute, leaving
   * parameters to defaults, runs those defaults too, so a cycle of them answers no, for each of its
   * members alone, reported; what a callee answers is not read, so a function only calling into a
   * cycle answers yes, the cycle reported at its members. It computes only yes: no is the cycle's
   * stand-in, which every member of the cycle keeps as its answer.
   */
  #endsOf(declaration: FunctionDeclaration): boolean {
    const checked = this.#checkedDefaults(declaration);
    if (checked === undefined) {
      return true;
    }
    const running = new Set<NodeOf<string>>(
      defaultValuesOf(takenParametersOf(declaration)).flatMap((value) =>
        nodesRunningUnder(value, checked),
      ),
    );
    for (const made of checked.madeCalls()) {
      const { call } = made;
      if (
        made.kind === 'call' &&
        running.has(made.site) &&
        call.kind === 'function' &&
        call.binding.some((source) => source.kind === 'default')
      ) {
        this.#ends.get(call.function);
      }
    }
    return true;
  }

  /** The defaults of a function whose parameters all declare their types, checked against them. */
  #checkDefaults(declaration: FunctionDeclaration): CheckedBody {
    const values = defaultValuesOf(takenParametersOf(declaration));
    const parameters = this.parametersOf(declaration);
    return this.#unit.withDefaults(declaration, (body) => {
      for (const parameter of parameters) {
        const { defaultValue } = parameter.node;
        if (defaultValue !== undefined) {
          body.check(defaultValue, parameter.type);
        }
        body.declare(parameter.node, parameter.type);
      }
      return body.checked(values);
    });
  }
}

/** Whether a parameter takes its type from its default, writing none (`writesType`). */
function typesWaitOnDefaults(declaration: FunctionDeclaration): boolean {
  return declaration.parameters.some(
    (parameter) =>
      parameter.kind === 'Parameter' &&
      parameter.defaultValue !== undefined &&
      !writesType(parameter),
  );
}

/** `node` and what under it runs where it stands, as `checked` (`childrenRunning`). */
function nodesRunningUnder(node: SyntaxNode, checked: CheckedBody): readonly SyntaxNode[] {
  return [
    node,
    ...childrenRunning(node, checked.coreOf).flatMap((child) => nodesRunningUnder(child, checked)),
  ];
}
