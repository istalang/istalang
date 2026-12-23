/**
 * Overloads of one name by what tells most of them apart: the form of their first parameter
 * (resolution/choosing/argument-forms.ts), a method's `self` above all. Two functions of two forms
 * take no call in common, so a function is looked at beside its own form's and those of no one form
 * alone: a name with an overload per type of a library costs what its overloads are, never their
 * pairs.
 *
 * Only a parameter every call fills tells: one with a default, or a rest, may be left out, and a
 * call without it is one both functions take.
 */

import { addToGroup } from '../../../../../foundation/structures/collections/groups.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { argumentFormOf } from '../../../resolution/choosing/argument-forms.ts';

type Form = NonNullable<ReturnType<typeof argumentFormOf>>;

export class OverloadIndex {
  readonly #checker: Pick<CheckerContext, 'parametersOf'>;
  readonly #all: FunctionDeclaration[] = [];
  readonly #byForm = new Map<Form, FunctionDeclaration[]>();
  /** Those whose first parameter has no one form. */
  readonly #formless: FunctionDeclaration[] = [];

  constructor(
    checker: Pick<CheckerContext, 'parametersOf'>,
    overloads: readonly FunctionDeclaration[] = [],
  ) {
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

  #formOf(declaration: FunctionDeclaration): Form | undefined {
    const [first] = this.#checker.parametersOf(declaration);
    return first === undefined || first.rest !== undefined || first.node.defaultValue !== undefined
      ? undefined
      : argumentFormOf(first.type);
  }
}
