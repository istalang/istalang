/**
 * Shared instances (§8.1): an instance is keyed, and lowered, with each type argument its
 * declaration's code reads nowhere (checker `parameterReadsOf`) replaced by the stand-in for
 * that argument's representation (definition `representationOf`), so instantiations every backend
 * runs alike are one entry (Go's GC-shape stenciling, with the representation as the shape).
 *
 * - A primitive stands for its own representation, so an instance at a literal type is the one at
 *   its base; any other representation has the prelude's stand-in, whose own entry has it, checked.
 * - An argument whose representation can't be read yet, its entry still being laid out (a recursive
 *   type's own `dispose`), stays as it is: that instance is merely not shared.
 * - Witnesses are left as they are: an opaque parameter is constrained by nothing.
 * - A shared instance's name spells a prelude stand-in as the parameter it stands for
 *   (instances/index.ts).
 */

import {
  type Representation,
  sameRepresentation,
} from '../../../../definition/tables/type-facts.ts';
import {
  type WellKnownDeclaration,
  wellKnown,
} from '../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { FunctionInstance } from '../../../checker/surface/calls/witness-closing.ts';
import { isOpaque } from '../../../checker/surface/parameter-reads.ts';
import type { Type } from '../../../checker/types/type/index.ts';
import { primitiveType } from '../../../checker/types/type/primitives.ts';
import { nominalsIn } from '../../../checker/types/type/type-children.ts';
import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import type { DeclaredTypes, LoweringChecker } from '../../declared-types.ts';
import type { TypeTable } from '../type-table/index.ts';

/** The prelude's stand-in of each representation a primitive isn't. */
const preludeStandIns = {
  tag: wellKnown.tagStandIn,
  handle: wellKnown.handleStandIn,
  inPlace: wellKnown.inPlaceStandIn,
  counted: wellKnown.countedStandIn,
} as const satisfies Record<Exclude<Representation['kind'], 'primitive'>, WellKnownDeclaration>;

/**
 * Whether `type` holds a prelude stand-in at any depth: what a decision by a type's shape (a
 * union's order, a conversion, a codec) must never meet, since parametricity keeps every parameter
 * such a decision reads concrete; one that meets it is drift between the two, which must crash.
 */
export function holdsStandIn(
  checker: Pick<LoweringChecker, 'wellKnownEntity'>,
  type: Type,
): boolean {
  return nominalsIn(type).some((nominal) => isStandIn(checker, nominal));
}

/** Whether `type` is a prelude stand-in, which a shared instance's name spells as its parameter. */
export function isStandIn(checker: Pick<LoweringChecker, 'wellKnownEntity'>, type: Type): boolean {
  return (
    type.kind === 'nominal' &&
    Object.values(preludeStandIns).some(
      (standIn) => checker.wellKnownEntity(standIn) === type.entity,
    )
  );
}

export class Stencils {
  readonly #checker: LoweringChecker;
  readonly #types: TypeTable;
  readonly #declared: DeclaredTypes;

  constructor(checker: LoweringChecker, types: TypeTable, declared: DeclaredTypes) {
    this.#checker = checker;
    this.#types = types;
    this.#declared = declared;
  }

  /** `instance` as its entry is keyed and lowered: each opaque argument its stand-in. */
  shared(instance: FunctionInstance): FunctionInstance {
    const reads = this.#checker.parameterReadsOf(instance.declaration);
    const parameters = typeParametersOf(instance.declaration.typeParameters);
    const typeArguments = instance.typeArguments.map((argument, position) => {
      const parameter = parameters[position];
      const opaque = parameter !== undefined && isOpaque(reads, parameter);
      if (!opaque && holdsStandIn(this.#checker, argument)) {
        unreachable(
          `${instance.declaration.name.text} reads its type argument ${String(position)}, which a shared instance gave a stand-in.`,
        );
      }
      const representation = opaque
        ? this.#types.representationOf(this.#declared.concrete(argument))
        : undefined;
      return representation === undefined ? argument : this.#standIn(representation);
    });
    return { ...instance, typeArguments };
  }

  /** The stand-in of `representation`, which its own entry must have. */
  #standIn(representation: Representation): Type {
    const standIn =
      representation.kind === 'primitive'
        ? primitiveType(representation.name)
        : (this.#checker.wellKnownType(preludeStandIns[representation.kind]) ??
          unreachable('A program sharing instances has a prelude.'));
    const kept = this.#types.representationOf(standIn);
    if (kept === undefined || !sameRepresentation(kept, representation)) {
      unreachable(`The ${representation.kind} stand-in is represented otherwise.`);
    }
    return standIn;
  }
}
