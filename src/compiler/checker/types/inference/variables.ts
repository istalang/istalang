/**
 * A call's type variables (§8.1): one per type parameter it infers, a key of its own, so they stay
 * apart from the same declaration's parameters standing rigid where the call is written, as a
 * generic function's own call inside its body has them (`fn flip<A, B>` calling `flip(b, a)`
 * gives its variable for `A` the rigid `B`, never itself). Matching, bounds and settling read the
 * variables; what an inference tells its callers reads the parameters again (`restored`).
 *
 * A variable stands for its parameter at the call's site (`Variable`, of the parameter's origin):
 * one per parameter and site, made once, so the calls one system joins (system/index.ts) each have
 * their own, as `pair(id(1), id("a"))` has two `T`s, while what inferences make of them is bounded
 * by the program's call sites however often one is inferred. An inference with no site of its own
 * (a trait requirement's instantiation) has one variable per parameter. A variable keeps what its
 * parameter is: a member parameter's union, which it carries (`within`), its own parameters made
 * variables too. What the program declares of a parameter (its constraints, its union, the module
 * declaring it) is read for its variable through the parameter it stands for (`origin.standing`).
 *
 * An expression's variable, a constraint scope's placeholder
 * (../../constructs/agreement/placeholders.ts), stands for no parameter: an inference given one
 * infers that variable itself, named by it.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import { unionStoodFor } from '../conditions/reading/open-bounds.ts';
import type { Fitting } from '../fitting/fit/index.ts';
import { type Substitution, substitute } from '../parts/substitution.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import {
  type FieldExpectations,
  type OpenKey,
  type ParameterKey,
  parameterType,
  type Type,
  type Variable,
  type VariableSite,
  type VariableType,
  variableOf,
  variableType,
} from '../type/index.ts';
import type { InferenceSite } from './matching.ts';
import type { Settling } from './settling/settle.ts';

/**
 * Each parameter's variables, by the node of the site they stand at, a call's or an agreement's.
 */
const variablesAt = {
  at: new WeakMap<NodeOf<string>, Map<ParameterKey, Variable>>(),
  agreeing: new WeakMap<NodeOf<string>, Map<ParameterKey, Variable>>(),
};

/** Each parameter's one variable for inferences with no site of their own. */
const unsitedVariables = new WeakMap<ParameterKey, Variable>();

/** The variable standing for `parameter` while what stands at `site` infers it. */
function variableAt(parameter: ParameterKey, site: VariableSite): Variable {
  const made = () => variableOf({ of: 'parameter', standing: parameter, site });
  if (site.kind === 'unsited') {
    return memo(unsitedVariables, parameter, made);
  }
  const atSite = memo(variablesAt[site.kind], site.node, () => new Map<ParameterKey, Variable>());
  return memo(atSite, parameter, made);
}

/** Where an inference's variables stand (`InferenceSite`). */
export function variableSiteOf({ site, isAgreeing }: InferenceSite): VariableSite {
  if (site === undefined) {
    return { kind: 'unsited' };
  }
  return { kind: isAgreeing === true ? 'agreeing' : 'at', node: site };
}

/**
 * Whether `type` is a placeholder (i2-scope.md §3): the type of an expression a constraint scope
 * checks once it knows what is expected of it.
 */
export function isPlaceholder(type: Type | undefined): type is VariableType {
  return type?.kind === 'variable' && isPlaceholderKey(type.variable);
}

/**
 * Whether every variable `type` mentions is a placeholder, which reads as `_` where a type is
 * shown, as an argument no type of its own is known for does.
 */
export function mentionsOnlyPlaceholders(type: Type): boolean {
  return openKeysIn(type).every((key) => key.kind !== 'Variable' || isPlaceholderKey(key));
}

/** Whether `key` is a placeholder's: a variable no type parameter stands for. */
function isPlaceholderKey(key: OpenKey): key is Variable {
  return key.kind === 'Variable' && key.origin.of !== 'parameter';
}

/**
 * Whether `key` is an expression's placeholder, standing for a value an expression produces; an
 * expected anonymous struct's fields (`anonymousStructFields`) guides construction but produces no
 * value of its own.
 */
export function producesValue(key: OpenKey): boolean {
  return key.kind === 'Variable' && key.origin.of === 'expression';
}

/**
 * The fields an assignment target expects of a placeholder for its anonymous struct; undefined
 * otherwise.
 */
export function anonymousStructFields(key: OpenKey): FieldExpectations | undefined {
  return key.kind === 'Variable' && key.origin.of === 'fields' ? key.origin.fields : undefined;
}

/**
 * Where a call's variable stands and the parameter it infers there: the call, literal or function
 * named as a value; undefined for an unsited variable, a placeholder or a parameter.
 */
export function sitedVariable(
  key: OpenKey | undefined,
): { readonly node: NodeOf<string>; readonly standing: ParameterKey } | undefined {
  const origin = key?.kind === 'Variable' ? key.origin : undefined;
  return origin?.of === 'parameter' && origin.site.kind === 'at'
    ? { node: origin.site.node, standing: origin.standing }
    : undefined;
}

/** Whether `type` mentions a variable, of any system. */
export function mentionsAnyVariable(type: Type): boolean {
  return openKeysIn(type).some((key) => key.kind === 'Variable');
}

export class CallVariables {
  readonly #fitting: Fitting;
  /** What each inferred key reads as while inferring: its variable, as a type. */
  readonly #renaming = new Map<OpenKey, VariableType>();
  /** What each variable infers. */
  readonly #inferred = new Map<Variable, OpenKey>();
  /**
   * The node of the call, literal or function value inferring, if it has one: where its bounds come
   * from.
   */
  readonly site: NodeOf<string> | undefined;

  /**
   * `site` is the call's own, if it has one; unsited, each parameter has one variable (the banner).
   */
  constructor(inferred: Iterable<OpenKey>, fitting: Fitting, site: VariableSite) {
    this.#fitting = fitting;
    this.site = site.kind === 'unsited' ? undefined : site.node;
    const unions = new Map<ParameterKey, Type>();
    for (const key of inferred) {
      const variable = key.kind === 'Variable' ? key : variableAt(key, site);
      this.#inferred.set(variable, key);
      this.#renaming.set(key, variableType(variable));
      const union =
        key.kind === 'Variable' ? undefined : unionStoodFor(parameterType(key), fitting);
      if (union !== undefined && key.kind !== 'Variable') {
        unions.set(key, union);
      }
    }
    for (const [parameter, union] of unions) {
      const variable = this.#renaming.get(parameter);
      if (variable !== undefined) {
        this.#renaming.set(parameter, variableType(variable.variable, this.freshened(union)));
      }
    }
  }

  /** The variable inferring `key`; undefined for a key the call doesn't infer. */
  variableOf(key: OpenKey): Variable | undefined {
    return this.#renaming.get(key)?.variable;
  }

  /** The variable inferring `key`, as a type. */
  typeOf(key: OpenKey): VariableType | undefined {
    return this.#renaming.get(key);
  }

  /** What `variable` infers; undefined for a variable of another call, or a parameter. */
  parameterOf(variable: OpenKey): OpenKey | undefined {
    return variable.kind === 'Variable' ? this.#inferred.get(variable) : undefined;
  }

  /**
   * `given`, then for each parameter it leaves what `read` finds of its variable; one solving left
   * `open`, which a local's uses decide, reads as that variable (proposal 21, Rule 3).
   */
  found(
    given: ReadonlyMap<OpenKey, Type>,
    open: ReadonlySet<OpenKey>,
    read: (parameter: OpenKey, variable: OpenKey) => Type | undefined,
  ): Map<OpenKey, Type> {
    const found = new Map(given);
    for (const variable of this.variables) {
      const parameter = this.parameterOf(variable);
      if (parameter !== undefined && !found.has(parameter)) {
        const type = open.has(variable) ? this.typeOf(parameter) : read(parameter, variable);
        if (type !== undefined) {
          found.set(parameter, type);
        }
      }
    }
    return found;
  }

  /** `found`, keyed by the original parameters, each variable's value read as requested. */
  byParameter<Value>(
    found: ReadonlyMap<OpenKey, Value>,
    read: (value: Value) => Value = (value) => value,
  ): Map<OpenKey, Value> {
    const restored = new Map<OpenKey, Value>();
    for (const [variable, value] of found) {
      const parameter = this.parameterOf(variable);
      if (parameter !== undefined) {
        restored.set(parameter, read(value));
      }
    }
    return restored;
  }

  /** The parameters `variables` stand for, those of this call's. */
  parametersOf(variables: Iterable<OpenKey>): Set<OpenKey> {
    return new Set([...variables].flatMap((variable) => this.parameterOf(variable) ?? []));
  }

  /** The given types of this call alone, in declaration order. */
  givenIn(read: (variable: OpenKey) => Type | undefined): Map<OpenKey, Type> {
    const given = new Map<OpenKey, Type>();
    for (const [parameter, { variable }] of this.#renaming) {
      const type = read(variable);
      if (type !== undefined) {
        given.set(parameter, type);
      }
    }
    return given;
  }

  /** The variables, in their parameters' order. */
  get variables(): readonly Variable[] {
    return [...this.#inferred.keys()];
  }

  /** `type`, a declared one, with each parameter the call infers made its variable. */
  freshened(type: Type, given: Substitution = new Map()): Type {
    const renaming = new Map<OpenKey, Type>(this.#renaming);
    for (const [parameter, value] of given) {
      renaming.set(parameter, value);
    }
    return substitute(type, renaming, this.#fitting);
  }

  /** `byParameter`'s types, by the variables of their parameters; the rest left out. */
  byVariable(byParameter: ReadonlyMap<OpenKey, Type>): Map<Variable, Type> {
    const found = new Map<Variable, Type>();
    for (const [parameter, type] of byParameter) {
      const variable = this.variableOf(parameter);
      if (variable !== undefined) {
        found.set(variable, type);
      }
    }
    return found;
  }

  /** `settling`, asked of what the variables infer, as it is written for them. */
  settlingFor(settling: Settling): Settling {
    const inferredOf = (variable: OpenKey) => this.parameterOf(variable) ?? variable;
    return {
      admits: (variable, type) => settling.admits(inferredOf(variable), this.restored(type)),
      widenJoin: settling.widenJoin,
      defaultOf: (variable, settled) => {
        const restored = new Map<OpenKey, Type>();
        for (const [each, type] of settled) {
          restored.set(inferredOf(each), this.restored(type));
        }
        const type = settling.defaultOf(inferredOf(variable), restored);
        return type === undefined ? undefined : this.freshened(type);
      },
    };
  }

  /**
   * `type` with each variable read as what it infers again: its parameter, or itself; one `open`
   * stays itself, its call's to-be-decided argument (proposal 21, Rule 3).
   */
  restored(type: Type, open: ReadonlySet<OpenKey> = new Set()): Type {
    const back = new Map<OpenKey, Type>();
    for (const [variable, inferred] of this.#inferred) {
      if (inferred.kind !== 'Variable' && !open.has(variable)) {
        back.set(variable, parameterType(inferred));
      }
    }
    return substitute(type, back, this.#fitting);
  }
}
