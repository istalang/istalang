/**
 * What links producers of one generic type while they agree in an open scope (open-agreement.ts):
 * `Result.Ok(1)`, whose `E` only a default would settle, and a `return` of a `Result<Never,
 * String>`. Each producer fits one instance of the generic type they share, its arguments variables of
 * the scope, so what one gives of an argument bounds what another leaves open before a default
 * settles it, as a call expecting a `Result<T, E>` of them would: they agree on
 * `Result<Int, String>` (§12).
 *
 * - The instance is optional, so a `none` exit or an optional producer still fits it. Each argument
 *   settles as its bounds say, else as what the producers give there agree on (agreement.ts),
 *   else by its declaration's default. So where they don't agree, it takes what agreement would,
 *   and each producer is reported as it would be unlinked.
 * - The instance bounds the producers, never the value they agree on, which settles as before.
 * - A placeholder the scope has yet to judge (a bare variant's call) is bounded by the instance,
 *   so it is judged expecting it, and noted as what it is judged to be. A producer that only
 *   mentions one agrees as it would, unlinked; so do producers of different types, a literal of
 *   items, which builds what it goes into (§3.3), and producers whose arguments are all known,
 *   which the instance couldn't link.
 * - Producers nested in a producer are producers too (§4.3, D17). A branching producer's tails
 *   produce its value, so they are noted in its place: a body's `?` exit links to `Ok(1)` in its
 *   tail `if s == "": Ok(1) else: Ok(2)` as to a tail `Ok(1)`. A collection literal's items at one
 *   place, an array's elements, a map's keys or its values, agree through an instance of their
 *   own, so `if k: [Result.Ok(1)] else: [e()]` links `Ok`'s `E` to `e()`'s `String` as
 *   `if k: Result.Ok(1) else: e()` does, nested literals level by level.
 */

import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import { casesOf } from '../../../syntax/expressions/control/match.ts';
import { type Expression, unparenthesized } from '../../../syntax/expressions/index.ts';
import { tailExpressionOf } from '../../../syntax/statements/readings.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { InScope } from '../../contexts/body/scopes.ts';
import { isValueExpression } from '../../surface/body/checked-fit.ts';
import { optionalOf } from '../../types/algebra/index.ts';
import { heldBesideNone } from '../../types/fitting/unwrapped.ts';
import { settlingOf } from '../../types/inference/complete.ts';
import { Inference } from '../../types/inference/infer.ts';
import { type Substitution, substitute } from '../../types/parts/substitution.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import { unfolded } from '../../types/type/computed-types.ts';
import {
  type NominalType,
  type OpenKey,
  ownInstanceOf,
  type Type,
} from '../../types/type/index.ts';
import { agreedType, type Produced, producedBy } from './agreement.ts';

/** The instance the producers fit, and the inference holding it. */
interface Instance {
  readonly inference: Inference;
  readonly type: Type;
}

/** Notes each producer agreeing at a node, and links them through one instance of their generic type once it can. */
export class SharedInstance {
  readonly #context: BodyContext;
  readonly #node: Expression;
  readonly #inScope: InScope;
  /** The producers noted with a type of their own, a placeholder's once judged. */
  readonly #noted: Produced[] = [];
  /** Placeholders still to be judged, which the instance bounds too once made. */
  readonly #awaiting: Type[] = [];
  /** The items of the collection literals noted, one instance per place: elements, keys, values. */
  readonly #items: SharedInstance[] = [];
  #instance: Instance | undefined;

  constructor(context: BodyContext, node: Expression) {
    this.#context = context;
    this.#node = node;
    this.#inScope = context.scopes.here();
  }

  /** Notes `each`, linked at once where the instance is made; else `link` links it. */
  note(each: Produced): void {
    const tails = this.#tailsOf(each);
    if (tails !== undefined) {
      for (const tail of tails) {
        this.note(tail);
      }
      return;
    }
    const { scopes } = this.#context;
    const judged = (found: Type) => {
      this.note({ ...each, type: found });
      this.link();
    };
    if (this.#inScope(() => scopes.whenJudged(each.type, judged))) {
      this.#awaiting.push(each.type);
      this.#instance?.inference.match(this.#instance.type, each.type);
    } else if (!this.#inScope(() => scopes.awaitsJudging(each.type))) {
      this.#noted.push(each);
      this.#instance?.inference.matchArgument(this.#instance.type, each);
    }
    this.#noteItems(each);
  }

  /** Makes the instance of the producers' generic type, once they share one and a producer leaves it open. */
  link(): void {
    if (this.#instance === undefined) {
      this.#inScope(() => this.#makeInstance());
    }
    for (const items of this.#items) {
      items.link();
    }
  }

  /**
   * What the tails of `each`, an `if` with an `else` or a `match`, produced; undefined for any other
   * producer, and for one whose tail is no expression checked yet.
   */
  #tailsOf(each: Produced): readonly Produced[] | undefined {
    const context = this.#context;
    const tails = isValueExpression(each.site) ? branchTails(each.site) : [];
    const produced = tails.flatMap((tail) => (tail && checkedProducer(context, tail)) ?? []);
    return produced.length > 0 && produced.length === tails.length ? produced : undefined;
  }

  /** Notes the items of `each`, a collection literal, as producers agreeing at their place. */
  #noteItems(each: Produced): void {
    const context = this.#context;
    const places = isValueExpression(each.site) ? itemPlaces(each.site) : [];
    for (const [index, nodes] of places.entries()) {
      const items = this.#items[index] ?? new SharedInstance(context, this.#node);
      this.#items[index] = items;
      for (const item of nodes.flatMap((node) => checkedProducer(context, node) ?? [])) {
        items.note(item);
      }
    }
  }

  #makeInstance(): void {
    const context = this.#context;
    const valued = this.#noted.filter((each) => !givesNothing(each.type, context));
    const heads = valued.flatMap((each) =>
      each.isLiteral === true ? [] : (headOf(each.type, context) ?? []),
    );
    const [first] = heads;
    const isShared =
      first !== undefined &&
      heads.length === valued.length &&
      heads.every(({ entity }) => entity === first.entity);
    if (isShared && this.#leavesOpen()) {
      this.#instance = this.#instanceOf(first.entity);
    }
  }

  /** Whether a producer leaves an argument to link: one open in the scope, or still to be judged. */
  #leavesOpen(): boolean {
    const { scopes } = this.#context;
    return this.#awaiting.length > 0 || this.#noted.some((each) => scopes.holds(each.type));
  }

  /**
   * An optional instance of `entity` joining the scope, each argument a variable settled as its
   * bounds say, else as the producers agree there, else by its default; the producers noted so
   * far bound it before it joins.
   */
  #instanceOf(entity: NominalType['entity']): Instance {
    const { checker, scopes } = this.#context;
    const parameters = typeParametersOf(entity.declaration.typeParameters);
    const inference = new Inference(parameters, checker.fitting, undefined, {
      site: { kind: 'agreeing', node: this.#node },
    });
    scopes.commit(inference);
    const type = inference.open(ownInstanceOf(entity));
    const instance = { inference, type: optionalOf(type, checker.typeRules) };
    for (const each of this.#noted) {
      inference.matchArgument(instance.type, each);
    }
    for (const each of this.#awaiting) {
      inference.match(instance.type, each);
    }
    const declared = settlingOf(checker, parameters);
    const indexOf = new Map<OpenKey, number>(
      parameters.map((parameter, index) => [parameter, index]),
    );
    const defaultOf = (key: OpenKey, settled: Substitution) => {
      const index = indexOf.get(key);
      const agreed = index === undefined ? undefined : this.#agreedAt(index, settled);
      return agreed ?? declared.defaultOf(key, settled);
    };
    const settling = { admits: declared.admits, defaultOf };
    scopes.join({ node: undefined, inference, type, settling, complete: () => type });
    return instance;
  }

  /** What the producers give as their `index`th argument agree on, once `settled`, if known. */
  #agreedAt(index: number, settled: Substitution): Type | undefined {
    const { checker } = this.#context;
    const given = this.#noted.flatMap((each) => {
      const at = headOf(each.type, this.#context)?.arguments[index];
      const type = at && substitute(at, settled, checker.typeRules);
      return type === undefined || openKeysIn(type).length > 0 ? [] : [{ ...each, type }];
    });
    return agreedType(given, checker).decided;
  }
}

/** What `node` produced, as checked; undefined for a node not checked yet. */
function checkedProducer(context: BodyContext, node: Expression): Produced | undefined {
  const type = context.checkedTypeOf(node);
  return type === undefined ? undefined : producedBy(context, node, type);
}

/**
 * The items of a collection literal by the place they take: an array literal's elements, a map
 * literal's keys and its values; none for any other node. Spreads give no item of their own.
 */
function itemPlaces(node: Expression): readonly (readonly Expression[])[] {
  const literal = unparenthesized(node);
  switch (literal.kind) {
    case 'ArrayLiteral':
      return [literal.elements.filter((element) => element.kind !== 'Spread')];
    case 'MapLiteral': {
      const entries = literal.entries.filter((entry) => entry.kind === 'MapEntry');
      return [entries.map(({ key }) => key), entries.map(({ value }) => value)];
    }
    default:
      return [];
  }
}

/**
 * The tail expression of each branch of an `if` with an `else` or of a `match`, undefined for a
 * branch with none; none for any other node, whose value no branch gives.
 */
function branchTails(node: Expression): readonly (Expression | undefined)[] {
  const branching = unparenthesized(node);
  switch (branching.kind) {
    case 'If':
      return branching.elseClause === undefined
        ? []
        : [...branching.branches, branching.elseClause].map(({ body }) => tailExpressionOf(body));
    case 'Match':
      return casesOf(branching).map(({ body }) => tailExpressionOf(body));
    default:
      return [];
  }
}

/** Whether a producer of `type` gives no value beside `none`: `Never`, `None`. */
function givesNothing(type: Type, context: BodyContext): boolean {
  return heldBesideNone(type, context.checker.typeRules) === undefined;
}

/**
 * The generic type a producer of `type` gives, `None` aside; undefined for `Never`, `None` and a
 * type taking no arguments, which link nothing.
 */
function headOf(type: Type, context: BodyContext): NominalType | undefined {
  const held = heldBesideNone(type, context.checker.typeRules);
  const own = held && unfolded(held);
  return own?.kind === 'nominal' && own.arguments.length > 0 ? own : undefined;
}
