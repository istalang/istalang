/**
 * What links producers of one generic type while they agree in an open scope (open-agreement.ts):
 * `Result.Ok(1)`, whose `E` only a default would settle, and a `return` of a `Result<Never,
 * String>`. The value they agree on is bounded by one instance of their type, its arguments
 * variables of the scope, so what one gives of an argument bounds what another leaves open before
 * a default settles it, as a call expecting a `Result<T, E>` of them would: they agree on
 * `Result<Int, String>` (§12).
 *
 * - The bound is the value's, and that of each producer the scope judges only as it settles (a
 *   bare variant's call, a placeholder until then): one judged before the instance is made tells
 *   the type they share; one judged after is judged expecting it, as a guide's `Result<T, E>` is.
 * - It is made once the producers with a value are all of one generic type, `None` aside, so the
 *   instance is optional: a `none` exit or `return` beside them still agrees. Producers of
 *   different types, or of a type taking no arguments, are left to agree as they would, and so are
 *   producers whose arguments are all known, which the instance couldn't link.
 * - The instance only links: nothing reads what it settles to, so it reports nothing, its
 *   arguments settling by their own defaults where nothing else bounds them.
 */

import { typeParametersOf } from '../../../syntax/declarations/type-parameters.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { InScope } from '../../contexts/body/scopes.ts';
import { optionalOf } from '../../types/algebra/index.ts';
import { settlingOf } from '../../types/inference/complete.ts';
import { Inference } from '../../types/inference/infer.ts';
import { unfolded } from '../../types/type/computed-types.ts';
import {
  type NominalEntity,
  nominalType,
  parameterType,
  type Type,
} from '../../types/type/index.ts';
import { isPrimitive } from '../../types/type/primitives.ts';

/** The value producers agree on, as a variable of the inference holding it. */
interface Agreeing {
  readonly inference: Inference;
  readonly type: Type;
}

/**
 * The producers of the value agreeing at `node` so far, by type: one generic type, or `mixed`,
 * which never links; undefined while none had a type of its own.
 */
type Head = NominalEntity | 'mixed' | undefined;

/**
 * Notes each producer of `agreeing`, and bounds it by an instance of their type once it can, in
 * the scope it agrees in, though a later producer is checked inside one the scope judges.
 */
export class HeadShape {
  readonly #context: BodyContext;
  readonly #node: Expression;
  readonly #agreeing: Agreeing;
  readonly #inScope: InScope;
  #head: Head;
  /** The types of the producers noted, but for placeholders still to be judged. */
  readonly #noted: Type[] = [];
  /** The instance bounding the value, once made. */
  #instance: Type | undefined;
  /** Producers the scope has yet to judge, which the instance bounds too once made. */
  readonly #awaiting: Type[] = [];

  constructor(context: BodyContext, node: Expression, agreeing: Agreeing) {
    this.#context = context;
    this.#node = node;
    this.#agreeing = agreeing;
    this.#inScope = context.scopes.here();
  }

  /**
   * Notes a producer of `type`; `link` then bounds the value where they share one type. A
   * placeholder the scope has yet to judge is noted as what it is judged to be, and bounded first,
   * so it is judged expecting the instance where one is made before.
   */
  note(type: Type): void {
    const { scopes } = this.#context;
    const judged = (found: Type) => {
      this.note(found);
      this.link();
    };
    if (this.#inScope(() => scopes.whenJudged(type, judged))) {
      this.#bound(type);
    } else if (!this.#inScope(() => scopes.awaitsJudging(type))) {
      this.#noted.push(type);
      this.#head = headAfter(this.#head, type);
    }
  }

  /** Bounds `type`, a placeholder still to be judged, by the instance, now or once made. */
  #bound(type: Type): void {
    if (this.#instance === undefined) {
      this.#awaiting.push(type);
    } else {
      this.#agreeing.inference.match(this.#instance, type);
    }
  }

  /**
   * Bounds the value by an instance of the producers' one type, once, and each producer still to
   * be judged, which so is judged expecting it, as a guide's `Result<T, E>` is expected of it.
   */
  link(): void {
    const head = this.#head;
    if (this.#instance === undefined && head !== undefined && head !== 'mixed') {
      this.#inScope(() => {
        if (this.#leavesOpen()) {
          this.#shape(head);
        }
      });
    }
  }

  /** Whether a producer leaves an argument to link: one open in the scope, or still to be judged. */
  #leavesOpen(): boolean {
    const { scopes } = this.#context;
    return this.#awaiting.length > 0 || this.#noted.some((type) => scopes.holds(type));
  }

  /** Makes the instance of `head`, bounding the value and the placeholders noted so far. */
  #shape(head: NominalEntity): void {
    const { checker, scopes } = this.#context;
    const parameters = typeParametersOf(head.declaration.typeParameters);
    const inference = new Inference(parameters, checker.fitting, undefined, { site: this.#node });
    scopes.commit(inference);
    const type = inference.open(nominalType(head, parameters.map(parameterType)));
    const instance = optionalOf(type, checker.typeRules);
    this.#instance = instance;
    // Bounded before it joins, since joining may judge a placeholder that would expect it.
    const agreeing = this.#agreeing;
    for (const each of [agreeing.type, ...this.#awaiting]) {
      agreeing.inference.match(instance, each);
    }
    const settling = settlingOf(checker, parameters);
    scopes.join({ node: undefined, inference, type, settling, complete: () => type });
  }
}

/** What the producers so far share once one of `type` joins them. */
function headAfter(head: Head, type: Type): Head {
  if (isPrimitive(type, 'Never') || isPrimitive(type, 'None')) {
    return head;
  }
  const own = unfolded(type);
  const entity = own.kind === 'nominal' && own.arguments.length > 0 ? own.entity : undefined;
  if (entity === undefined || (head !== undefined && head !== entity)) {
    return 'mixed';
  }
  return entity;
}
