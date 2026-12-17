/**
 * The same walk determines and computes top-level constants and annotation values (§5.1, §5.5).
 * It follows the checked form of each expression, including implicit fits (forms.ts). A spread
 * takes the items of an already computed array or map. Any other iterator requires running code.
 *
 * A function named as a value is a closure that captures nothing (§6.4), as a capture-free lambda
 * is, so both are computed: the named one as the call its closure makes, closed where it is named,
 * as a field default's is. A requirement named on a type parameter of the instance computing it
 * closes to the witness the instance was given (`P.load` in a field default at `P` a `Home` is
 * `Home.load`); one closing to a dispatch on a type the instance made known (a plain witness of an
 * async requirement) is that type's one witness, computed converted to the requirement's type, as
 * `const f: live async fn(Int) -> Home = Home.load` is: the dispatch's own rule, read where
 * lowering reads it, so no second result shape of closing is needed. One left open, on an `any`
 * value, a union or another function's type parameter, dispatches on a value only the runtime
 * has, so it is refused.
 *
 * Struct and enum constructors share field defaults. A default runs in its declaration's module
 * with the constructor's type arguments and its earlier fields. One building a value that needs
 * itself again is reported where it is declared (5112, parameters.ts), whose defaults then are
 * none, so the walk never reaches a default it is computing.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { VariableOwner } from '../../../binder/entities/variables.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { MemberAccess } from '../../../syntax/expressions/access/index.ts';
import type { TypeApplication } from '../../../syntax/expressions/calls/index.ts';
import type { Lambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { ArrayLiteral, MapLiteral, Spread } from '../../../syntax/expressions/collections.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import { defaultFloat, signedNumberOf } from '../../../syntax/expressions/literals/numbers.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { CheckedConstant } from '../../check.ts';
import { signatureOf } from '../../resolution/choosing/choice.ts';
import { functionValueType } from '../../resolution/choosing/function-values.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import { isSugar } from '../../surface/body/sugars.ts';
import type { FunctionCall, ResolvedCall } from '../../surface/calls/resolved-call.ts';
import {
  type Closing,
  closedFunctionCall,
  closedInside,
  closingIn,
  dispatchedWitnesses,
  instanceOf,
  substitutionOf,
} from '../../surface/calls/witness-closing/index.ts';
import { type ConstantForm, formSemantics } from '../../surface/declared/constant-form.ts';
import { literalForm, literalTypeForm, unitForm } from '../../surface/declared/literal-forms.ts';
import { substitute } from '../../types/parts/substitution.ts';
import type { FunctionType, Type } from '../../types/type/index.ts';
import { fieldlessForm, structForm, variantCall } from './constructors.ts';
import { computed, fittedBy, itemsOf, type Outcome, pairOf, refused, unknown } from './forms.ts';
import type { ComputationScope } from './scope.ts';

/** What compile time computes (§5.1), as a message lists it: what `Computation`'s walk takes. */
export const computedValues =
  'literals, lambdas, named functions, other constants, and tuples, structs, enum variants, arrays and maps built from them';

/** What compile time makes of `initializer`. */
export function computeConstant(initializer: Expression, scope: ComputationScope): Outcome {
  return new Computation(scope, new Map()).of(initializer);
}

class Computation {
  readonly scope: ComputationScope;
  readonly #computing: Map<FunctionDeclaration, Set<number>>;

  constructor(scope: ComputationScope, computing: Map<FunctionDeclaration, Set<number>>) {
    this.scope = scope;
    this.#computing = computing;
  }

  /** How calls named here close: inside the instance whose defaults are computing, else none. */
  get #closing(): Closing {
    const { owner } = this.scope;
    return closingIn(owner.kind === 'defaults' ? owner.instance : undefined);
  }

  of(node: Expression): Outcome {
    const outcome = this.#own(node);
    return outcome.kind === 'computed' ? this.#fitted(node, outcome.form) : outcome;
  }

  #own(node: Expression): Outcome {
    if (this.#alreadyReported(node)) {
      return unknown;
    }
    if (isSugar(node)) {
      const core = this.scope.body.coreOf(node);
      return core === undefined ? unknown : this.of(core);
    }
    switch (node.kind) {
      case 'IntegerLiteral':
      case 'FloatLiteral':
      case 'StringLiteral':
      case 'BooleanLiteral':
      case 'NoneLiteral':
      case 'DurationLiteral': {
        const form = literalForm(node, this.scope.body.typeOf(node));
        return form === undefined ? unknown : computed(form);
      }
      case 'Parenthesized':
      case 'Upcast':
        return this.of(node.expression);
      case 'Unary': {
        const number = signedNumberOf(node);
        return number === undefined
          ? refused(node)
          : computed({
              kind: 'primitive',
              value: number.kind === 'fraction' ? defaultFloat(number.spelling) : number.value,
            });
      }
      case 'Identifier':
      case 'MemberAccess':
        return fieldlessForm(this.scope, node) ?? this.#namedFunction(node) ?? this.#named(node);
      case 'TypeApplication':
        return (
          fieldlessForm(this.scope, node) ?? this.#namedFunction(node) ?? this.#namedTypeValue(node)
        );
      case 'Call':
        return variantCall(node, this);
      case 'StructLiteral':
        return structForm(node, this);
      case 'Tuple':
        return this.#tuple(node.elements);
      case 'ArrayLiteral':
        return this.#array(node);
      case 'MapLiteral':
        return this.#map(node);
      case 'Lambda':
        return this.#lambda(node);
      default:
        return refused(node);
    }
  }

  /**
   * Whether a mistake at `site` is reported already, so computing it reports nothing more: the error
   * type stands for one reported where it arose, and a value that doesn't fit where it is given was
   * reported there. `Never` is no mistake, so it is still refused.
   */
  #alreadyReported(site: Expression | Spread): boolean {
    const { body } = this.scope;
    return (
      body.fitsAt(site) === 'misfit' ||
      (site.kind !== 'Spread' && body.typeOf(site)?.kind === 'error')
    );
  }

  /** Applies the implicit conversions recorded at `node`, or refuses one only the runtime makes. */
  #fitted(node: Expression, form: ConstantForm): Outcome {
    const { body, checker } = this.scope;
    const fitted = body.fitsAt(node);
    if (fitted === 'misfit') {
      return unreachable('A misfit is reported already, so its value is never computed.');
    }
    const converted = fittedBy(form, fitted, checker);
    return converted === undefined ? refused(node) : computed(converted);
  }

  /** A lambda's function value, when it captures nothing: a closure of no captures. */
  #lambda(node: Lambda): Outcome {
    const checked = this.scope.body.functionOf(node);
    if (checked === undefined) {
      return unknown;
    }
    return checked.captures.length === 0
      ? computed({
          kind: 'function',
          code: { kind: 'lambda', lambda: node, owner: this.scope.owner },
        })
      : refused(node);
  }

  /**
   * A function named as a value (§6.4), closed inside the instance computing it; undefined where
   * the name names no function. A requirement it doesn't close to a function is refused.
   */
  #namedFunction(node: Identifier | MemberAccess | TypeApplication): Outcome | undefined {
    const named = this.scope.body.functionValues.get(node);
    if (named === undefined) {
      return undefined;
    }
    const closed = closedInside(named, this.#closing, this.scope.checker);
    if (closed.kind === 'function') {
      return computed({ kind: 'function', code: { kind: 'named', call: closed } });
    }
    const to = this.scope.body.typeOf(node);
    const witness = this.#soleWitness(closed);
    return witness === undefined || to?.kind !== 'function'
      ? refused(node)
      : computed({
          kind: 'function',
          code: {
            kind: 'converted',
            from: this.#valueTypeOf(witness),
            to,
            value: { kind: 'function', code: { kind: 'named', call: witness } },
          },
        });
  }

  /**
   * The one function a dispatch left by closing runs, where the instance made the type it
   * dispatches on known, as lowering's dispatch runs it (`dispatchedWitnesses`): a plain witness
   * of an async requirement, or a meet meeting its trait through its variance. Its value converts
   * to the requirement's type, as the dispatch converts its call; undefined for a dispatch on a
   * value only the runtime has, a union's or an `any` value's.
   */
  #soleWitness(closed: ResolvedCall): FunctionCall | undefined {
    if (closed.kind !== 'requirement') {
      return undefined;
    }
    const [witness, ...others] = dispatchedWitnesses(closed, this.scope.checker);
    return witness?.kind === 'function' && others.length === 0 ? witness : undefined;
  }

  /** The type of `call`'s function as a value, as a body naming it types it (§6.4). */
  #valueTypeOf(call: FunctionCall): FunctionType {
    const { checker } = this.scope;
    const signature = signatureOf(checker, call.function);
    const substitution = substitutionOf(instanceOf(call));
    const placed = (declared: Type) => substitute(declared, substitution, checker.typeRules);
    return functionValueType(
      { signature, binding: call.binding },
      placed,
      placed(signature.kind()),
    );
  }

  /** A refused field default is reported at the construction that omitted it. */
  defaultAt(site: Expression, call: FunctionCall, earlier: readonly ConstantForm[]): Outcome {
    const outcome = this.#default(call, earlier);
    return outcome.kind === 'refused' ? { ...outcome, part: site } : outcome;
  }

  /** The default `call` gives the field after `earlier` (syntax/declarations/field-defaults.ts). */
  #default(call: FunctionCall, earlier: readonly ConstantForm[]): Outcome {
    const { checker } = this.scope;
    const declaration = call.function;
    const parameters = checker.parametersOf(declaration);
    const field = earlier.length;
    const value = parameters[field]?.node.defaultValue;
    const checked = checker.defaultsOf(declaration);
    if (value === undefined || checked === undefined) {
      return unknown;
    }
    const computing = this.#computing.get(declaration) ?? new Set<number>();
    if (computing.has(field)) {
      return unreachable('A default computing itself is a cycle its declaration reports.');
    }
    computing.add(field);
    this.#computing.set(declaration, computing);
    const outcome = this.#defaultValue(call, value, checked, earlier);
    computing.delete(field);
    return outcome;
  }

  /** The default `value` of `call`'s field, checked as `checked`, from the fields `earlier`. */
  #defaultValue(
    call: FunctionCall,
    value: Expression,
    checked: CheckedBody,
    earlier: readonly ConstantForm[],
  ): Outcome {
    const { checker } = this.scope;
    const declaration = call.function;
    const parameters = checker.parametersOf(declaration);
    const module = checker.moduleOf(declaration);
    const defaultsOwner = closedFunctionCall(call, this.#closing, checker);
    const substitution = substitutionOf(defaultsOwner);
    // The fields earlier read as the instance computing reads its facts: laid out (design 8).
    const instance = checked.instantiated(substitution, checker);
    const fields = new Map<VariableOwner, CheckedConstant>(
      parameters
        .slice(0, earlier.length)
        .map((parameter, index) => [
          parameter.node,
          { type: instance.concrete(parameter.type), form: earlier[index] },
        ]),
    );
    const scope: ComputationScope = {
      checker,
      owner: { kind: 'defaults', instance: defaultsOwner },
      body: instance,
      module,
      valueNamed: (name) => {
        const entity = checker.bindings.entityOf(module, name);
        const field = entity?.kind === 'variable' ? fields.get(entity.owner) : undefined;
        return field ?? checker.constantNamed(module, name);
      },
    };
    return new Computation(scope, this.#computing).of(value);
  }

  #tuple(elements: readonly Expression[]): Outcome {
    if (elements.length === 0) {
      return computed(unitForm);
    }
    const forms: ConstantForm[] = [];
    for (const element of elements) {
      const part = this.of(element);
      if (part.kind !== 'computed') {
        return part;
      }
      forms.push(part.form);
    }
    return computed({ kind: 'tuple', elements: forms });
  }

  /**
   * An array of its elements and spreads' items; `[]` where a `Map` is expected is an empty map.
   */
  #array(node: ArrayLiteral): Outcome {
    const form = this.scope.body.collectionFormOf(node);
    if (form !== 'array') {
      return form === 'map' ? computed({ kind: 'map', entries: [] }) : refused(node);
    }
    const elements: ConstantForm[] = [];
    for (const element of node.elements) {
      const part = element.kind === 'Spread' ? this.spread(element) : this.of(element);
      if (part.kind !== 'computed') {
        return part;
      }
      elements.push(...(element.kind === 'Spread' ? itemsOf(part.form) : [part.form]));
    }
    return computed({ kind: 'array', elements });
  }

  /** A map of its entries in order, a later equal key replacing the value (§3.3). */
  #map(node: MapLiteral): Outcome {
    if (this.scope.body.collectionFormOf(node) !== 'map') {
      return refused(node);
    }
    const pairs: (readonly [ConstantForm, ConstantForm])[] = [];
    for (const entry of node.entries) {
      const part = this.#entry(entry);
      if (part.kind !== 'computed') {
        return part;
      }
      pairs.push(...itemsOf(part.form).flatMap(pairOf));
    }
    return computed(formSemantics.mapOf(pairs));
  }

  /** What one entry of a map literal adds: something whose items are `(key, value)` tuples. */
  #entry(entry: MapLiteral['entries'][number]): Outcome {
    if (entry.kind === 'Invalid') {
      return unknown;
    }
    if (entry.kind === 'Spread') {
      return this.spread(entry);
    }
    const pair = this.#tuple([entry.key, entry.value]);
    return pair.kind === 'computed' ? computed({ kind: 'array', elements: [pair.form] }) : pair;
  }

  /**
   * What a spread spreads: a computed array or map, its items read with `itemsOf`. Items wrapped as
   * they are added are refused, as a wrapped element is.
   */
  spread(spread: Spread): Outcome {
    if (this.#alreadyReported(spread)) {
      return unknown;
    }
    const spreading = this.of(spread.expression);
    if (spreading.kind !== 'computed') {
      return spreading;
    }
    const { kind } = spreading.form;
    const fitted = this.scope.body.fitsAt(spread);
    const isExactItems = fitted !== 'misfit' && fitted.length === 0;
    return (kind === 'array' || kind === 'map') && isExactItems ? spreading : refused(spread);
  }

  /** Bare and qualified names can denote constants or type values; a value's field needs the runtime. */
  #named(node: Identifier | MemberAccess): Outcome {
    if (node.kind === 'MemberAccess' && this.scope.body.typeOf(node.target) !== undefined) {
      return refused(node);
    }
    const constant = this.scope.valueNamed(node.kind === 'MemberAccess' ? node.member : node);
    if (constant === undefined) {
      return this.#namedTypeValue(node);
    }
    return constant.form === undefined ? unknown : computed(constant.form);
  }

  /**
   * A type named as a value, the one it holds: a struct without fields named bare, qualified or
   * not, with type arguments or not (§5.2), or a member parameter over literal types, the literal
   * the instantiation computing it makes it (§8.1); any other name that isn't a constant is refused.
   */
  #namedTypeValue(node: Identifier | MemberAccess | TypeApplication): Outcome {
    const type = this.scope.body.typeOf(node);
    const literal = type === undefined ? undefined : literalTypeForm(type);
    if (literal !== undefined) {
      return computed(literal);
    }
    return type?.kind === 'nominal' && this.scope.checker.fieldsOf(type)?.length === 0
      ? computed({ kind: 'struct', type, fields: [] })
      : refused(node);
  }
}
