/**
 * The analyses and summaries of the program's functions at one grain (type-facts/reach.ts), bottom
 * up (lifetimes.ts): the `handles` grain's, which the rule reports cycles from, and the `nodes`
 * grain's, the facts copies are stated over (proposal 25B, rule 5), which nothing reports from.
 *
 * - **Bottom up, by summaries** (design.md §5.3): a function's analysis reads the summaries of
 *   what it calls, never their bodies. A group of functions calling each other is solved together,
 *   from summaries that do nothing, until none changes: the lattice over a group's inputs is
 *   finite.
 * - **Entries** (design.md §8): each group's analyses; each function's summary, which an edit
 *   keeping its effects leaves equal, so its callers stop there; each default's result. A grain's
 *   entries are computed only when something asks for that grain, so the `nodes` grain costs
 *   nothing until a rule reads copies.
 */

import { sameEntries } from '../../../../foundation/structures/equality.ts';
import type { Asked } from '../../../../foundation/structures/memo/entries/entry.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { isFieldsFunction } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import type { FunctionCall, ResolvedCall } from '../../surface/calls/resolved-call.ts';
import {
  callSubstitution,
  instanceOf,
  instanceWitness,
} from '../../surface/calls/witness-closing/index.ts';
import { isCloneFunction } from '../../surface/declared/language-functions.ts';
import { givesFuture, keptParameters, referenceParameters } from '../../surface/flow/flow-graph.ts';
import { conversionsOf } from '../../types/fitting/any-conversions.ts';
import { boundKeyOf } from '../../types/identity/type-keys/structure.ts';
import { substitute } from '../../types/parts/substitution.ts';
import type { Type } from '../../types/type/index.ts';
import { hasBody } from '../flow/function-code.ts';
import type { AnalysisContext } from './analysis/context.ts';
import { grainPolicies } from './analysis/grains/policy.ts';
import { type Analysis, analyze } from './analysis/index.ts';
import {
  type DefaultResults,
  doesNothing,
  type FunctionAnalysis,
  type GroupAnalyses,
  hasCode,
  sameGroupAnalyses,
} from './call-graph/groups.ts';
import { defaultsFound, withCode, withDefaults } from './declared.ts';
import { typeFactsOf } from './facts.ts';
import type { Input, WitnessInput } from './input.ts';
import { bodilessSummary, clonedSummary } from './summaries/declaration-summaries.ts';
import { callsPutIn, witnessesConvertedBy, witnessesOf } from './summaries/dispatch.ts';
import { sameValue } from './summaries/given-value.ts';
import { emptySummary, type Summary, sameSummary } from './summaries/summary.ts';
import { type GivenValue, unrelatedValue } from './summaries/summary-items.ts';
import { summarizedByDeclaration } from './type-facts/externs.ts';
import type { Grain } from './type-facts/reach.ts';

/**
 * The rounds a recursive group's analyses may take before they settle. Each round's summaries only
 * add to the last's, over a group's finitely many inputs, so real groups settle in a handful; one
 * that doesn't is a summary with two forms, which the limit turns from a hang into a failure.
 */
const groupRoundLimit = 1000;

/** What a grain's run reads of the rule over the program, alike at every grain. */
export interface GrainDeps {
  readonly checker: CheckerContext;
  /** The members of `declaration`'s recursive group, the first naming it; itself alone if none. */
  readonly groupOf: (declaration: FunctionDeclaration) => readonly FunctionDeclaration[];
  /** The functions with code `caller` calls, which its analysis reads the summaries of. */
  readonly calleesOf: (caller: FunctionDeclaration) => readonly FunctionDeclaration[];
  /**
   * The transients (§7.1) a future holds, its call made by `running`'s code to `callees`; every
   * one where either is unknown (type-facts/transients.ts).
   */
  readonly transientsHeldByFuture: (
    running: FunctionDeclaration | undefined,
    callees: readonly FunctionDeclaration[] | undefined,
  ) => readonly Input[];
}

export class GrainRun {
  readonly grain: Grain;
  readonly #deps: GrainDeps;
  readonly #analyses: EntryTable<CheckerNote, FunctionDeclaration, GroupAnalyses>;
  readonly #summaries: EntryTable<CheckerNote, FunctionDeclaration, Summary>;
  readonly #defaultResults: EntryTable<CheckerNote, FunctionDeclaration, DefaultResults>;
  /**
   * The witness each instance of a function was given for a requirement, asked at every call of it
   * that substitutes one: keyed by the identities of the required parameter, the function and the
   * requirement's trait bound, and the instance's type arguments, whose witnesses follow from them.
   * A memo of this checker's, not an entries table: identities are numbered per checker, so an
   * entry a later revision took over would answer for another revision's objects.
   */
  readonly #witnesses = new Map<string, WitnessFound>();
  readonly context: AnalysisContext;

  constructor(grain: Grain, deps: GrainDeps) {
    const { checker } = deps;
    this.grain = grain;
    this.#deps = deps;
    this.#analyses = checker.entries.table({
      name: `lifetime ${grain} analyses`,
      compute: (first: FunctionDeclaration) => this.#analyzeGroup(deps.groupOf(first)),
      // Reached again only where a default types its own function, an error of its own (§6.1).
      cyclic: { standIn: () => new Map() },
    });
    this.#summaries = checker.entries.table<FunctionDeclaration, Summary>({
      name: `lifetime ${grain} summaries`,
      compute: (declaration) => this.#summaryOf(declaration),
      equal: sameSummary,
      // A fields function's defaults reaching it again build its value as it stands.
      cyclic: {
        standIn: (declaration) =>
          isFieldsFunction(declaration)
            ? bodilessSummary(checker, declaration, grain)
            : emptySummary,
      },
      // Bottom up by the table's own order too, so a chain of callers is no chain of host calls.
      askedFirst: (declaration) => this.#summariesRead(declaration),
    });
    this.#defaultResults = checker.entries.table({
      name: `lifetime ${grain} default results`,
      compute: (declaration: FunctionDeclaration) => this.analysisOf(declaration).defaults.results,
      equal: sameEntries(sameValue),
    });
    this.context = this.#contextOf(checker);
  }

  /** What every function's analysis reads of the program at this grain. */
  #contextOf(checker: CheckerContext): AnalysisContext {
    return {
      facts: typeFactsOf(checker, this.grain),
      policy: grainPolicies[this.grain],
      calleeSummary: (call) => this.calleeSummary(call),
      parametersOf: (declaration) => checker.parametersOf(declaration),
      defaultResult: (declaration, index) => this.#defaultResult(declaration, index, undefined),
      substitute: (type, call) => substitutedIn(checker, type, call),
      readsWhatItIterates: (iterate) => checker.isStd(checker.moduleOf(iterate)),
      isClone: (callee) => isCloneFunction(checker, callee),
      witnessesOf: (call) => witnessesOf(checker, call),
      witnessFor: (witness, call) => this.#witnessFor(checker, witness, call),
      conversionsOf: (copied) => conversionsOf(checker, copied),
      callsPutIn: (conversion) => callsPutIn(checker, conversion),
      witnessesConvertedBy: (flow, operation) => witnessesConvertedBy(checker, flow, operation),
      transientsHeldByFuture: this.#deps.transientsHeldByFuture,
      givesFuture: (type) => givesFuture(checker, type),
    };
  }

  /** The witness `call`'s instance was given for `witness`'s requirement (`#witnesses`). */
  #witnessFor(
    checker: CheckerContext,
    { requirement }: WitnessInput,
    call: FunctionCall,
  ): ResolvedCall | undefined {
    const { identityOf, typeKey } = checker.typeKeys;
    const bound = boundKeyOf(requirement.traitBound, identityOf, typeKey);
    const instance = call.typeArguments.map(typeKey).join(',');
    const key = `${identityOf(requirement.on)}.${requirement.member}:${bound} ${identityOf(call.function)}<${instance}>`;
    return memo(this.#witnesses, key, () => ({
      call: instanceWitness(requirement, instanceOf(call), checker),
    })).call;
  }

  /** What `call`'s function does at this grain: its summary. */
  calleeSummary(call: FunctionCall): Summary {
    return this.summaryOf(call.function);
  }

  /** What calling `declaration` does at this grain: its summary entry. */
  summaryOf(declaration: FunctionDeclaration): Summary {
    return this.#summaries.get(declaration);
  }

  /** `declaration`'s analysis, its body's and its defaults', as its group settled. */
  analysisOf(declaration: FunctionDeclaration): FunctionAnalysis {
    const [first] = this.#deps.groupOf(declaration) as [FunctionDeclaration];
    return this.#analyses.get(first).get(declaration) ?? doesNothing;
  }

  /**
   * Analyses a group's members together, bodies and defaults, from analyses doing nothing, until
   * no summary changes, a default's included: a default may call back into the group.
   */
  #analyzeGroup(members: readonly FunctionDeclaration[]): GroupAnalyses {
    const [first] = members as [FunctionDeclaration];
    const recursive = members.length > 1 || this.#deps.calleesOf(first).includes(first);
    let current: GroupAnalyses = new Map(members.map((member) => [member, doesNothing] as const));
    for (let round = 0; round < groupRoundLimit; round += 1) {
      const next = this.#analyzeRound(members, current, recursive);
      if (!recursive || sameGroupAnalyses(current, next)) {
        return next;
      }
      current = next;
    }
    return unreachable(
      `The lifetime analyses of ${members.map(({ name }) => name.text).join(', ')} never settled: ` +
        'a summary built in more than one form tells two rounds apart.',
    );
  }

  /** One round of a group's analyses, reading the round before's as `guesses`. */
  #analyzeRound(
    members: readonly FunctionDeclaration[],
    guesses: GroupAnalyses,
    recursive: boolean,
  ): GroupAnalyses {
    return new Map(
      members.map((member) => [member, this.#analyzeFunction(member, guesses, recursive)]),
    );
  }

  /** `declaration`'s analysis, its body's and its defaults', reading `group`'s as guessed. */
  #analyzeFunction(
    declaration: FunctionDeclaration,
    group: GroupAnalyses,
    recursive: boolean,
  ): FunctionAnalysis {
    const context: AnalysisContext = {
      ...this.context,
      calleeSummary: (call) => group.get(call.function)?.summary ?? this.calleeSummary(call),
      defaultResult: (callee, index) => this.#defaultResult(callee, index, group),
    };
    const own = this.#ownAnalysis(declaration, context, recursive);
    const defaults = defaultsFound(
      this.#deps.checker,
      context,
      { declaration, own: own.summary },
      recursive,
    );
    return {
      ...own,
      ...withCode([own, defaults.code]),
      summary: withDefaults(own.summary, defaults),
      violations: [...own.violations, ...defaults.violations],
      defaults,
    };
  }

  /** What `declaration` does but for its defaults: its body's analysis, or a native's or fields'. */
  #ownAnalysis(
    declaration: FunctionDeclaration,
    context: AnalysisContext,
    recursive: boolean,
  ): Analysis {
    const { checker } = this.#deps;
    if (!hasBody(declaration)) {
      return { ...doesNothing, summary: bodilessSummary(checker, declaration, this.grain) };
    }
    const flow = checker.bodyFlowOf(declaration);
    if (flow === undefined) {
      return doesNothing;
    }
    const parameters = checker.parametersOf(declaration);
    return analyze(context, flow, {
      running: declaration,
      isAsync: declaration.qualifiers.async !== undefined,
      references: referenceParameters(flow, parameters),
      kept: keptParameters(flow, parameters),
      recursive,
    });
  }

  /**
   * What the default of `callee`'s parameter at `index` relates to: a group member's guess, or an
   * entry of its own, so an edit inside `callee`'s body keeping it stops there, as its summary
   * does.
   */
  #defaultResult(
    callee: FunctionDeclaration,
    index: number,
    group: GroupAnalyses | undefined,
  ): GivenValue {
    const results = group?.get(callee)?.defaults.results ?? this.#defaultResults.get(callee);
    return results.get(index) ?? unrelatedValue;
  }

  /**
   * What calling `declaration` does, one entry for every kind of function, so a call reads one: a
   * body's summary, a native's declaration (design.md §6.4) or a fields function's construction,
   * each with what its defaults do, since a call may run any of them.
   */
  #summaryOf(declaration: FunctionDeclaration): Summary {
    const { checker } = this.#deps;
    return (
      clonedSummary(checker, declaration, this.grain) ??
      (analyzedForCallers(checker, declaration)
        ? this.analysisOf(declaration).summary
        : bodilessSummary(checker, declaration, this.grain))
    );
  }

  /**
   * The summaries `declaration`'s own entry is sure to read: those of what its group calls outside
   * itself, where its summary is its analysis's. A member of its group is read off the group's
   * rounds, never off the table.
   */
  #summariesRead(declaration: FunctionDeclaration): readonly Asked<FunctionDeclaration, void>[] {
    const { checker, groupOf, calleesOf } = this.#deps;
    if (
      clonedSummary(checker, declaration, this.grain) !== undefined ||
      !analyzedForCallers(checker, declaration)
    ) {
      return [];
    }
    const group = groupOf(declaration);
    return group
      .flatMap(calleesOf)
      .filter((callee) => !group.includes(callee))
      .map((callee) => ({ key: callee, context: undefined }));
  }
}

/** Whether `declaration`'s callers read its body's analysis, rather than its declaration. */
export function analyzedForCallers(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
): boolean {
  return hasCode(declaration) && !summarizedByDeclaration(checker, declaration);
}

/** `type`, written in `call`'s function, as `call` instantiates it. */
function substitutedIn(checker: CheckerContext, type: Type, call: FunctionCall): Type {
  return substitute(type, callSubstitution(call), checker.typeRules);
}

/** A witness an instance was given, or none (`GrainRun.#witnesses`). */
interface WitnessFound {
  readonly call: ResolvedCall | undefined;
}
