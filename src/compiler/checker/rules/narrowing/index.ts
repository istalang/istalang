/**
 * The facts of one body as it is checked (../../contexts/narrowing.ts): the facts where checking
 * stands, and the outcomes of the condition checked last, which the construct composing it reads
 * at once.
 *
 * - A condition's outcomes pass from the node noting them to the construct that checked it, never
 *   further: `outcomes` forgets any noted before the check, so a node checked again in another pass
 *   or a node noting none never reads another check's.
 * - A condition is read as what checking checked for it (`checkedCondition`), as deciding it is.
 * - A statement teaches what follows it by `advance`, within the frame the construct around it ran
 *   it in (`within`, `flow`), which ends with the facts where its work ended.
 * - A `let` narrows unless a nested function changes it (./changes.ts): what changes it elsewhere
 *   is known only where checking reaches it, so a loop's start and a nested function's capture
 *   forget it where a change may come before what they read.
 */

import type { VariableEntity } from '../../../binder/entities.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Lambda } from '../../../syntax/expressions/lambdas.ts';
import { unparenthesized } from '../../../syntax/expressions/readings.ts';
import type { Loop } from '../../../syntax/statements/index.ts';
import { nestsFunction, type SyntaxNode } from '../../../syntax/tree/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import { encloses, precedes } from '../../../syntax/tree/positions.ts';
import type { Facts, Flowed, Narrowing, Outcomes, Proof } from '../../contexts/narrowing.ts';
import type { CoreExpression } from '../../surface/checked-body.ts';
import type { AlgebraRules } from '../../types/algebra/algebra-rules.ts';
import { meetOf } from '../../types/algebra/index.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { widened } from '../../types/parts/widening.ts';
import type { Type } from '../../types/type/index.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';
import { type BodyOf, type ChangeSite, changeSitesIn } from './changes.ts';
import { assume, forgetting, joinFacts, knownType, noFacts } from './facts.ts';
import type { NarrowedReads } from './narrowed-reads.ts';
import { type PathReads, pathOf, variablePath } from './paths.ts';

/** What the facts of a body read of it. */
export interface NarrowingReads extends Pick<PathReads, 'entityOf'> {
  readonly rules: AlgebraRules & TypeRules;
  /** The core `node` was checked as, where it is a sugar. */
  readonly coreOf: (node: Expression) => CoreExpression | undefined;
  /** Records `type` as what `read` gives, a read found to give it after it was checked. */
  readonly recordType: (read: Identifier, type: Type) => void;
  /** Whether `variable` is a parameter taking a reference, which its caller may change. */
  readonly isReference: (variable: VariableEntity) => boolean;
  /** `node` and the nodes holding it, innermost first, up to its item. */
  readonly holdersOf: (node: SyntaxNode) => readonly SyntaxNode[];
  /** A function's body, which its declaration holds apart. */
  readonly bodyOf: BodyOf;
}

export class BodyNarrowing implements Narrowing {
  readonly #reads: NarrowingReads;
  readonly #narrowed: NarrowedReads;
  #current: Facts = noFacts;
  #last: { readonly node: Expression; readonly outcomes: Outcomes } | undefined;
  readonly #exits = new Map<Loop, Facts[]>();
  readonly #changes = new Map<VariableEntity, readonly ChangeSite[]>();
  readonly #paths: PathReads;

  /** The facts of a body read as `reads` says, recording the reads they narrow in `narrowed`. */
  constructor(reads: NarrowingReads, narrowed: NarrowedReads) {
    this.#reads = reads;
    this.#narrowed = narrowed;
    this.#paths = {
      entityOf: reads.entityOf,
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

  exitTo(loop: Loop, facts: Facts): void {
    this.#exits.get(loop)?.push(facts);
  }

  exitsOf(loop: Loop, check: () => void): readonly Facts[] {
    const exits: Facts[] = [];
    this.#exits.set(loop, exits);
    try {
      check();
      return exits;
    } finally {
      this.#exits.delete(loop);
    }
  }

  loopStart(loop: Loop, facts: Facts): Facts {
    return forgetting(facts, (root) =>
      this.#changesOf(root).some((site) => site.loops.includes(loop)),
    );
  }

  capturedBy(node: Lambda | FunctionDeclaration): Facts {
    // A `let`, its changes and the functions capturing it share one body's segment (positions.ts).
    const at = node.span;
    return forgetting(this.#current, (root) =>
      this.#changesOf(root).some(
        (site) =>
          precedes(at, site.at) ||
          site.loops.some(
            (loop) => encloses(loop.span, at) && !encloses(loop.span, root.name.span),
          ),
      ),
    );
  }

  narrowedFrom(read: Expression): Type | undefined {
    const name = unparenthesized(read);
    return name.kind === 'Identifier' ? this.#narrowed.narrowedFrom(name) : undefined;
  }

  knows(read: Expression): boolean {
    const path = pathOf(this.#paths, read);
    return path !== undefined && knownType(this.#current, path) !== undefined;
  }

  assigned(target: Expression, type: Type, declared: Type): void {
    const path = pathOf(this.#paths, target);
    if (path === undefined) {
      return;
    }
    const { rules } = this.#reads;
    const held = meetOf(declared, widened(type, 'kept', rules), rules);
    // A value as wide as its place teaches nothing, so no fact is kept of it.
    this.#current =
      type.kind === 'error' || sameNormalForm(held, declared)
        ? forgetting(this.#current, (root) => root === path.root)
        : assume(this.#current, path, held);
  }

  forget(target: Expression): void {
    const path = pathOf(this.#paths, target);
    if (path !== undefined) {
      this.#current = forgetting(this.#current, (root) => root === path.root);
    }
  }

  passWhole(read: Expression): void {
    const name = unparenthesized(read);
    const declared = name.kind === 'Identifier' ? this.#narrowed.narrowedFrom(name) : undefined;
    if (name.kind === 'Identifier' && declared !== undefined) {
      // It reads as declared after all: so hover shows it, and flow reads its variable whole.
      this.#reads.recordType(name, declared);
    }
    this.forget(read);
  }

  readAs(read: Identifier, variable: VariableEntity, declared: Type): Type {
    const path = variablePath(this.#paths, variable);
    const known = path === undefined ? undefined : knownType(this.#current, path);
    // Routes joined back to every value declared narrow nothing, so flow projects nothing.
    if (known === undefined || sameNormalForm(known, declared)) {
      return declared;
    }
    this.#narrowed.record(read, declared);
    return known;
  }

  holding(facts: Facts, subject: Expression, type: Type): Facts {
    return assume(facts, pathOf(this.#paths, subject), type);
  }

  recordTest(test: Expression, subject: Expression, proof: Proof): void {
    const path = pathOf(this.#paths, subject);
    const facts = this.#current;
    this.recordOutcomes(test, {
      whenTrue: assume(facts, path, proof.whenTrue),
      whenFalse: assume(facts, path, proof.whenFalse),
    });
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
