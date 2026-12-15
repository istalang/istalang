/**
 * What one entry of the facts table says (index.ts `bodyFacts`): how a fact is read as a pass
 * checked it, how an instantiation reads it, and how tools read it across passes if they do. Beside
 * it, the entries of what a body makes, every one of each in every pass: the calls it makes, the
 * types its values have, the conversions it records, each read as checked.
 */

import type { Pass } from '../../../contexts/passes/passes.ts';
import type { BodyFacts, CheckedBody } from '../../../surface/body/checked-body.ts';
import type { Instantiation } from './instantiation.ts';
import type { ToolRead } from './joined-body.ts';
import { firstPass } from './pass-joins.ts';
import type { RecordedBody } from './recorded-body.ts';

/**
 * How a body answers one fact: read as `pass` checked it, from what it recorded (`bodyAt` reads
 * the passes nested in it); and read through an instantiation.
 */
interface BodyFact<Fact> {
  readonly at: (recorded: RecordedBody, pass: Pass, bodyAt: (pass: Pass) => CheckedBody) => Fact;
  readonly instantiated: (fact: Fact, by: Instantiation) => Fact;
}

export type FactName = keyof BodyFacts;

/** How a body answers one fact, and how tools read it across passes if they do. */
export type FactEntry<Name extends FactName> = BodyFact<BodyFacts[Name]> & ToolRead<Name>;

/** A fact an instantiation reads as checked: nothing it answers holds a type. */
export function asChecked<Fact>(fact: Fact): Fact {
  return fact;
}

type MadeFact = 'madeCalls' | 'madeTypes' | 'madeFits';

export const madeFacts: { readonly [Name in MadeFact]: FactEntry<Name> } = {
  madeCalls: {
    at:
      ({ units }) =>
      () => [
        ...units.calls.entries().map(([site, call]) => ({ kind: 'call', site, call }) as const),
        ...units.calls
          .valueEntries()
          .map(([site, call]) => ({ kind: 'value', site, call }) as const),
        ...units.implicit.made(),
        ...units.literals.made(),
      ],
    instantiated: asChecked,
    joined: firstPass,
  },
  madeTypes: {
    at:
      ({ records, units }) =>
      () =>
        [
          ...records.types.entries(),
          ...records.expected.entries(),
          ...units.variables.declaredTypes(),
        ].map(([site, type]) => ({ site, type })),
    instantiated: asChecked,
  },
  madeFits: {
    at:
      ({ records }) =>
      () =>
        records.fits.entries().flatMap(([, step]) => (step === 'misfit' ? [] : [step])),
    instantiated: asChecked,
  },
};
