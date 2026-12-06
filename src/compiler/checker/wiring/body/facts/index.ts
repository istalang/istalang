/**
 * The facts a checked body answers (surface/body/checked-body.ts `BodyFacts`), each one entry of
 * `bodyFacts`: how it is read as a pass checked it, from what checking recorded (recorded-body.ts);
 * how an instantiation reads it, from the parts its answers are made of (instantiation.ts); and, for
 * a fact tools read (surface/denotation.ts `JoinedBody`), how the passes of the field loops around
 * a node join it (pass-joins.ts). The body and its views are derived from the table, so a fact
 * added to the contract fails to typecheck until its entry says how each view reads it, and no
 * view passes a fact through unread.
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { FieldLoopHeader } from '../../../../syntax/expressions/collections.ts';
import type { Pass } from '../../../contexts/passes/passes.ts';
import { type FlowSource, flowsOf } from '../../../rules/flow/build/index.ts';
import type { BodyFacts, CheckedBody } from '../../../surface/body/checked-body.ts';
import type { FieldPass } from '../../../surface/body/checked-iteration.ts';
import { mappedPropagation } from '../../../surface/body/propagation.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import { instantiatedDecision } from './instantiated-decisions.ts';
import { type Instantiation, instantiationBy } from './instantiation.ts';
import { joinedOf, type ToolRead, type ToolReads } from './joined-body.ts';
import {
  distinctCallees,
  everyDistinct,
  everyListed,
  firstFound,
  firstPass,
  firstRecorded,
  typesJoined,
} from './pass-joins.ts';
import { coreAt, type RecordedBody, throughCore } from './recorded-body.ts';

/**
 * How a body answers one fact: read as `pass` checked it, from what it recorded (`bodyAt` reads
 * the passes nested in it); and read through an instantiation.
 */
interface BodyFact<Fact> {
  readonly at: (recorded: RecordedBody, pass: Pass, bodyAt: (pass: Pass) => CheckedBody) => Fact;
  readonly instantiated: (fact: Fact, by: Instantiation) => Fact;
}

type FactName = keyof BodyFacts;

/** How a body answers one fact, and how tools read it across passes if they do. */
type FactEntry<Name extends FactName> = BodyFact<BodyFacts[Name]> & ToolRead<Name>;

/**
 * How a body answers each fact of the contract: an entry per `BodyFacts` member, none missing, and
 * a join for exactly the facts tools read.
 */
const bodyFacts: { readonly [Name in FactName]: FactEntry<Name> } = {
  typeOf: {
    at: (recorded, pass) => (expression) =>
      recorded.records.types.get(expression, pass) ??
      recorded.records.types.get(coreAt(recorded, pass, expression), pass),
    instantiated: (typeOf, by) => readThrough(typeOf, by.concrete),
    joined: typesJoined,
    listed: (answers) => everyDistinct(answers, sameNormalForm),
  },
  writtenTypeOf: {
    at:
      ({ units }, pass) =>
      (node) =>
        units.writtenTypes.of(node, pass),
    instantiated: (writtenTypeOf, by) => readThrough(writtenTypeOf, by.concrete),
    joined: typesJoined,
    listed: (answers) => everyDistinct(answers, sameNormalForm),
  },
  expectedOf: {
    at: (recorded, pass) => (site) =>
      recorded.records.expected.get(site, pass) ??
      recorded.records.expected.get(coreAt(recorded, pass, site), pass),
    instantiated: (expectedOf, by) => readThrough(expectedOf, by.concrete),
    joined: typesJoined,
  },
  resolved: {
    at: (recorded, pass) => throughCore(recorded, pass, recorded.units.calls.at(pass)),
    instantiated: asChecked,
    listed: distinctCallees,
  },
  functionValues: {
    at: (recorded, pass) => recorded.units.calls.valuesAt(pass),
    instantiated: asChecked,
    listed: distinctCallees,
  },
  valueCalls: {
    at: (recorded, pass) => throughCore(recorded, pass, recorded.units.valueCalls.at(pass)),
    instantiated: asChecked,
    joined: firstRecorded,
  },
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
  implicitCallOf: {
    at:
      ({ units }, pass) =>
      (node, role) =>
        units.implicit.of(node, role, pass),
    instantiated: asChecked,
  },
  collectionFormOf: {
    at:
      ({ units }, pass) =>
      (literal) =>
        units.collections.of(literal, pass),
    instantiated: asChecked,
  },
  iterationOf: {
    at:
      ({ units }, pass) =>
      (iteration) =>
        units.iterations.formOf(iteration, pass),
    instantiated: (iterationOf, by) => readThrough(iterationOf, by.iteration),
  },
  fitsAt: {
    at:
      ({ records }, pass) =>
      (site) => {
        const step = records.fits.get(site, pass);
        if (step === 'misfit') {
          return step;
        }
        return step === undefined ? [] : [step];
      },
    instantiated: (fitsAt, by) => (site) => {
      const fitted = fitsAt(site);
      return fitted === 'misfit' ? fitted : fitted.flatMap(by.fits);
    },
  },
  targetsOf: {
    at:
      ({ units }, pass) =>
      (owner) =>
        units.variables.targetsOf(owner, pass),
    instantiated: (targetsOf, by) => (owner) => targetsOf(owner).map(by.target),
  },
  assignedOf: {
    at:
      ({ units }, pass) =>
      (assignment) =>
        units.variables.assignedOf(assignment, pass),
    instantiated: (assignedOf, by) => (assignment) => assignedOf(assignment).map(by.assigned),
  },
  inCell: {
    at:
      ({ units }) =>
      (name) =>
        units.variables.inCell(name),
    instantiated: asChecked,
  },
  isChangeable: {
    at:
      ({ units }) =>
      (variable) =>
        units.variables.isChangeable(variable),
    instantiated: asChecked,
    joined: firstPass,
  },
  functionOf: {
    at:
      ({ units }, pass) =>
      (node) =>
        units.functions.checkedOf(node, pass),
    instantiated: (functionOf, by) => readThrough(functionOf, by.function),
    listed: (answers) =>
      everyDistinct(answers, (one, other) => sameNormalForm(one.type, other.type)),
  },
  sourcesOf: {
    at:
      ({ units }, pass) =>
      (literal) =>
        units.literals.sourcesOf(literal, pass),
    instantiated: asChecked,
  },
  literalFieldsOf: {
    at:
      ({ units }, pass) =>
      (literal) =>
        units.literals.fieldsOf(literal, pass),
    instantiated: (fieldsOf, by) => readThrough(fieldsOf, (fields) => fields.map(by.field)),
    joined: firstFound,
  },
  patternOf: {
    at:
      ({ units }, pass) =>
      (pattern) =>
        units.patterns.patternOf(pattern, pass),
    instantiated: (patternOf, by) => readThrough(patternOf, by.pattern),
    joined: firstFound,
  },
  matchedTypeOf: {
    at:
      ({ units }, pass) =>
      (node) =>
        units.patterns.matchedTypeOf(node, pass),
    instantiated: (matchedTypeOf, by) => readThrough(matchedTypeOf, by.concrete),
    joined: typesJoined,
  },
  patternFieldsOf: {
    at:
      ({ units }, pass) =>
      (pattern) =>
        units.patterns.fieldsOf(pattern, pass),
    instantiated: (fieldsOf, by) => readThrough(fieldsOf, (fields) => fields.map(by.field)),
    joined: firstFound,
  },
  chainOf: {
    at:
      ({ units }, pass) =>
      (link) =>
        units.chains.chainOf(link, pass),
    instantiated: (chainOf, by) => readThrough(chainOf, by.chain),
    joined: firstFound,
  },
  fieldReadOf: {
    at:
      ({ units }, pass) =>
      (reading) =>
        units.fieldReads.of(reading, pass),
    instantiated: (fieldReadOf, by) => readThrough(fieldReadOf, by.fieldRead),
    joined: firstFound,
  },
  declaredTypeOf: {
    at:
      ({ units }, pass) =>
      (name) =>
        units.variables.declaredTypeOf(name, pass),
    instantiated: (declaredTypeOf, by) => readThrough(declaredTypeOf, by.concrete),
    joined: typesJoined,
  },
  fieldGivenBy: {
    at:
      ({ records }, pass) =>
      (giver) =>
        records.givenFields.get(giver, pass),
    instantiated: (fieldGivenBy, by) => readThrough(fieldGivenBy, by.field),
    joined: firstFound,
  },
  keyFieldsOf: {
    at:
      ({ records }, pass) =>
      (literal) =>
        records.keyFields.get(literal, pass) ?? [],
    instantiated: (fieldsOf, by) => (literal) => fieldsOf(literal).map(by.field),
    joined: everyListed,
  },
  coreOf: {
    at:
      ({ units }, pass) =>
      (node) =>
        units.sugars.coreOf(node, pass),
    instantiated: asChecked,
    joined: firstFound,
  },
  chosenEntityOf: {
    at:
      ({ records }, pass) =>
      (name) =>
        records.chosenEntities.get(name, pass),
    instantiated: asChecked,
    joined: firstFound,
  },
  candidatesAt: {
    at: (recorded, pass) => (site) =>
      recorded.units.calls.candidatesAt(coreAt(recorded, pass, site), pass),
    instantiated: asChecked,
    joined: everyListed,
  },
  labels: {
    at: ({ units }) => units.labels,
    instantiated: asChecked,
    joined: firstPass,
  },
  passesOf: {
    at:
      ({ records }, pass, bodyAt) =>
      (header) =>
        (records.fieldPasses.get(header, pass) ?? []).map(({ pass: inner, ...each }) => ({
          ...each,
          body: bodyAt(inner),
        })),
    instantiated: (passesOf, by) => {
      const passes = new WeakMap<FieldLoopHeader, readonly FieldPass[]>();
      return (header) => memo(passes, header, () => by.passes(passesOf(header)));
    },
  },
  decisionOf: {
    at:
      ({ units }, pass) =>
      (node) =>
        units.decisions.decisionOf(node, pass),
    instantiated: (decisionOf, by) =>
      readThrough(decisionOf, (decision) =>
        instantiatedDecision(decision, { concrete: by.concrete, rules: by.checker.typeRules }),
      ),
  },
  stopsAt: {
    at:
      ({ units }, pass) =>
      (operation) =>
        units.decisions.stopsAt(operation, pass),
    instantiated: asChecked,
  },
  propagationOf: {
    at:
      ({ units }, pass) =>
      (node) =>
        units.decisions.propagationOf(node, pass),
    instantiated: (read, by) =>
      readThrough(read, (propagation) => mappedPropagation(propagation, by.concrete)),
  },
  narrowedFrom: {
    at:
      ({ units }, pass) =>
      (read) =>
        units.narrowedReads.narrowedFrom(read, pass),
    instantiated: (narrowedFrom, by) => readThrough(narrowedFrom, by.concrete),
  },
  variantsOf: {
    at:
      ({ units }, pass) =>
      (read) =>
        units.narrowedReads.variantsOf(read, pass),
    instantiated: asChecked,
    joined: firstFound,
  },
  result: {
    at: ({ result }) => result,
    instantiated: (result, by) => by.concrete(result),
  },
};

const factNames = Object.keys(bodyFacts) as readonly FactName[];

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

/** A fact by node with each answer read through `part`, the answer of none staying none. */
function readThrough<Args extends unknown[], Answer>(
  read: (...args: Args) => Answer | undefined,
  part: (answer: Answer) => Answer,
): (...args: Args) => Answer | undefined {
  return (...args) => {
    const answer = read(...args);
    return answer === undefined ? undefined : part(answer);
  };
}

/** A fact an instantiation reads as checked: nothing it answers holds a type. */
function asChecked<Fact>(fact: Fact): Fact {
  return fact;
}
