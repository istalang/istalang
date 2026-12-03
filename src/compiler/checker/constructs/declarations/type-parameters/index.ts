/**
 * Type parameters across the program (§8.1): where each is declared, its constraints resolved there
 * once, and the arguments given for those constraints, checked once the module that gave them is
 * checked (types/written/resolve-type.ts explains why later, and why every check is noted by then),
 * with the type `match`es an instantiation reaches, which must all reduce
 * (constructs/declarations/type-parameters/reduction-requirements.ts).
 *
 * A check is noted in the entry that resolved the arguments, so the module's check finds each
 * one among what it read, whatever was asked before. Each runs once per site and what it checks;
 * running one may note more, which run too. Each runs as an entry keyed by what it checks, spelled
 * (`checkKey`), so after an edit elsewhere in the module a later revision takes it over instead of
 * running it again, whether the entry noting it was taken over or computed again alike.
 */

import { sameItems } from '../../../../../foundation/structures/equality.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { RequiredAssociatedType } from '../../../../syntax/declarations/associated-types.ts';
import type { TraitDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { TypeParameter } from '../../../../syntax/declarations/type-parameters.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type {
  CheckerContext,
  CheckerNote,
  ConstraintCheck,
  ConstraintNote,
  Instantiable,
} from '../../../contexts/context.ts';
import { useSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import {
  boundWitnesses,
  givenMembers,
  parameterBounds,
} from '../../../resolution/conformance/parameter-bounds.ts';
import { rootGoalsAt } from '../../../resolution/conformance/witnesses/root-goals.ts';
import { namesOneType } from '../../../types/fitting/member-arguments.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import { typeKeys } from '../../../types/identity/type-keys.ts';
import { sameConstraintSpelled } from '../../../types/parts/spellings.ts';
import { sameStructConstraint } from '../../../types/parts/struct-constraint.ts';
import { resolveConstraint } from '../../../types/traits/constraints/index.ts';
import { withKindBound } from '../../../types/traits/derived/data-kind.ts';
import { declaredMemberUnionOf } from '../../../types/traits/fields/struct-keys.ts';
import {
  resolveConstraintSet,
  resolveStructConstraint,
} from '../../../types/traits/struct-constraints.ts';
import type {
  StructConstraintModel,
  TypeBounds,
} from '../../../types/type/fields/struct-constraint-model.ts';
import { parameterType, type TraitBound, type Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { impliedBounds } from './implied-bounds.ts';
import { failureDiagnostic, ReductionRequirements } from './reduction-requirements.ts';

export class TypeParameters {
  readonly #checker: CheckerContext;
  readonly #constraints: EntryTable<CheckerNote, TypeParameter, readonly TraitBound[]>;
  readonly #structConstraints: EntryTable<
    CheckerNote,
    TypeParameter,
    readonly StructConstraintModel[]
  >;
  /** What each `infer` variable carries from where it stands, once for every reader. */
  readonly #implied: EntryTable<CheckerNote, TypeParameter, TypeBounds>;
  readonly #bounds: EntryTable<CheckerNote, RequiredAssociatedType, TypeBounds>;
  readonly #kindBounds: EntryTable<CheckerNote, RequiredAssociatedType, readonly TraitBound[]>;
  /** Each check by `checkKey`, run with the note that asked for it. */
  readonly #checks: EntryTable<CheckerNote, string, void, ConstraintNote>;
  readonly #requirements: ReductionRequirements;

  /**
   * `moduleOf` answers the module declaring a parameter, a local one's (a local function's, a
   * mapped type's, an `infer` variable's) too, or a trait's associated type requirement.
   */
  constructor(
    checker: CheckerContext,
    moduleOf: (node: TypeParameter | RequiredAssociatedType) => ModuleId | undefined,
  ) {
    this.#checker = checker;
    this.#requirements = new ReductionRequirements(checker);
    const reportMember = boundCycleReport(checker, moduleOf);
    this.#implied = checker.entries.table({
      name: 'implied bounds',
      compute: (parameter: TypeParameter) => {
        const module = moduleOf(parameter);
        return module === undefined ? unbounded : impliedBounds(checker, module, parameter);
      },
      equal: sameTypeBounds,
      cyclic: { standIn: () => reportedBounds, reportMember },
    });
    this.#constraints = checker.entries.table({
      name: 'constraints',
      compute: (parameter: TypeParameter) => {
        const module = moduleOf(parameter);
        return module === undefined
          ? []
          : [
              ...resolveConstraints(checker, module, parameter),
              ...this.#implied.get(parameter).traits,
            ];
      },
      equal: sameItems(sameConstraintSpelled),
      cyclic: { standIn: () => [], reportMember },
    });
    this.#structConstraints = checker.entries.table({
      name: 'struct constraints',
      compute: (parameter: TypeParameter) => {
        const module = moduleOf(parameter);
        return module === undefined
          ? []
          : [
              ...resolveStructConstraints(checker, module, parameter),
              ...this.#implied.get(parameter).structs,
            ];
      },
      equal: sameItems(sameStructConstraint),
      cyclic: { standIn: () => [reportedStructBound], reportMember },
    });
    this.#bounds = writtenBoundsTable(checker, reportMember, moduleOf);
    this.#kindBounds = kindBoundsTable(checker, this.#bounds);
    this.#checks = checker.entries.table({
      name: 'constraint checks',
      compute: (_key, { module, check }) => this.#check(module, check),
    });
  }

  constraintsOf(parameter: TypeParameter): readonly TraitBound[] {
    return this.#constraints.get(parameter);
  }

  structConstraintsOf(parameter: TypeParameter): readonly StructConstraintModel[] {
    return this.#structConstraints.get(parameter);
  }

  /**
   * The union `parameter` stands for one member of: written after its `in` (§8.1), or, an `infer`
   * variable, where it stands (§4.6); else none.
   */
  memberUnionOf(parameter: TypeParameter, resolve?: (node: TypeNode) => Type): Type | undefined {
    return (
      declaredMemberUnionOf(this.#checker, parameter, resolve) ??
      this.#implied.get(parameter).memberOf
    );
  }

  associatedBoundsOf(requirement: RequiredAssociatedType): TypeBounds {
    const written = this.#bounds.get(requirement);
    return written.memberOf === undefined
      ? { ...written, traits: this.#kindBounds.get(requirement) }
      : written;
  }

  constrainLater(module: ModuleId, check: ConstraintCheck): void {
    this.#checker.entries.note({ kind: 'constraint', module, check });
  }

  /**
   * Runs the checks noted for `module` by the entry computing now (its check) and by everything it
   * read, including any noted while running them, each once per site and what it checks.
   */
  checkNoted(module: ModuleId): void {
    const done = new Set<string>();
    for (
      let pending = this.#noted(module, done);
      pending.length > 0;
      pending = this.#noted(module, done)
    ) {
      for (const note of pending) {
        const key = checkKey(note);
        if (!done.has(key)) {
          done.add(key);
          this.#checks.get(key, note);
        }
      }
    }
  }

  /** The checks noted for `module` among what the entry computing now reached, not yet `done`. */
  #noted(module: ModuleId, done: ReadonlySet<string>): readonly ConstraintNote[] {
    return this.#checker.entries
      .notesReached()
      .flatMap((note) =>
        note.kind === 'constraint' && note.module === module && !done.has(checkKey(note))
          ? [note]
          : [],
      );
  }

  #check(module: ModuleId, check: ConstraintCheck): void {
    const site = useSite(this.#checker, module, check.at);
    if (check.kind === 'reduces') {
      const failure = this.#requirements.failure(check.declaration, check.typeArguments);
      if (failure !== undefined) {
        site.report((at) => failureDiagnostic(this.#checker.typeMatches, at, failure));
      }
      return;
    }
    const { declaration, parameter, typeArguments } = check;
    const argument = typeArguments.get(parameter);
    if (argument === undefined) {
      return;
    }
    const bounds = parameterBounds(this.#checker, parameter, typeArguments);
    for (const given of givenMembers(this.#checker, declaration, parameter, argument)) {
      boundWitnesses(given, bounds, rootGoalsAt(site));
    }
  }
}

/** What a check checks at its site: a parameter's constraints, or a declaration's reductions. */
type Checked = TypeParameter | Instantiable;

function checkedBy(check: ConstraintCheck): Checked {
  return check.kind === 'meets' ? check.parameter : check.declaration;
}

/** Each note's `checkKey`: a note taken over keeps its key in every later revision. */
const checkKeys = new WeakMap<ConstraintNote, string>();

/**
 * What `note` checks, spelled whole: its module, its site's segment and offsets, what it checks by
 * identity, and its arguments by their spelled keys. An entry computed again, its value alike,
 * notes its checks again as new objects; keyed this way, they are the checks it noted before.
 */
function checkKey(note: ConstraintNote): string {
  const { module, check } = note;
  return memo(checkKeys, note, () =>
    JSON.stringify([
      module,
      check.kind,
      typeKeys.identityOf(check.at.segment),
      check.at.from,
      check.at.to,
      typeKeys.identityOf(checkedBy(check)),
      ...[...check.typeArguments].flatMap(([parameter, argument]) => [
        typeKeys.identityOf(parameter),
        typeKeys.spelledKey(argument),
      ]),
    ]),
  );
}

/** What bounds a parameter or an associated type of an unknown module: nothing. */
const unbounded: TypeBounds = { traits: [], structs: [], memberOf: undefined };

/**
 * What a bound that needs itself to be known stands for once reported: fields, and an associated
 * type's members, of the error type, so what is read through it is the error type
 * (field-bounds.ts, associated-types.ts).
 */
const reportedStructBound: StructConstraintModel = {
  named: [],
  others: { kind: 'type', type: errorType },
};
const reportedBounds: TypeBounds = {
  traits: [],
  structs: [reportedStructBound],
  memberOf: errorType,
};

/**
 * What each associated type requirement bounds its type by, as written. Only a written bound read
 * through itself reaches its entry again, as `Self.Child.Child` in `Child`'s own bound does: the
 * kind derived from it is a table of its own (`kindBoundsTable`).
 */
function writtenBoundsTable(
  checker: CheckerContext,
  reportMember: (requirement: RequiredAssociatedType) => void,
  moduleOf: (node: RequiredAssociatedType) => ModuleId | undefined,
): EntryTable<CheckerNote, RequiredAssociatedType, TypeBounds> {
  return checker.entries.table({
    name: 'associated type bounds',
    compute: (requirement) => {
      const module = moduleOf(requirement);
      return module === undefined
        ? unbounded
        : resolveAssociatedBounds(checker, module, requirement);
    },
    equal: sameTypeBounds,
    cyclic: { standIn: () => reportedBounds, reportMember },
  });
}

/**
 * Reports a bound that needs itself to be known while it resolves (§8.1, §8.2), at the parameter
 * or associated type it bounds: `S is struct { b: S["a"] }`, `T is Into<any(Into<T>) | T>`,
 * `type Child is struct { next: Self.Child.Child }`. Each stands for no bound once reported.
 */
function boundCycleReport(
  checker: CheckerContext,
  moduleOf: (node: TypeParameter | RequiredAssociatedType) => ModuleId | undefined,
): (node: TypeParameter | RequiredAssociatedType) => void {
  return (node) => {
    const module = moduleOf(node);
    if (module !== undefined) {
      checker.report(module, checkerDiagnostics.boundCycle(node.name.span, node.name.text));
    }
  };
}

/**
 * The traits of each requirement's written bounds with the kind its struct constraints imply
 * (§8.2), which may read the associated type itself, `next: Self.Child`: a kind derived only
 * through itself is "simple", as where no bound is written.
 */
function kindBoundsTable(
  checker: CheckerContext,
  written: EntryTable<CheckerNote, RequiredAssociatedType, TypeBounds>,
): EntryTable<CheckerNote, RequiredAssociatedType, readonly TraitBound[]> {
  return checker.entries.table({
    name: 'associated kind bounds',
    compute: (requirement) => withKindBound(checker, written.get(requirement)),
    equal: sameItems(sameConstraintSpelled),
    cyclic: {
      standIn: (requirement) =>
        withKindBound(checker, { traits: written.get(requirement).traits, structs: [] }),
    },
  });
}

/** What `requirement` bounds its associated type by, resolved in `module`, its trait's. */
function resolveAssociatedBounds(
  checker: CheckerContext,
  module: ModuleId,
  requirement: RequiredAssociatedType,
): TypeBounds {
  const trait = traitRequiring(checker, module, requirement);
  if (trait === undefined) {
    return unbounded;
  }
  const self: Type = { kind: 'associated', of: parameterType(trait), name: requirement.name.text };
  const bounds = resolveConstraintSet(checker, module, requirement.constraints, () => self);
  if (requirement.memberOf === undefined) {
    return { ...bounds, memberOf: undefined };
  }
  // Its members say its kind, and a union of no known members bounds nothing (`namesOneType`).
  const written = checker.resolveType(module, requirement.memberOf);
  return { ...bounds, memberOf: namesOneType(written, checker) ? errorType : written };
}

/** Whether two member unions, either none, are the same. */
function sameMemberUnion(first: Type | undefined, second: Type | undefined): boolean {
  return first === undefined || second === undefined
    ? first === second
    : sameNormalForm(first, second);
}

function sameTypeBounds(first: TypeBounds, second: TypeBounds): boolean {
  return (
    sameMemberUnion(first.memberOf, second.memberOf) &&
    sameItems(sameConstraintSpelled)(first.traits, second.traits) &&
    sameItems(sameStructConstraint)(first.structs, second.structs)
  );
}

/** The trait of `module` requiring `requirement` among its members. */
function traitRequiring(
  checker: CheckerContext,
  module: ModuleId,
  requirement: RequiredAssociatedType,
): TraitDeclaration | undefined {
  return checker.inputs
    .itemsOf(module)
    .find(
      (item): item is TraitDeclaration =>
        item.kind === 'TraitDeclaration' && item.members.includes(requirement),
    );
}

/** The constraints on `parameter`, resolved in `module`, where it is declared. */
function resolveConstraints(
  checker: CheckerContext,
  module: ModuleId,
  parameter: TypeParameter,
): readonly TraitBound[] {
  const self = parameterType(parameter);
  return parameter.constraints.flatMap((node) => {
    const constraint =
      node.kind === 'StructConstraint'
        ? undefined
        : resolveConstraint(checker, module, node, { keyword: 'is', selfOf: () => self });
    return constraint === undefined ? [] : [constraint];
  });
}

/** The struct constraints after `is` on `parameter`, resolved in `module`, where it is declared. */
function resolveStructConstraints(
  checker: CheckerContext,
  module: ModuleId,
  parameter: TypeParameter,
): readonly StructConstraintModel[] {
  return parameter.constraints.flatMap((node) =>
    node.kind === 'StructConstraint' ? [resolveStructConstraint(checker, module, node)] : [],
  );
}
