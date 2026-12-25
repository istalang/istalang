/**
 * The code a program runs, as the expansion graph reads it (functions.ts): a function's, and a
 * top-level constant's initializer, which calls and converts as a body does. Nothing calls a
 * constant, so it is no node; but the value it puts into an `any` carries a witness whichever call
 * through that `any` runs, and a witness its call chooses is one a function it calls may put in,
 * so a cycle may come back only through it.
 *
 * A value put into an `any` is the call choosing its witnesses (§8.3): a requirement called on the
 * `any` runs whichever was put in, wherever. Where the value's type is one only an instantiation
 * decides (a type parameter, a struct condition's field), the function leaves the conversion to
 * the calls instantiating it, closed over its generic callees as every such question is
 * (../noted-checks/closed-over-calls.ts); the call making the type known is where the value is
 * put in.
 */

import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import {
  fieldsDeclarationOf,
  functionsOf,
  isFieldsFunction,
} from '../../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Declaration } from '../../../../syntax/declarations/index.ts';
import type { TopConstant } from '../../../../syntax/items.ts';
import type { Invalid } from '../../../../syntax/tree/node.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { codeBodiesOf, constantCodeOf, isTopConstant } from '../../../rules/flow/function-code.ts';
import { writtenCallsIn } from '../../../rules/reach/index.ts';
import type { CheckedBody } from '../../../surface/body/checked-body.ts';
import { callsMadeWith, type ReachedCall } from '../../../surface/calls/call-walks.ts';
import type { RunCode } from '../../../surface/calls/expansion-run.ts';
import {
  type Conversion,
  conversionsPutBy,
  type SitedConversion,
  witnessesPutIn,
} from '../../../types/fitting/any-conversions.ts';
import { type PutRequirement, putRequirements } from '../../../types/traits/met-requirements.ts';
import { closedOverCalls, typeMappingOf } from '../noted-checks/closed-over-calls.ts';
import { namesReadUnder } from '../used-code/names-read.ts';
import { isGeneric } from './edges.ts';

/** The code a module of `items` runs: its functions, those its fields read as, and its constants. */
export function runCodeOf(items: readonly (Declaration | Invalid)[]): readonly RunCode[] {
  return [...functionsOf({ items }), ...items.filter(isTopConstant)];
}

/** What the code of one checker's program reaches, puts into an `any` and reads (the banner). */
export class RunCodeReads {
  readonly #checker: CheckerContext;
  /** The conversions into an `any` each function leaves the calls instantiating it. */
  readonly #left: (declaration: FunctionDeclaration) => readonly Conversion[];
  /** The witnesses each one's values carry into an `any`: read per edge, per report and per run. */
  readonly #puts: EntryTable<CheckerNote, RunCode, readonly PutRequirement[]>;

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    this.#left = closedOverCalls<Conversion>(checker, {
      name: 'expansion conversions left',
      own: (declaration) =>
        this.#conversions(declaration)
          .map(({ conversion }) => conversion)
          .filter((conversion) => witnessesPutIn(checker, conversion) === undefined),
      typeOf: ({ member }) => member,
      mapped: ({ to, member }, mapping) => ({ to: mapping.any(to), member: mapping.type(member) }),
      keyedBy: ({ to, member }) => [to, member],
    });
    this.#puts = checker.entries.table({
      name: 'expansion puts',
      compute: (code) => this.#putsBy(code),
    });
  }

  /**
   * The calls `code` reaches (rules/reach/index.ts), a constant's those its initializer makes, and
   * those the witnesses it puts into an `any` make in turn.
   */
  callsReached(code: RunCode): readonly ReachedCall[] {
    return [
      ...this.#reached(code),
      ...this.puts(code).flatMap(({ site, witness }) =>
        callsMadeWith(witness).map((call) => ({ site, call })),
      ),
    ];
  }

  /**
   * The witnesses the values `code` puts into an `any` carry in, each with the function it meets:
   * its own conversions', and those of the conversions a generic callee left it, at the call making
   * their types known.
   */
  puts(code: RunCode): readonly PutRequirement[] {
    return this.#puts.get(code);
  }

  /**
   * The top-level constants `code`'s text names: lowering reads each as its value, so what its
   * initializer put into an `any` is in the code reading it, though nothing calls the constant.
   */
  constantsRead(code: RunCode): readonly TopConstant[] {
    const { bindings, inputs } = this.#checker;
    const module = this.#checker.moduleOf(code);
    const written =
      code.kind === 'FunctionDeclaration' && isFieldsFunction(code)
        ? fieldsDeclarationOf(code)
        : code;
    const { topLevel } = namesReadUnder(bindings, inputs.treeOf(module), module, written);
    return [...topLevel.keys()].flatMap((entity) =>
      entity.kind === 'variable' && isTopConstant(entity.owner) && entity.owner !== code
        ? [entity.owner]
        : [],
    );
  }

  #putsBy(code: RunCode): readonly PutRequirement[] {
    const left = this.#reached(code).flatMap(({ site, call }) => {
      if (call.kind !== 'function' || !isGeneric(call.function)) {
        return [];
      }
      const mapping = typeMappingOf(this.#checker, call);
      return this.#left(call.function).map(
        ({ to, member }): SitedConversion => ({
          site,
          conversion: { to: mapping.any(to), member: mapping.type(member) },
        }),
      );
    });
    return putRequirements(this.#checker, [...this.#conversions(code), ...left]);
  }

  #reached(code: RunCode): readonly ReachedCall[] {
    return code.kind === 'FunctionDeclaration'
      ? this.#checker.reachedCalls(code)
      : writtenCallsIn(this.#checker, this.#bodies(code));
  }

  #conversions(code: RunCode): readonly SitedConversion[] {
    return this.#bodies(code).flatMap((body) => conversionsPutBy(this.#checker, body));
  }

  #bodies(code: RunCode): readonly CheckedBody[] {
    if (code.kind === 'FunctionDeclaration') {
      return codeBodiesOf(this.#checker, code);
    }
    const body = constantCodeOf(this.#checker, code);
    return body === undefined ? [] : [body];
  }
}
