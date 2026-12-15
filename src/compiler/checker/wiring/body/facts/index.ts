/**
 * The facts a checked body answers (surface/body/checked-body.ts `BodyFacts`), each one entry of the
 * facts table (body-facts.ts). The body and its views are derived from the table: as checked, and
 * read through an instantiation, so no view passes a fact through unread.
 */

import type { Pass } from '../../../contexts/passes/passes.ts';
import { type FlowSource, flowsOf } from '../../../rules/flow/build/index.ts';
import type { BodyFacts, CheckedBody } from '../../../surface/body/checked-body.ts';
import { bodyFacts, type FactName, factNames } from './body-facts.ts';
import { instantiationBy } from './instantiation.ts';
import { joinedOf, type ToolReads } from './joined-body.ts';
import type { RecordedBody } from './recorded-body.ts';

/** The table as tools read it across passes: the facts it says a join for. */
const toolReads: ToolReads = bodyFacts;

/** The CheckedBody of what was checked as `pass` sees it. */
export function checkedAt(recorded: RecordedBody, pass: Pass): CheckedBody {
  const bodyAt = (inner: Pass) => checkedAt(recorded, inner);
  return bodyOf((name) => bodyFacts[name].at(recorded, pass, bodyAt), recorded.flows, {
    substitution: new Map(),
    concrete: (type) => type,
  });
}

/**
 * The body whose every fact `factOf` answers, read through `view`'s substitution, a declared type
 * made concrete as `view` says, its views read through the same table, its flows built from `flows`.
 */
function bodyOf(
  factOf: <Name extends FactName>(name: Name) => BodyFacts[Name],
  flows: FlowSource,
  { substitution, concrete }: Pick<CheckedBody, 'substitution' | 'concrete'>,
): CheckedBody {
  const answered: Partial<Record<FactName, unknown>> = {};
  for (const name of factNames) {
    answered[name] = factOf(name);
  }
  // Each fact was answered by its own entry above, so the record is whole.
  const facts = answered as BodyFacts;
  const body: CheckedBody = {
    ...facts,
    substitution,
    concrete,
    instantiated: (by, checker) => {
      const instantiation = instantiationBy(by, checker);
      return bodyOf(
        (name) => bodyFacts[name].instantiated(facts[name], instantiation),
        instantiation.flows(flows),
        { substitution: by, concrete: (type) => instantiation.declared(concrete(type)) },
      );
    },
    joinedWith: (others, rules) => joinedOf([body, ...others], rules, toolReads),
    ...flowsOf(flows, () => body),
  };
  return body;
}
