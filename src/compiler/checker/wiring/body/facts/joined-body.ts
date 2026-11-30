/**
 * A body's facts as tools read them across the passes of the field loops around a node
 * (surface/denotation.ts `JoinedBody`): each fact tools read joined as its entry in the facts table
 * (index.ts) says, under the name tools read it by: joined into one answer, listed pass by pass,
 * or both.
 */

import type { PassAnswers } from '../../../contexts/passes/pass-views.ts';
import type { BodyFacts, CheckedBody } from '../../../surface/body/checked-body.ts';
import {
  type JoinedBody,
  joinedFacts,
  type ListedFacts,
  listedFacts,
} from '../../../surface/denotation.ts';
import type { TypeRules } from '../../../types/type/type-rules.ts';

/** How tools read a fact across the passes of the field loops around a node, as one answer. */
export interface JoinedFact<Fact> {
  readonly joined: (answers: PassAnswers<Fact>, rules: TypeRules) => Fact;
}

type ListedName = keyof typeof listedFacts;

/** How tools read a fact across passes as the list of what each pass answered (`ListedFacts`). */
export interface ListedFact<Name extends ListedName> {
  readonly listed: (
    answers: PassAnswers<BodyFacts[Name]>,
    rules: TypeRules,
  ) => ListedFacts[(typeof listedFacts)[Name]];
}

type JoinedName = (typeof joinedFacts)[number];

type JoinedReads = { readonly [Name in JoinedName]: JoinedFact<BodyFacts[Name]> };

type ListedReads = { readonly [Name in ListedName]: ListedFact<Name> };

/** How each fact tools read is joined, listed, or both. */
export type Joins = JoinedReads & ListedReads;

/** How a fact is read across passes where tools read it (`Joins`). */
export type ToolRead<Name extends keyof BodyFacts> = (Name extends JoinedName
  ? JoinedFact<BodyFacts[Name]>
  : unknown) &
  (Name extends ListedName ? ListedFact<Name> : unknown);

/** `bodies`, the passes of one text, read as one: each fact joined or listed as `joins` says. */
export function joinedOf(
  bodies: PassAnswers<CheckedBody>,
  rules: TypeRules,
  reads: Joins,
): JoinedBody {
  const joins: JoinedReads = reads;
  const lists: ListedReads = reads;
  const answersOf = <Name extends keyof BodyFacts>(name: Name): PassAnswers<BodyFacts[Name]> => {
    const [first, ...others] = bodies;
    return [first[name], ...others.map((each) => each[name])];
  };
  const joinedFact = <Name extends JoinedName>(name: Name) =>
    joins[name].joined(answersOf(name), rules);
  const listedFact = <Name extends ListedName>(name: Name) =>
    lists[name].listed(answersOf(name), rules);
  const answered: Partial<Record<keyof JoinedBody, unknown>> = {};
  for (const name of joinedFacts) {
    answered[name] = joinedFact(name);
  }
  for (const name of Object.keys(listedFacts) as ListedName[]) {
    answered[listedFacts[name]] = listedFact(name);
  }
  // Each fact was read by its own entry, under the name tools read it by, so the record is whole.
  return answered as JoinedBody;
}
