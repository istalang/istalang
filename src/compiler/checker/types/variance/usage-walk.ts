/**
 * One walk over a declaration's parts (§8.1), noting where each of its type parameters is met: at
 * the variance of each position, a function type's as the per-form table gives it
 * (../type/form-variance.ts), the future it gives standing for its value, a declaration's or an
 * `any` type's trait's type arguments composing it with that declaration's, and a computed type
 * making it invariant. variance.ts runs it to a fixpoint.
 */

import type { TraitDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import type { TypeParameter } from '../../../syntax/declarations/type-parameters.ts';
import {
  type RecursiveGraph,
  type RecursiveType,
  unfoldRecursive,
} from '../type/computed-types.ts';
import { type FormVariance, formPositions, type StructuralForm } from '../type/form-variance.ts';
import type { AwaitedType } from '../type/functions/futures.ts';
import type { NominalDeclaration, Type, TypeParameterType } from '../type/index.ts';
import { typeChildren } from '../type/type-children.ts';
import type { Variance } from '../type/variance-lattice.ts';
import { composed, flipped, joined, type Usage } from '../type/variance-lattice.ts';

/** One walk over a declaration's parts, noting where each of its parameters is met. */
export class UsageWalk {
  readonly usages: Usage[];
  readonly #parameters: readonly TypeParameter[];
  readonly #variancesOf: (declaration: NominalDeclaration | TraitDeclaration) => readonly Usage[];
  readonly #awaitedOf: (type: Type) => AwaitedType | undefined;
  /** Each node of a recursive type is walked once per position it is met at. */
  readonly #walked = new Map<RecursiveGraph, Set<string>>();

  constructor(
    parameters: readonly TypeParameter[],
    variancesOf: (declaration: NominalDeclaration | TraitDeclaration) => readonly Usage[],
    awaitedOf: (type: Type) => AwaitedType | undefined,
  ) {
    this.#parameters = parameters;
    this.#variancesOf = variancesOf;
    this.#awaitedOf = awaitedOf;
    this.usages = parameters.map(() => 'unused');
  }

  walk(type: Type, at: Variance): void {
    switch (type.kind) {
      case 'parameter':
        this.#meet(type.declaration, at);
        return;
      case 'nominal':
        this.#arguments(type.entity.declaration, type.arguments, at);
        return;
      case 'any':
        for (const { trait, arguments: given } of type.constraints) {
          this.#arguments(trait, given, at);
        }
        return;
      case 'function':
      case 'anonymous':
      case 'tuple':
        this.#positions(type, at);
        return;
      case 'recursive':
        this.#recursive(type, at);
        return;
      case 'union':
        this.#each(typeChildren(type), at);
        return;
      default:
        // A computed type, a meet (§8.1) or a difference: invariant.
        this.#each(typeChildren(type), 'invariant');
    }
  }

  #meet(parameter: TypeParameterType['declaration'], at: Variance): void {
    const index = parameter.kind === 'TypeParameter' ? this.#parameters.indexOf(parameter) : -1;
    if (index >= 0) {
      this.usages[index] = joined(this.usages[index] ?? 'unused', at);
    }
  }

  /** The type arguments `given` to `declaration`, met where its variance puts each. */
  #arguments(
    declaration: NominalDeclaration | TraitDeclaration,
    given: readonly Type[],
    at: Variance,
  ): void {
    const inner = this.#variancesOf(declaration);
    given.forEach((argument, index) => {
      const position = composed(at, inner[index] ?? 'invariant');
      if (position !== 'unused') {
        this.walk(argument, position);
      }
    });
  }

  /**
   * Each position of a form as the per-form table relates it (../type/form-variance.ts): a mark and
   * a sendability by their orders, as a value of a lower one serves where a higher one is.
   */
  #positions(form: StructuralForm, at: Variance): void {
    for (const { type, role, variance } of formPositions(form)) {
      if (role === 'result') {
        this.#result(type, usageAt(at, variance));
      } else {
        this.walk(type, usageAt(at, variance));
      }
    }
  }

  #result(result: Type, at: Variance): void {
    // A function giving a future fits where one giving a future of a wider value is expected, its
    // future awaited (§6.4), so it varies in what its future gives as in what it gives, and in the
    // future's other arguments, its kind, as the future's declaration relates them.
    const awaited = this.#awaitedOf(result);
    if (awaited === undefined || result.kind !== 'nominal') {
      this.walk(result, at);
      return;
    }
    const inner = this.#variancesOf(result.entity.declaration);
    result.arguments.forEach((argument, index) => {
      const position = argument === awaited.value ? at : composed(at, inner[index] ?? 'invariant');
      if (position !== 'unused') {
        this.walk(argument, position);
      }
    });
  }

  #recursive(type: RecursiveType, at: Variance): void {
    const positions = this.#walked.get(type.graph) ?? new Set<string>();
    this.#walked.set(type.graph, positions);
    const position = `${type.node}:${at}`;
    if (!positions.has(position)) {
      positions.add(position);
      this.walk(unfoldRecursive(type), at);
    }
  }

  #each(types: readonly Type[], at: Variance): void {
    for (const type of types) {
      this.walk(type, at);
    }
  }
}

/** Where a part of a form at a position of `variance` is met, the form met at `at`. */
function usageAt(at: Variance, variance: FormVariance | undefined): Variance {
  switch (variance?.kind) {
    case 'covariant':
    case 'ordered':
      return at;
    case 'contravariant':
      return flipped(at);
    default:
      return 'invariant';
  }
}
