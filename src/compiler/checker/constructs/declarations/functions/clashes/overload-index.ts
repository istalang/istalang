/**
 * Overloads of one name by what tells most of them apart: the form of their first parameter, a
 * method's `self` above all. Two functions of two forms take no call in common, so a function is
 * looked at beside its own form's and those of no one form alone: a name with an overload per type
 * of a library costs what its overloads are, never their pairs.
 *
 * A form is the outer type every argument of a parameter has (`Button`, `Int`, a function), told by
 * the parameter's own type's head, so it costs a lookup whatever the type holds. A parameter has
 * none where values of several forms fit: a type parameter, a union, an `any`; and where one form
 * converts into another: a value into and out of a one-element tuple (§4.5), a struct's into an
 * anonymous struct (§5.2), an integer known by its type into a `Float` or a `Decimal` (§3.4), both
 * the literal's type and the two it converts into. `Never`, which fits anywhere, has none either.
 *
 * Only a parameter every call fills tells: one with a default, or a rest, may be left out, and a
 * call without it is one both functions take.
 */

import { addToGroup } from '../../../../../../foundation/structures/collections/groups.ts';
import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { type Component, componentOf } from '../../../../types/algebra/emptiness/descriptors.ts';
import type { Type } from '../../../../types/type/index.ts';
import { isPrimitive } from '../../../../types/type/primitives.ts';

/** What of the checker tells a parameter's form. */
type FormReading = Pick<CheckerContext, 'parametersOf' | 'fitting'>;

export class OverloadIndex {
  readonly #checker: FormReading;
  readonly #all: FunctionDeclaration[] = [];
  readonly #byForm = new Map<Component, FunctionDeclaration[]>();
  /** Those whose first parameter has no one form. */
  readonly #formless: FunctionDeclaration[] = [];

  constructor(checker: FormReading, overloads: readonly FunctionDeclaration[] = []) {
    this.#checker = checker;
    for (const each of overloads) {
      this.add(each);
    }
  }

  add(overload: FunctionDeclaration): void {
    const form = this.#formOf(overload);
    this.#all.push(overload);
    if (form === undefined) {
      this.#formless.push(overload);
    } else {
      addToGroup(this.#byForm, form, overload);
    }
  }

  /**
   * The overloads that may take a call every one of `functions` takes: where one of them has a form,
   * such a call's first argument is of it, whatever the others take.
   */
  beside(...functions: readonly FunctionDeclaration[]): readonly FunctionDeclaration[] {
    const form = functions.map((each) => this.#formOf(each)).find((each) => each !== undefined);
    return form === undefined ? this.#all : [...(this.#byForm.get(form) ?? []), ...this.#formless];
  }

  #formOf(declaration: FunctionDeclaration): Component | undefined {
    const [first] = this.#checker.parametersOf(declaration);
    return first === undefined || first.rest !== undefined || first.node.defaultValue !== undefined
      ? undefined
      : formOf(first.type, this.#checker.fitting);
  }
}

/** The one form of every argument a parameter of `type` takes; undefined where it takes several. */
function formOf(type: Type, { isDecimal }: CheckerContext['fitting']): Component | undefined {
  const converts =
    type.kind === 'tuple' ||
    type.kind === 'anonymous' ||
    (type.kind === 'literal' && typeof type.value === 'bigint') ||
    isPrimitive(type, 'Float') ||
    (type.kind === 'nominal' && isDecimal(type));
  return converts || isPrimitive(type, 'Never') ? undefined : componentOf(type);
}
