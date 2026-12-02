/**
 * What links producers of one generic type while they agree in an open scope (open-agreement.ts):
 * `Result.Ok(1)`, whose `E` only a default would settle, and a `return` of a `Result<Never,
 * String>`. Each producer fits one instance of the shape they share, its arguments variables of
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
 */

import { typeParametersOf } from '../../../syntax/declarations/type-parameters.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { InScope } from '../../contexts/body/scopes.ts';
import { optionalOf } from '../../types/algebra/index.ts';
import { heldBesideNone } from '../../types/fitting/unwrapped.ts';
import { settlingOf } from '../../types/inference/complete.ts';
import { Inference } from '../../types/inference/infer.ts';
import { type Substitution, substitute } from '../../types/parts/substitution.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import { unfolded } from '../../types/type/computed-types.ts';
import {
  type NominalType,
  nominalType,
  type OpenKey,
  parameterType,
  type Type,
} from '../../types/type/index.ts';
import { isPrimitive } from '../../types/type/primitives.ts';
import { agreedType, type Produced } from './agreement.ts';

/** The instance the producers fit, and the inference holding it. */
interface Instance {
  readonly inference: Inference;
  readonly type: Type;
}

/** Notes each producer agreeing at a node, and links them through their shared shape once it can. */
export class HeadShape {
  readonly #context: BodyContext;
  readonly #node: Expression;
  readonly #inScope: InScope;
  /** The producers noted with a type of their own, a placeholder's once judged. */
  readonly #noted: Produced[] = [];
  /** Placeholders still to be judged, which the instance bounds too once made. */
  readonly #awaiting: Type[] = [];
  #instance: Instance | undefined;

  constructor(context: BodyContext, node: Expression) {
    this.#context = context;
    this.#node = node;
    this.#inScope = context.scopes.here();
  }

  /** Notes `each`, linked at once where the instance is made; else `link` links it. */
  note(each: Produced): void {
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
  }

  /** Makes the instance of the producers' shared shape, once one is and a producer leaves it open. */
  link(): void {
    if (this.#instance === undefined) {
      this.#inScope(() => this.#shape());
    }
  }

  #shape(): void {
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
      site: this.#node,
      isAgreeing: true,
    });
    scopes.commit(inference);
    const type = inference.open(nominalType(entity, parameters.map(parameterType)));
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

/** Whether a producer of `type` gives no value beside `none`: `Never`, `None`. */
function givesNothing(type: Type, context: BodyContext): boolean {
  const held = heldBesideNone(type, context.checker.typeRules);
  return held === undefined || isPrimitive(held, 'Never');
}

/**
 * The generic type a producer of `type` gives, `None` aside; undefined for `Never`, `None` and a
 * type taking no arguments, which link nothing.
 */
function headOf(type: Type, context: BodyContext): NominalType | undefined {
  const held = heldBesideNone(type, context.checker.typeRules);
  const own = held === undefined || givesNothing(held, context) ? undefined : unfolded(held);
  return own?.kind === 'nominal' && own.arguments.length > 0 ? own : undefined;
}
