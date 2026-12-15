/**
 * A body's locals whose uses still decide their types (proposal 21, Rule 3;
 * contexts/body/locals.ts): the module's open locals (open-locals.ts), made once a declaration
 * leaves one open, and the initializer being declared, which body-scopes.ts opens a scope of its
 * own for. Work waiting for them to settle runs where it was made, as the scopes' does.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../../syntax/expressions/index.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { Locals } from '../../../contexts/body/locals.ts';
import type { Inference } from '../../../types/inference/infer.ts';
import type { Substitution } from '../../../types/parts/substitution.ts';
import type { OpenKey, Type } from '../../../types/type/index.ts';
import { type OpenLocals, openLocalsOf } from './open-locals.ts';

/**
 * Runs work where it was made: in the functions being checked then, reporting in the words of the
 * sugar a node then being checked was built for (checker/constructs/desugaring/).
 */
export type Here = <Result>(work: () => Result) => Result;

/**
 * Where `body`'s checking stands now, to run work there later: in the functions being checked, in
 * the words of the sugar being checked, under the facts holding.
 */
export function hereOf<Frames, Facts>(body: {
  readonly functions: {
    readonly frames: Frames;
    readonly within: <R>(frames: Frames, work: () => R) => R;
  };
  readonly sugars: { readonly here: () => Here };
  readonly narrowing: {
    readonly current: Facts;
    readonly within: <R>(facts: Facts, work: () => R) => R;
  };
}): Here {
  const { frames } = body.functions;
  const words = body.sugars.here();
  const facts = body.narrowing.current;
  return (work) =>
    words(() => body.functions.within(frames, () => body.narrowing.within(facts, work)));
}

/** What a body's locals are of, and how work waiting for them reaches the rest of its checker. */
interface LocalSeams {
  readonly checker: Parameters<typeof openLocalsOf>[0];
  readonly module: ModuleId;
  /** Runs work later where it is made now. */
  readonly here: () => Here;
}

export class BodyLocals implements Locals {
  readonly #seams: LocalSeams;
  #locals: OpenLocals | undefined;
  /** The initializer of the local being declared with no annotation, if any (`declaringLocal`). */
  #declaring: Expression | undefined;

  constructor(seams: LocalSeams) {
    this.#seams = seams;
  }

  /** The body's open locals, if a declaration has left one open yet. */
  get held(): OpenLocals | undefined {
    return this.#locals;
  }

  /** The body's open locals, made from the first a declaration leaves open. */
  opened(): OpenLocals {
    this.#locals ??= openLocalsOf(this.#seams.checker, this.#seams.module);
    return this.#locals;
  }

  /** Whether `node` is the initializer of the local being declared with no annotation. */
  isDeclaring(node: Expression): boolean {
    return node === this.#declaring;
  }

  declaringLocal<Result>(initializer: Expression, check: () => Result): Result {
    const outer = this.#declaring;
    this.#declaring = unparenthesized(initializer);
    try {
      return check();
    } finally {
      this.#declaring = outer;
    }
  }

  openLocal(
    node: Expression,
    inference: Inference,
    variables: readonly OpenKey[],
    readByChoices?: Type,
  ): boolean {
    if (!this.isDeclaring(node)) {
      return false;
    }
    this.opened().open(inference, variables, readByChoices);
    return true;
  }

  /** Whether a value of `found` written into `place` bounds what a local's uses decide in either. */
  writtenInto(found: Type, place: Type, site: NodeOf<string>): boolean {
    if (!(this.holdsOpen(found) || this.holdsOpen(place))) {
      return false;
    }
    this.opened().bound(found, place, site);
    return true;
  }

  choosing(type: Type, site: NodeOf<string>): Type {
    return type.kind === 'variable' ? this.settledNow(type, site) : type;
  }

  settledNow(type: Type, site: NodeOf<string>): Type {
    return this.#locals?.holds(type) === true ? this.#locals.settleNow(type, site) : type;
  }

  holdsOpen(type: Type): boolean {
    return this.#locals?.holds(type) === true;
  }

  settledFor<Result>(
    types: readonly Type[],
    work: (solved: (type: Type) => Type) => Result,
  ): Result | undefined {
    if (!types.some((type) => this.holdsOpen(type))) {
      return work((type) => type);
    }
    this.whenSettled(work);
    return undefined;
  }

  /** Runs `work` once what the locals' uses decide has settled, with types as they settled. */
  whenSettled(work: (solved: (type: Type) => Type) => void): void {
    const here = this.#seams.here();
    this.opened().whenSettled((solved) => here(() => work(solved)));
  }

  exactly(type: Type, as: Type): Type {
    return this.#locals !== undefined && (this.#locals.holds(type) || this.#locals.holds(as))
      ? this.#locals.exactly(type, as)
      : type;
  }

  escapes(type: Type): void {
    this.#locals?.escapes(type);
  }

  /** Settles the body's open locals: what each settled to. */
  settle(): Substitution {
    return this.#locals?.settle() ?? new Map();
  }
}
