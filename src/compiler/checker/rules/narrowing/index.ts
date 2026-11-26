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
 *   forget what a change may reach where it may come before what they read.
 * - A value's parts change with it: assigning it, or passing it whole, forgets them too; a callee
 *   taking it by `&` as it reads may change its parts only (`changedWithin`).
 */

import type { VariableEntity } from '../../../binder/entities.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/index.ts';
import type { Expression, MemberAccess, TupleElement } from '../../../syntax/expressions/index.ts';
import type { Lambda } from '../../../syntax/expressions/lambdas.ts';
import { unparenthesized } from '../../../syntax/expressions/readings.ts';
import type { Loop } from '../../../syntax/statements/index.ts';
import { nestsFunction, type SyntaxNode } from '../../../syntax/tree/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import { encloses, precedes } from '../../../syntax/tree/positions.ts';
import type {
  Facts,
  Flowed,
  Narrowing,
  Outcomes,
  PartProof,
  Proof,
  ValuePath,
} from '../../contexts/narrowing.ts';
import type { CoreExpression } from '../../surface/checked-body.ts';
import type { AlgebraRules } from '../../types/algebra/algebra-rules.ts';
import { meetOf } from '../../types/algebra/index.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { widened } from '../../types/parts/widening.ts';
import { laidOutTupleOf } from '../../types/traits/fields/field-reads.ts';
import type { Type } from '../../types/type/index.ts';
import { literalType } from '../../types/type/primitives.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';
import { type BodyOf, type ChangeSite, changeSitesIn } from './changes.ts';
import { assume, forgettingPath, joinFacts, knownType, noFacts } from './facts.ts';
import type { NarrowedReads } from './narrowed-reads.ts';
import { type PathReads, pathOf, variablePath, writtenPathOf } from './paths.ts';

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

/** A part a test proves something of, at its own path. */
interface ProvedPart {
  readonly path: ValuePath;
  readonly type: Type;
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
    return this.#forgettingChanges(facts, (site) => site.loops.includes(loop));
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

  isStable(read: Expression): boolean {
    return pathOf(this.#paths, read) !== undefined;
  }

  knows(read: Expression): boolean {
    // Facts know only of stored fields, so asking them as written, before checking, is safe.
    const path = writtenPathOf(this.#paths, read);
    return path !== undefined && knownType(this.#current, path) !== undefined;
  }

  assigned(target: Expression, type: Type, declared: Type): void {
    const path = pathOf(this.#paths, target);
    if (path === undefined) {
      return;
    }
    const { rules } = this.#reads;
    const held = meetOf(declared, widened(type, 'kept', rules), rules);
    // Its parts are what was assigned; a value as wide as its place teaches nothing.
    const forgotten = forgettingPath(this.#current, path);
    this.#current =
      type.kind === 'error' || sameNormalForm(held, declared)
        ? forgotten
        : assume(forgotten, path, held);
  }

  forget(target: Expression): void {
    const path = pathOf(this.#paths, target);
    if (path !== undefined) {
      this.#current = forgettingPath(this.#current, path);
    }
  }

  passWhole(read: Expression): void {
    const declared = this.#narrowed.narrowedFrom(read);
    if (declared !== undefined) {
      // It reads as declared after all: so hover shows it, and flow reads its value whole.
      this.#reads.recordType(unparenthesized(read), declared);
    }
    this.forget(read);
  }

  changedWithin(place: Expression): void {
    const path = pathOf(this.#paths, place);
    if (path !== undefined) {
      this.#current = forgettingPath(this.#current, path, true);
    }
  }

  readAs(read: Identifier | MemberAccess, variable: VariableEntity, declared: Type): Type {
    const path = variablePath(this.#paths, variable);
    const known = path === undefined ? undefined : knownType(this.#current, path);
    // Routes joined back to every value declared narrow nothing, so flow projects nothing.
    if (known === undefined || sameNormalForm(known, declared)) {
      return declared;
    }
    this.#narrowed.record(read, declared);
    return known;
  }

  readPartAs(read: MemberAccess | TupleElement, declared: Type): Type {
    const path = pathOf(this.#paths, read);
    const known = path === undefined ? undefined : knownType(this.#current, path);
    if (known === undefined) {
      return declared;
    }
    // What the part was known to hold, of what its target, narrowed since perhaps, says it may.
    const holds = meetOf(declared, known, this.#reads.rules);
    if (sameNormalForm(holds, declared)) {
      return declared;
    }
    this.#narrowed.record(read, declared);
    return holds;
  }

  holding(facts: Facts, subject: Expression, type: Type, parts?: readonly PartProof[]): Facts {
    const holds = assume(facts, pathOf(this.#paths, subject), type);
    return this.#withParts(holds, this.#partsOf(subject, parts));
  }

  recordTest(test: Expression, subject: Expression, proof: Proof): void {
    const path = pathOf(this.#paths, subject);
    const facts = this.#current;
    const whenTrue = assume(facts, path, proof.whenTrue);
    this.recordOutcomes(test, {
      whenTrue: this.#withParts(whenTrue, this.#partsOf(subject, proof.parts)),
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

  /** The parts `parts` proves of `subject`, each at its own path; none where it has no path. */
  #partsOf(subject: Expression, parts: readonly PartProof[] | undefined): readonly ProvedPart[] {
    const path = parts === undefined ? undefined : pathOf(this.#paths, subject);
    if (path === undefined || parts === undefined) {
      return [];
    }
    return parts.map(({ steps, type }) => ({
      path: { root: path.root, steps: [...path.steps, ...steps] },
      type,
    }));
  }

  /**
   * `facts`, knowing each of `parts` holds its type too: a part's proof meets what was known of
   * it, which a proof of its whole, read as narrowed already, never says.
   */
  #withParts(facts: Facts, parts: readonly ProvedPart[]): Facts {
    const { rules } = this.#reads;
    return parts.reduce((known, { path, type }) => {
      const before = knownType(known, path);
      return assume(known, path, before === undefined ? type : meetOf(before, type, rules));
    }, facts);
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
          const declared = method === undefined ? undefined : this.#declaredAt(path);
          const whole =
            method !== undefined &&
            (declared === undefined || this.#reads.namesMember(method, declared));
          kept = forgettingPath(kept, path, partsOnly && !whole);
        }
      }
    }
    return kept;
  }

  /**
   * The type the value `path` reaches is declared with: its root's declared type, then each field's
   * and item's in it; undefined where a step reaches none.
   */
  #declaredAt({ root, steps }: ValuePath): Type | undefined {
    const { rules } = this.#reads;
    let type: Type | undefined = this.#reads.declaredOf(root);
    for (const step of steps) {
      type =
        type &&
        (step.kind === 'field'
          ? rules.fieldType(type, literalType(step.name))
          : laidOutTupleOf(type, rules)?.elements[step.index]);
    }
    return type;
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
