/**
 * The facts of one body as it is checked (../../contexts/narrowing.ts): the facts where checking
 * stands, and the outcomes of the condition checked last, which the construct composing it reads
 * at once.
 *
 * - A condition's outcomes pass from the node noting them to the construct that checked it, never
 *   further: `outcomes` forgets any noted before the check, so a node checked again in another pass
 *   or a node noting none never reads another check's.
 * - A condition is read as what checking checked for it (`checkedCondition`), as deciding it is.
 * - A test its types fix notes its other outcome never runs (`decided`), so a condition is decided
 *   by the outcomes `not`, `and` and `or` compose (`decidedBy`), with no second composition.
 * - A statement teaches what follows it by `advance`, within the frame the construct around it ran
 *   it in (`within`, `flow`), which ends with the facts where its work ended.
 * - A `let` narrows unless a nested function changes it (./changes.ts): what changes it elsewhere
 *   is known only where checking reaches it, so a nested function's capture forgets what a change
 *   may reach where it may come before what it reads. A loop's head joins what holds before it
 *   with what its turns bring back (./loop-turns.ts).
 * - A value's parts change with it: assigning it, or passing it whole, forgets them too; a callee
 *   taking it by `&` as it reads may change its parts only (`changedWithin`), as an element's write
 *   does its container's (./paths.ts `changedPath`).
 * - What a pattern proves where it matches is taught by ./evidence.ts.
 * - A read records the variants of an enum it may hold, as it records a narrowed type, and only
 *   then: what reads it after reads that record (`variantsOf`), never the facts.
 */

import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { MemberAccess } from '../../../syntax/expressions/access/index.ts';
import type { Lambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../syntax/expressions/index.ts';
import type { TupleElement } from '../../../syntax/expressions/literals/tuples.ts';
import type { Loop } from '../../../syntax/statements/loops.ts';
import type { SyntaxNode } from '../../../syntax/tree/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import { encloses, precedes } from '../../../syntax/tree/span-order.ts';
import { nestsFunction } from '../../../syntax/tree/traversal.ts';
import type { CoreExpression } from '../../contexts/body/sugars.ts';
import type {
  Flowed,
  LoopRoutes,
  NarrowingChanges,
  NarrowingQueries,
  NarrowingRoutes,
} from '../../contexts/narrowing.ts';
import type {
  Evidence,
  Facts,
  Known,
  NotedTest,
  Outcomes,
  ValuePath,
  Variants,
} from '../../contexts/narrowing-facts.ts';
import type { AlgebraRules } from '../../types/algebra/algebra-rules.ts';
import { meetOf, membersHolding } from '../../types/algebra/index.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { widened } from '../../types/parts/widening.ts';
import type { Type } from '../../types/type/index.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';
import { type BodyOf, type ChangeSite, changeSitesIn } from './changes.ts';
import { withEvidence } from './evidence.ts';
import { assume, forgettingPath, joinFacts, knownOf, noFacts, unreachable } from './facts.ts';
import type { LoopTurns } from './loop-turns.ts';
import type { NarrowedReads } from './narrowed-reads.ts';
import {
  changedPath,
  declaredAt,
  type PathReads,
  pathOf,
  variablePath,
  writtenPathOf,
} from './paths.ts';

/** What the facts of a body read of it. */
export interface NarrowingReads extends Pick<PathReads, 'entityOf' | 'storedField'> {
  readonly rules: AlgebraRules & TypeRules;
  /** The core `node` was checked as, where it is a sugar. */
  readonly coreOf: (node: Expression) => CoreExpression | undefined;
  /** Records `type` as what `read` gives, a read found to give it after it was checked. */
  readonly recordType: (read: Expression, type: Type) => void;
  /** Whether `variable` is a parameter taking a reference, which its caller may change. */
  readonly isReference: (variable: VariableEntity) => boolean;
  /** `node` and the nodes holding it, innermost first, up to its item. */
  readonly holdersOf: (node: SyntaxNode) => readonly SyntaxNode[];
  /** A function's body, which its declaration holds apart. */
  readonly bodyOf: BodyOf;
  /** The type `variable` is declared with. */
  readonly declaredOf: (variable: VariableEntity) => Type;
  /** Whether `access`'s member names something on its target read as `type`, as a receiver. */
  readonly namesMember: (access: MemberAccess, type: Type) => boolean;
}

export class BodyNarrowing implements NarrowingRoutes, NarrowingChanges, NarrowingQueries {
  readonly #reads: NarrowingReads;
  readonly #narrowed: NarrowedReads;
  #current: Facts = noFacts;
  #last: { readonly node: Expression; readonly outcomes: Outcomes } | undefined;
  readonly #exits = new Map<Loop, LoopExits>();
  readonly #turns: LoopTurns;
  readonly #changes = new Map<VariableEntity, readonly ChangeSite[]>();
  readonly #paths: PathReads;

  /**
   * The facts of a body read as `reads` says, recording the reads they narrow in `narrowed`, its
   * loops' heads holding what `turns` says their turns bring back.
   */
  constructor(reads: NarrowingReads, narrowed: NarrowedReads, turns: LoopTurns) {
    this.#reads = reads;
    this.#narrowed = narrowed;
    this.#turns = turns;
    this.#paths = {
      entityOf: reads.entityOf,
      storedField: reads.storedField,
      isNarrowable: (variable) =>
        !(reads.isReference(variable) || this.#changesOf(variable).some((site) => site.nested)),
    };
  }

  get current(): Facts {
    return this.#current;
  }

  within<Result>(facts: Facts, work: () => Result): Result {
    return this.flow(facts, work).result;
  }

  flow<Result>(facts: Facts, work: () => Result): Flowed<Result> {
    const before = this.#current;
    this.#current = facts;
    try {
      const result = work();
      return { result, end: this.#current };
    } finally {
      this.#current = before;
    }
  }

  advance(facts: Facts): void {
    this.#current = facts;
  }

  exitTo(loop: Loop, exit: 'break' | 'continue', facts: Facts): void {
    this.#exits.get(loop)?.[exit].push(facts);
  }

  throughLoop(loop: Loop, check: () => LoopRoutes): readonly Facts[] {
    const head = this.#turns.head(loop, this.#current, (entry) =>
      this.#forgettingChanges(entry, (site) => site.loops.includes(loop)),
    );
    const exits: LoopExits = { break: [], continue: [] };
    this.#exits.set(loop, exits);
    try {
      const { leaving, turning } = this.within(head, check);
      this.#turns.turned(loop, head, [...turning, ...exits.continue]);
      return [...leaving, ...exits.break];
    } finally {
      this.#exits.delete(loop);
    }
  }

  capturedBy(node: Lambda | FunctionDeclaration): Facts {
    // A `let`, its changes and the functions capturing it share one body's segment (positions.ts).
    const at = node.span;
    return this.#forgettingChanges(
      this.#current,
      (site, root) =>
        precedes(at, site.at) ||
        site.loops.some((loop) => encloses(loop.span, at) && !encloses(loop.span, root.name.span)),
    );
  }

  narrowedFrom(read: Expression): Type | undefined {
    return this.#narrowed.narrowedFrom(read);
  }

  variantsOf(read: Expression): Variants | undefined {
    return this.#narrowed.variantsOf(read);
  }

  isStable(read: Expression): boolean {
    return pathOf(this.#paths, read) !== undefined;
  }

  knows(read: Expression): boolean {
    // Facts know only of stored fields, so asking them as written, before checking, is safe.
    const path = writtenPathOf(this.#paths, read);
    return path !== undefined && knownOf(this.#current, path) !== undefined;
  }

  assigned(target: Expression, { type, variants }: Known, declared: Type): void {
    const changed = changedPath(this.#paths, target, false);
    if (changed === undefined || changed.partsOnly) {
      // An element written changes its container's parts, by `&` (./paths.ts `reachOf`).
      this.#changed(target, false);
      return;
    }
    const { path } = changed;
    const { rules } = this.#reads;
    const held = membersHolding(declared, widened(type, 'kept', rules), rules);
    // Its parts are what was assigned; a value as wide as its place teaches nothing.
    const forgotten = forgettingPath(this.#current, path);
    const teaches = variants !== undefined || !sameNormalForm(held, declared);
    this.#current =
      type.kind === 'error' || !teaches
        ? forgotten
        : assume(forgotten, path, { learned: { type: held, variants }, rules });
  }

  passWhole(read: Expression): void {
    const declared = this.#narrowed.narrowedFrom(read);
    if (declared !== undefined) {
      // It reads as declared after all: so hover shows it, and flow reads its value whole.
      this.#reads.recordType(unparenthesized(read), declared);
      this.#narrowed.passedWhole(read);
    }
    this.#changed(read, false);
  }

  changedWithin(place: Expression): void {
    this.#changed(place, true);
  }

  /** Forgets what changing `place`, whole or with `partsOnly` its parts alone, may reach. */
  #changed(place: Expression, partsOnly: boolean): void {
    const changed = changedPath(this.#paths, place, partsOnly);
    if (changed !== undefined) {
      this.#current = forgettingPath(this.#current, changed.path, changed.partsOnly);
    }
  }

  readAs(read: Identifier | MemberAccess, variable: VariableEntity, declared: Type): Type {
    const path = variablePath(this.#paths, variable);
    const known = path === undefined ? undefined : this.#readKnown(read, path);
    // Routes joined back to every value declared narrow nothing, so flow projects nothing.
    if (known === undefined || sameNormalForm(known.type, declared)) {
      return declared;
    }
    this.#narrowed.record(read, declared);
    return known.type;
  }

  readPartAs(read: MemberAccess | TupleElement, declared: Type): Type {
    const path = pathOf(this.#paths, read);
    const known = path === undefined ? undefined : this.#readKnown(read, path);
    if (known === undefined) {
      return declared;
    }
    // What the part was known to hold, of what its target, narrowed since perhaps, says it may.
    const holds = meetOf(declared, known.type, this.#reads.rules);
    if (sameNormalForm(holds, declared)) {
      return declared;
    }
    this.#narrowed.record(read, declared);
    return holds;
  }

  holding(facts: Facts, subject: Expression, evidence: Evidence): Facts {
    const path = pathOf(this.#paths, subject);
    const { rules, declaredOf } = this.#reads;
    return withEvidence({ rules, declaredOf, paths: this.#paths }, facts, { path, evidence });
  }

  recordTest(test: Expression, { proven, decided }: NotedTest): Outcomes {
    const facts = this.#current;
    const whenTrue =
      proven === undefined ? facts : this.holding(facts, proven.subject, proven.proof.whenTrue);
    const whenFalse =
      proven === undefined
        ? facts
        : assume(facts, pathOf(this.#paths, proven.subject), {
            learned: proven.proof.whenFalse,
            rules: this.#reads.rules,
          });
    const outcomes = {
      whenTrue: decided === false ? unreachable(whenTrue) : whenTrue,
      whenFalse: decided === true ? unreachable(whenFalse) : whenFalse,
    };
    this.recordOutcomes(test, outcomes);
    return outcomes;
  }

  outcomes(condition: Expression, check: () => void): Outcomes {
    this.#last = undefined;
    check();
    const last = this.#noted();
    const facts = this.#current;
    return last?.node === checkedCondition(condition, this.#reads.coreOf)
      ? last.outcomes
      : { whenTrue: facts, whenFalse: facts };
  }

  recordOutcomes(condition: Expression, outcomes: Outcomes): void {
    this.#last = { node: condition, outcomes };
  }

  join(routes: readonly Facts[]): Facts {
    return joinFacts(routes, this.#reads.rules);
  }

  /**
   * What the facts know of `path`, which `read` reads, its variants recorded for what reads it
   * after (`variantsOf`).
   */
  #readKnown(read: Identifier | MemberAccess | TupleElement, path: ValuePath): Known | undefined {
    const known = knownOf(this.#current, path);
    if (known?.variants !== undefined) {
      this.#narrowed.recordVariants(read, known.variants);
    }
    return known;
  }

  /**
   * `facts`, forgetting what each change `picks` picks may reach of the `let` it changes: a method
   * call changes the value whole wherever its declared type names the method, which a receiver
   * passed whole needs (method-receivers.ts), whatever it reads as where the call stands
   * (./changes.ts). A part's declared type is read from its root's, which agrees with the part's
   * type as read at the call wherever only a union-member selection narrowed the root.
   */
  #forgettingChanges(
    facts: Facts,
    picks: (site: ChangeSite, root: VariableEntity) => boolean,
  ): Facts {
    let kept = facts;
    for (const root of facts.known.keys()) {
      for (const site of this.#changesOf(root)) {
        if (picks(site, root)) {
          const { steps, partsOnly, method } = site.reach;
          const path = { root, steps };
          const declared =
            method === undefined
              ? undefined
              : declaredAt(path, this.#reads.declaredOf(root), this.#reads.rules);
          const whole =
            method !== undefined &&
            (declared === undefined || this.#reads.namesMember(method, declared));
          kept = forgettingPath(kept, path, partsOnly && !whole);
        }
      }
    }
    return kept;
  }

  /** Where `variable`, a `let`, may change (./changes.ts); nowhere for any other variable. */
  #changesOf(variable: VariableEntity): readonly ChangeSite[] {
    const { owner } = variable;
    if (owner.kind !== 'VariableDeclaration' || !owner.isMutable) {
      return [];
    }
    let sites = this.#changes.get(variable);
    if (sites === undefined) {
      const { holdersOf, bodyOf, entityOf } = this.#reads;
      const holders = holdersOf(owner);
      const scope =
        holders.find((node) => node !== owner && nestsFunction(node)) ?? holders.at(-1) ?? owner;
      sites = changeSitesIn(bodyOf, scope, (name) => entityOf(name) === variable);
      this.#changes.set(variable, sites);
    }
    return sites;
  }

  /** The outcomes noted last, read past `check`, which may have noted them (a field TS narrows). */
  #noted(): { readonly node: Expression; readonly outcomes: Outcomes } | undefined {
    return this.#last;
  }
}

/** The facts at the `break`s leaving a loop, and at the `continue`s ending its turns. */
type LoopExits = Readonly<Record<'break' | 'continue', Facts[]>>;

/**
 * The value a condition whose outcomes are `outcomes` always has: true where only its holding runs,
 * false where only its failing does; undefined where both may, or neither, its route never running.
 */
export function decidedBy({ whenTrue, whenFalse }: Outcomes): boolean | undefined {
  return whenTrue.reachable === whenFalse.reachable ? undefined : whenTrue.reachable;
}

/**
 * The node checking checked for `condition`, which decides and teaches what it does: through
 * parentheses, a sugar's core (`coreOf`), and a block expression's last value, its statements
 * checked first.
 */
export function checkedCondition(
  condition: Expression,
  coreOf: (node: Expression) => CoreExpression | undefined,
): Expression {
  switch (condition.kind) {
    case 'Parenthesized':
      return checkedCondition(condition.expression, coreOf);
    case 'BlockExpression': {
      const last = condition.block.statements.at(-1);
      return last?.kind === 'ExpressionStatement'
        ? checkedCondition(last.expression, coreOf)
        : condition;
    }
    default: {
      const core = coreOf(condition);
      return core === undefined ? condition : checkedCondition(core, coreOf);
    }
  }
}
