/**
 * The code making the expansion graph's edges (functions.ts): a function's, and a top-level
 * constant's initializer, which calls and converts as a body does. Nothing calls a constant, so it
 * is no node; but the value it puts into an `any` carries a witness whichever call through that
 * `any` runs, and a witness its call chooses is one a function it calls may put in, so a cycle may
 * come back only through it.
 *
 * A value put into an `any` is the call choosing its witnesses (§8.3): a requirement called on the
 * `any` runs whichever was put in, wherever. Where the value's type is one only an instantiation
 * decides (a type parameter, a struct condition's field), the function leaves the conversion to
 * the calls instantiating it, through its callers too, a cycle of them closed together
 * (foundation/structures/graphs/closed-sets.ts), as it leaves a requirement call
 * (open-requirement-calls.ts); the call making the type known is where the value is put in.
 */

import { closedSets } from '../../../../../foundation/structures/graphs/closed-sets.ts';
import {
  fieldsDeclarationOf,
  functionsOf,
  isFieldsFunction,
} from '../../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Declaration } from '../../../../syntax/declarations/index.ts';
import type { Invalid } from '../../../../syntax/tree/node.ts';
import { nodesUnder } from '../../../../syntax/tree/traversal.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { codeBodiesOf, constantCodeOf } from '../../../rules/flow/function-code.ts';
import { writtenCallsIn } from '../../../rules/reach/index.ts';
import type { CheckedBody } from '../../../surface/body/checked-body.ts';
import { callsMadeWith, type ReachedCall } from '../../../surface/calls/call-walks.ts';
import type { RunCode, TopConstant } from '../../../surface/calls/expansion-run.ts';
import type { FunctionCall, ResolvedCall } from '../../../surface/calls/resolved-call.ts';
import { substitutionOf } from '../../../surface/calls/witness-closing/index.ts';
import {
  type Conversion,
  conversionsPutBy,
  type SitedConversion,
  witnessesPutIn,
} from '../../../types/fitting/any-conversions.ts';
import { substitute, substituteAny } from '../../../types/parts/substitution.ts';
import { putRequirement } from '../../../types/traits/met-requirements.ts';
import { isGeneric } from './edges.ts';

/** A witness a value put into an `any` at `site` carries in, and the function it meets. */
interface PutCall {
  readonly site: ReachedCall['site'];
  readonly required: FunctionDeclaration;
  readonly witness: ResolvedCall;
}

/** The code a module of `items` runs: its functions, those its fields read as, and its constants. */
export function makersOf(items: readonly (Declaration | Invalid)[]): readonly RunCode[] {
  return [
    ...functionsOf({ items }),
    ...items.filter(
      (item) => item.kind === 'VariableDeclaration' || item.kind === 'ContextConstantDeclaration',
    ),
  ];
}

/** What the code of one checker's program reaches, puts into an `any` and reads (the banner). */
export class Makers {
  readonly #checker: CheckerContext;
  /** The conversions into an `any` each function leaves the calls instantiating it. */
  readonly #left: (declaration: FunctionDeclaration) => readonly Conversion[];

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    this.#left = closedSets<CheckerNote, FunctionDeclaration, FunctionCall, Conversion>(
      checker.entries,
      {
        name: 'expansion conversions left',
        own: (declaration) =>
          this.#conversions(declaration)
            .map(({ conversion }) => conversion)
            .filter((conversion) => this.#isLeft(conversion)),
        identityOf: checker.typeKeys.identityOf,
        edgesOf: (declaration) => this.#instantiating(declaration).map(({ call }) => call),
        targetOf: (call) => call.function,
        through: (_caller, call, conversions) =>
          conversions
            .map((conversion) => this.#madeBy(call, conversion))
            .filter((conversion) => this.#isLeft(conversion)),
        keyOf: ({ to, member }) =>
          `${checker.typeKeys.typeKey(to)} ${checker.typeKeys.typeKey(member)}`,
      },
    );
  }

  /**
   * The calls `maker`'s code reaches (rules/reach/index.ts), a constant's those its initializer
   * makes, and those the witnesses it puts into an `any` make in turn.
   */
  callsReached(maker: RunCode): readonly ReachedCall[] {
    return [
      ...this.#reached(maker),
      ...this.puts(maker).flatMap(({ site, witness }) =>
        callsMadeWith(witness).map((call) => ({ site, call })),
      ),
    ];
  }

  /**
   * The witnesses the values `maker`'s code puts into an `any` carry in, each with the function it
   * meets: its own conversions', and those of the conversions a generic callee left it, at the
   * call making their types known.
   */
  puts(maker: RunCode): readonly PutCall[] {
    const made = [
      ...this.#conversions(maker),
      ...this.#instantiating(maker).flatMap(({ site, call }) =>
        this.#left(call.function).map((conversion) => ({
          site,
          conversion: this.#madeBy(call, conversion),
        })),
      ),
    ];
    return made.flatMap(({ site, conversion }) =>
      (witnessesPutIn(this.#checker, conversion) ?? []).flatMap((put) => {
        const met = putRequirement(this.#checker, put);
        return met === undefined ? [] : [{ site, ...met }];
      }),
    );
  }

  /**
   * The top-level constants `maker`'s text names: lowering reads each as its value, so what its
   * initializer put into an `any` is in the code reading it, though nothing calls the constant.
   */
  constantsRead(maker: RunCode): readonly TopConstant[] {
    const { bindings, inputs } = this.#checker;
    const module = this.#checker.moduleOf(maker);
    const written =
      maker.kind === 'FunctionDeclaration' && isFieldsFunction(maker)
        ? fieldsDeclarationOf(maker)
        : maker;
    const read = new Set<TopConstant>();
    for (const node of nodesUnder(inputs.treeOf(module), written)) {
      const entity = node.kind === 'Identifier' ? bindings.entityOf(module, node) : undefined;
      if (entity?.kind === 'variable' && bindings.isTopLevel(entity)) {
        const { owner } = entity;
        const isConstant =
          owner.kind === 'VariableDeclaration' || owner.kind === 'ContextConstantDeclaration';
        if (isConstant && owner !== maker) {
          read.add(owner);
        }
      }
    }
    return [...read];
  }

  /** Whether only a call instantiating the function making `conversion` names its witnesses. */
  #isLeft(conversion: Conversion): boolean {
    return witnessesPutIn(this.#checker, conversion) === undefined;
  }

  /** `conversion`, one `call`'s callee left it, as the instance `call` makes puts it in. */
  #madeBy(call: FunctionCall, { to, member }: Conversion): Conversion {
    const { typeRules } = this.#checker;
    const substitution = substitutionOf({
      declaration: call.function,
      typeArguments: call.typeArguments,
    });
    return {
      to: substituteAny(to, substitution, typeRules),
      member: substitute(member, substitution, typeRules),
    };
  }

  /** The calls of generic functions `maker`'s code makes, each an instantiation. */
  #instantiating(maker: RunCode) {
    return this.#reached(maker).flatMap(({ site, call }) =>
      call.kind === 'function' && isGeneric(call.function) ? [{ site, call }] : [],
    );
  }

  #reached(maker: RunCode): readonly ReachedCall[] {
    return maker.kind === 'FunctionDeclaration'
      ? this.#checker.reachedCalls(maker)
      : writtenCallsIn(this.#checker, this.#bodies(maker));
  }

  #conversions(maker: RunCode): readonly SitedConversion[] {
    return this.#bodies(maker).flatMap((body) => conversionsPutBy(this.#checker, body));
  }

  #bodies(maker: RunCode): readonly CheckedBody[] {
    if (maker.kind === 'FunctionDeclaration') {
      return codeBodiesOf(this.#checker, maker);
    }
    const code = constantCodeOf(this.#checker, maker);
    return code === undefined ? [] : [code];
  }
}
