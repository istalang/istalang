/**
 * What one instantiation does to each part a checked body records (§8.1): a body is checked once,
 * generically, so what runs for one instantiation reads it with every type it records substituted.
 * The body's facts table (index.ts) says which part each fact is made of; the parts are substituted
 * here. The calls a body records stay as checked: closing one takes the instantiation's witnesses
 * too, which its reader has, so the reader closes it (lowering, through
 * surface/calls/witness-closing.ts; rules/computation/ for a default's). Lowering reads a function
 * instance's body this way, and compile time a field's default for the literal running it.
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { FactSlots } from '../../../contexts/body/record-settling.ts';
import type { FlowSource } from '../../../rules/flow/build/index.ts';
import type { InstantiationReads } from '../../../surface/body/checked-body.ts';
import type { FitStep } from '../../../surface/body/checked-fit.ts';
import type { FieldPass } from '../../../surface/body/checked-iteration.ts';
import { withoutDifferences } from '../../../types/algebra/layout.ts';
import type { Substitution } from '../../../types/parts/substitution.ts';
import { keyName } from '../../../types/traits/fields/struct-keys.ts';
import { unfolded } from '../../../types/type/computed-types.ts';
import { inFieldOrder } from '../../../types/type/fields/field-order.ts';
import { membersOf, type ParameterKey, type Type } from '../../../types/type/index.ts';
import { literalType } from '../../../types/type/literals.ts';
import { isPrimitive } from '../../../types/type/primitives.ts';
import { type FactSubstitution, factSubstitution, mapFactSlots } from './fact-substitution.ts';
import { instantiatedFits } from './instantiated-fits.ts';
/** One instantiation: each kind of part a body records, as it reads it. */
export interface Instantiation extends FactSlots {
  readonly substitution: Substitution;
  readonly checker: InstantiationReads;
  /** A type as substituted, a recursive one unfolded (§4.6): what an expression is read as. */
  readonly concrete: (type: Type) => Type;
  /**
   * A type the body's declaration names, as lowering's `concreteIn` makes it concrete: substituted
   * and laid out, a recursive one left as it is.
   */
  readonly declared: (type: Type) => Type;
  /** The steps a conversion the body records takes here (instantiated-fits.ts). */
  readonly fits: (step: FitStep) => readonly FitStep[];
  /**
   * A field loop's passes: each one's key and value substituted, and its body read the same way;
   * the pass of the fields a struct constraint leaves unnamed, once they are all known, one pass
   * per field, every pass then in field order (§5.2), as the loop runs them.
   */
  readonly passes: (passes: readonly FieldPass[]) => readonly FieldPass[];
  /** What a body's flows are built from: its roots' parameters and its calls' results substituted. */
  readonly flows: (source: FlowSource) => FlowSource;
}

/** Substitution precedes layout erasure, so a difference can first reduce at the instance. */
function substitutedBy(substitution: Substitution, checker: InstantiationReads): FactSubstitution {
  return factSubstitution(substitution, checker.typeRules, (type) =>
    withoutDifferences(type, checker.typeRules),
  );
}

/** The instantiation `substitution` makes, for reading a body checked once (§8.1). */
export function instantiationBy(
  substitution: Substitution,
  checker: InstantiationReads,
): Instantiation {
  const substituted = substitutedBy(substitution, checker);
  // A body reads one type at many nodes, and lowering reads each node's again and again.
  const concreteTypes = new WeakMap<Type, Type>();
  const concrete = (type: Type) =>
    memo(concreteTypes, type, () => unfolded(substituted.type(type)));
  // Read as an expression's type is, so a step's temporary is of the type its value is read as.
  const fits = (step: FitStep) => instantiatedFits(step, { concrete, fitOf: checker.fitOf });
  return {
    substitution,
    checker,
    concrete,
    declared: substituted.type,
    fits,
    ...mapFactSlots(checker, substituted, concrete, fits),
    flows: ({ module, concrete: read, roots }) => ({
      module,
      concrete: (type) => concrete(read(type)),
      roots: roots.map(({ root, parameters }) => ({
        root,
        parameters: parameters.map((parameter) => ({
          ...parameter,
          type: concrete(parameter.type),
        })),
      })),
    }),
    passes: (passes) => {
      const split = passes.flatMap((pass) => {
        const known = knownFields(pass, substituted);
        return known === undefined
          ? [instantiatedPass(pass, substitution, checker)]
          : known.names.map((name) =>
              instantiatedPass(
                { ...pass, visits: { kind: 'field', name } },
                new Map([...substitution, [known.key, literalType(name)]]),
                checker,
              ),
            );
      });
      const named = split.flatMap((pass) =>
        pass.visits.kind === 'field' ? [{ name: pass.visits.name, pass }] : [],
      );
      return named.length === split.length ? inFieldOrder(named).map(({ pass }) => pass) : split;
    },
  };
}

/** `pass` read through `substitution`: its key, value and body. */
function instantiatedPass(
  { visits, key, value, body }: FieldPass,
  substitution: Substitution,
  checker: InstantiationReads,
): FieldPass {
  const substituted = substitutedBy(substitution, checker);
  return {
    visits,
    key: substituted.type(key),
    value: substituted.type(value),
    body: body.instantiated(substitution, checker),
  };
}

/**
 * The names of the fields the pass of the others ranges over once the substitution knows them all
 * (§11.2), and the key standing for each; undefined for any other pass, or while some are unknown.
 */
function knownFields(
  { visits, key }: FieldPass,
  substituted: FactSubstitution,
): { readonly names: readonly string[]; readonly key: ParameterKey } | undefined {
  if (visits.kind !== 'others' || key.kind !== 'parameter') {
    return undefined;
  }
  const ranged = substituted.type(key);
  const members =
    ranged.kind === 'parameter' && ranged.memberOf !== undefined ? membersOf(ranged.memberOf) : [];
  const names = members.flatMap((member) =>
    isPrimitive(member, 'Never') ? [] : [keyName(member)],
  );
  return members.length > 0 && names.every((name): name is string => name !== undefined)
    ? { names, key: key.declaration }
    : undefined;
}
