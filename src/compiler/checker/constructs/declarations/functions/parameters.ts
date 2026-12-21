/**
 * Functions' parameters (§6.1), each function's computed once: their types, and the checked body
 * of their defaults.
 *
 * - A parameter's type is its annotation. Only a parameter with a default and no annotation takes
 *   its type from its default, typed alone: its default checked after the parameters before it,
 *   each typed alone too, so a default reading an earlier field (`f = fn(a: A) -> Int: a.x`)
 *   reaches that field's type only, never the later ones waiting on it. The defaults are checked
 *   together apart, against those types, when their diagnostics or lowering ask: checking a
 *   default again to type its parameter reports nothing new, a diagnostic made twice at one place
 *   being one. Choosing a call therefore never checks the defaults of a function it doesn't choose.
 * - A default reaching its own parameter's type through calls or its own struct is a cycle,
 *   reported at the function, whose parameters then stand as written, a type taken from a default
 *   read as the error type (foundation/structures/memo/entries/); its defaults keep their checking.
 *   Read meanwhile, by a constant a default builds, they are none yet (`defaultsOf`): a stand-in
 *   would answer for every member of such a cycle, whose defaults must stay checked.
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
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { contextEntity } from '../../../../binder/entities/implicit-parameters.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import {
  defaultValuesOf,
  type Parameter,
  parameterNames,
  parameterSite,
} from '../../../../syntax/expressions/closures/parameters.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import { nodesUnder } from '../../../../syntax/tree/traversal.ts';
import type { ContextParameter, SignatureParameter } from '../../../check.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { FlowRoot } from '../../../rules/flow/build/index.ts';
import type { CheckedBody } from '../../../surface/body/checked-body.ts';
import { childrenRunning } from '../../../surface/body/sugars.ts';
import { contextOf } from '../../../surface/declared/contexts.ts';
import { sameNormalFormSpelled } from '../../../types/parts/spellings.ts';
import type { RestSlot } from '../../../types/type/functions/function-types.ts';
import { plainValue } from '../../../types/type/functions/passing.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import {
  type DefaultValues,
  declaredParameters,
  writtenParameters,
  writtenPassing,
  writtenTypeOf,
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
      const parameter = {
        node,
        type,
        passing: writtenPassing(node),
        rest: undefined,
      };
      declared.push(parameter);
      checking.declare(parameter);
    },
    checked: (values) =>
      checking.finished(values.map((root) => ({ root, parameters: before.get(root) ?? [] }))),
  };
}

/**
 * Each function's solved `__context` (§6.1, contexts.ts), reported once. An answer alike to the one
 * before, by its node and its type as spelled, cuts an edit off. A cycle reaching it, which no clause
 * a function writes makes today, reads its holder as the error type.
 */
function contextParameters(
  checker: CheckerContext,
): EntryTable<CheckerNote, FunctionDeclaration, ContextParameter | undefined> {
  return checker.entries.table({
    name: 'context parameters',
    compute: (declaration) => contextOf(checker, checker.moduleOf(declaration), declaration),
    equal: sameContext,
    cyclic: {
      standIn: (declaration) => ({
        node: contextEntity(checker.moduleOf(declaration), declaration).owner,
        type: errorType,
        passing: plainValue,
        rest: undefined,
      }),
    },
  });
}

/** Whether two solved contexts are the same holder, typed alike, or both none. */
function sameContext(
  first: ContextParameter | undefined,
  second: ContextParameter | undefined,
): boolean {
  return first === undefined || second === undefined
    ? first === second
    : first.node === second.node && sameNormalFormSpelled(first.type, second.type);
}

interface ParameterUnit {
  readonly checker: CheckerContext;
  /** What `check` gives of a fresh body checking `declaration`'s defaults. */
  readonly withDefaults: <Result>(
    declaration: FunctionDeclaration,
    check: (body: DefaultsBody) => Result,
  ) => Result;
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
  readonly #contexts: EntryTable<CheckerNote, FunctionDeclaration, ContextParameter | undefined>;
  /** The type each parameter writing none takes from its default, in its function (the banner). */
  readonly #defaulted: EntryTable<CheckerNote, Parameter, Type, FunctionDeclaration>;
  /** Each function's defaults, checked against its parameters' types; none in a cycle. */
  readonly #defaults: EntryTable<CheckerNote, FunctionDeclaration, CheckedBody | undefined>;
  /** Whether each function's defaults end: no only for a member of a cycle of them (the banner). */
  readonly #ends: EntryTable<CheckerNote, FunctionDeclaration, boolean>;

  constructor(unit: ParameterUnit) {
    this.#unit = unit;
    const { checker } = unit;
    // A cycle running through a parameter its default types is that parameter's, which
    // `#defaulted` reports naming it, before or after this member: one cycle, one report.
    const reportMember = (member: FunctionDeclaration) => {
      if (
        !member.parameters.some((each) => each.kind === 'Parameter' && this.#typedOnCycle(each))
      ) {
        checker.report(
          checker.moduleOf(member),
          checkerDiagnostics.defaultCycle(member.name.span, member.name.text),
        );
      }
    };
    this.#contexts = contextParameters(checker);
    this.#types = checker.entries.table({
      name: 'parameters',
      compute: (declaration) =>
        declaredParameters(checker, checker.moduleOf(declaration), declaration, (node) =>
          this.#defaulted.get(node, declaration),
        ),
      equal: sameParameters,
      // A cycle through a function's parameter types runs through a parameter typed by its default,
      // its one read that can cycle, which reports it, naming the parameter.
      cyclic: {
        standIn: (declaration) =>
          writtenParameters(checker, checker.moduleOf(declaration), declaration),
      },
    });
    // A default reaching its own function's defaults, `retries = o.retries` for a constant `o`
    // built by the struct, has nothing checked to read: readers take none, as for no defaults.
    this.#defaults = checker.entries.table({
      name: 'parameter defaults',
      compute: (declaration): CheckedBody | undefined => this.#checkDefaults(declaration),
      cyclic: { standIn: () => undefined, reportMember },
    });
    this.#defaulted = checker.entries.table({
      name: 'defaulted parameter',
      compute: (parameter, declaration) => this.#defaultedType(declaration, parameter),
      cyclic: {
        standIn: () => errorType,
        // Writing the parameter's type ends such a cycle, so the report names the parameter.
        reportMember: (parameter, declaration) =>
          checker.report(
            checker.moduleOf(declaration),
            checkerDiagnostics.defaultCycle(
              parameterSite(parameter).span,
              declaration.name.text,
              parameter.name?.text,
            ),
          ),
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

  contextParameterOf(declaration: FunctionDeclaration): ContextParameter | undefined {
    return this.#contexts.get(declaration);
  }

  /** The type `parameter`, writing none, takes from its default (the banner). */
  defaultedTypeOf(declaration: FunctionDeclaration, parameter: Parameter): Type {
    return this.#defaulted.get(parameter, declaration);
  }

  /**
   * Whether `parameter`'s typing by its default lies on a cycle, still running or done (the
   * entries' order-dependent reads, entries/index.ts).
   */
  #typedOnCycle(parameter: Parameter): boolean {
    return this.#defaulted.running(parameter) || this.#defaulted.onCycle(parameter);
  }

  /**
   * Whether `parameter`'s default is being checked now to type it (the entries' order-dependent
   * reads, entries/index.ts).
   */
  typingDefaultOf(parameter: Parameter): boolean {
    return this.#defaulted.running(parameter);
  }

  /**
   * Whether a function's defaults are being checked to type its parameters (the entries'
   * order-dependent reads, entries/index.ts).
   */
  typingDefaults(): boolean {
    return this.#defaulted.anyRunning();
  }

  /**
   * The checked defaults of `declaration`; none, without an entry, where it writes none, or where
   * they never end, reaching themselves (5112). While they are being checked, what reads them (a
   * constant its default builds) reads none, as the types read through their own stand-in.
   */
  defaultsOf(declaration: FunctionDeclaration): CheckedBody | undefined {
    const checked = this.#checkedDefaults(declaration);
    return checked !== undefined && this.#ends.get(declaration) ? checked : undefined;
  }

  #checkedDefaults(declaration: FunctionDeclaration): CheckedBody | undefined {
    return defaultValuesOf(declaration.parameters).length === 0
      ? undefined
      : this.#defaults.get(declaration);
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
      defaultValuesOf(declaration.parameters).flatMap((value) => nodesRunningUnder(value, checked)),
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

  /**
   * The defaults of a function, each checked against its parameter's written type, or as it typed
   * its parameter where it writes none.
   */
  #checkDefaults(declaration: FunctionDeclaration): CheckedBody {
    const values = defaultValuesOf(declaration.parameters);
    const parameters = this.parametersOf(declaration);
    return this.#unit.withDefaults(declaration, (body) => {
      for (const parameter of parameters) {
        const { node } = parameter;
        if (node.defaultValue !== undefined) {
          const written = this.#writtenType(declaration, node);
          body.check(node.defaultValue, written === undefined ? undefined : parameter.type);
        }
        body.declare(node, parameter.type);
      }
      return body.checked(values);
    });
  }

  /**
   * The type `parameter`'s default gives it: the default checked after the parameters before it,
   * each typed alone (`#typeAlone`).
   */
  #defaultedType(declaration: FunctionDeclaration, parameter: Parameter): Type {
    const { defaultValue } = parameter;
    if (defaultValue === undefined) {
      return unreachable('Only a parameter with a default takes its type from it.');
    }
    const written = declaration.parameters.filter(
      (node): node is Parameter => node.kind === 'Parameter',
    );
    const before = parametersRead(
      this.#unit.checker,
      declaration,
      defaultValue,
      written.slice(0, written.indexOf(parameter)),
    );
    return this.#unit.withDefaults(declaration, (body) => {
      for (const node of before) {
        body.declare(node, this.#typeAlone(declaration, node));
      }
      return body.check(defaultValue, undefined);
    });
  }

  /** `node`'s type as written, else as its default alone gives it, else the error type. */
  #typeAlone(declaration: FunctionDeclaration, node: Parameter): Type {
    return (
      this.#writtenType(declaration, node) ??
      (node.defaultValue === undefined ? errorType : this.#defaulted.get(node, declaration))
    );
  }

  /** The type `node` writes, or its pattern or role gives; undefined where its default gives it. */
  #writtenType(declaration: FunctionDeclaration, node: Parameter): Type | undefined {
    const { checker } = this.#unit;
    const module = checker.moduleOf(declaration);
    return writtenTypeOf(checker, module, node, (written) => checker.resolveType(module, written));
  }
}

/** `node` and what under it runs where it stands, as `checked` (`childrenRunning`). */
function nodesRunningUnder(node: SyntaxNode, checked: CheckedBody): readonly SyntaxNode[] {
  return [
    node,
    ...childrenRunning(node, checked.coreOf).flatMap((child) => nodesRunningUnder(child, checked)),
  ];
}

/**
 * Those of `parameters`, the ones before a default of `declaration`, that the default `value` names:
 * only they are declared to type it, each typed alone, so a default never types a parameter it
 * doesn't read, one whose own default may be typing now (§6.1).
 */
function parametersRead(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
  value: Expression,
  parameters: readonly Parameter[],
): readonly Parameter[] {
  const module = checker.moduleOf(declaration);
  const named = new Set(
    nodesUnder(checker.inputs.treeOf(module), value).flatMap((node) => {
      const entity =
        node.kind === 'Identifier' ? checker.bindings.entityOf(module, node) : undefined;
      return entity?.kind === 'variable' ? [entity.name] : [];
    }),
  );
  return parameters.filter((each) => parameterNames(each).some((name) => named.has(name)));
}
