/**
 * Summaries as a call applies them (design.md §5.4): one instantiated, and one re-expressed over
 * the inputs a binding gives it, as a witness's is over the arguments of the call through the
 * requirement it meets. Joining and mapping a whole summary are its fields' (summaries/summary.ts).
 */

import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import type { Binding } from '../../../../surface/calls/call-bindings.ts';
import type { FunctionCall } from '../../../../surface/calls/resolved-call.ts';
import type { Type } from '../../../../types/type/index.ts';
import type { Input } from '../../input.ts';
import { mappedFields, mappedSummary, type Summary } from '../../summaries/summary.ts';

/**
 * What a summary applied at a call is instantiated by: the types it names and the witnesses it
 * calls (proposal 25B, rule 5).
 *
 * - **`call`:** a declared function's call, whose instance substitutes both.
 * - **`members`:** a dispatch's member witnesses, each one's summary already bound by its own
 *   (`boundBy`); a witness a member's body calls is given by the member declaring its parameter.
 * - **`body`:** a closure the applying body made, whose type parameters and witnesses are its own.
 */
export type Instantiation =
  | { readonly kind: 'call'; readonly call: FunctionCall }
  | { readonly kind: 'members'; readonly calls: readonly FunctionCall[] }
  | { readonly kind: 'body' };

/** The functions an instantiation calls: none for a body's own. */
export function calleesOf(instance: Instantiation): readonly FunctionDeclaration[] {
  switch (instance.kind) {
    case 'call':
      return [instance.call.function];
    case 'members':
      return instance.calls.map(({ function: callee }) => callee);
    default:
      return [];
  }
}

/** How a call of `call`'s function is made: instantiated by `call`, async where its function is. */
export function calledAs(call: FunctionCall): {
  readonly instance: Instantiation;
  readonly isAsync: boolean;
} {
  return {
    instance: { kind: 'call', call },
    isAsync: call.function.qualifiers.async !== undefined,
  };
}

/** What a check of a function's writes reads of its summary (../../summaries/escaping.ts). */
type Checked = Pick<Summary, 'requirements' | 'always'>;

/**
 * What `summary` requires and always closes, as a call instantiating its function sees it: every
 * type it names in its function's type parameters' scope mapped by `substitute`, its requirements'
 * holder and value types, their parts of inputs' types and its always cycles' alike, so no check
 * reads a type parameter the call has made known. The rest of a summary is applied at a call,
 * which binds it whole (`boundBy`).
 */
export function instantiated(summary: Checked, substitute: (type: Type) => Type): Checked {
  const input = mappedInput((index) => ({ kind: 'parameter', index }), substitute);
  return mappedFields(summary, ['requirements', 'always'], { input, type: substitute });
}

/**
 * `summary` over the inputs `binding` gives its parameters: each parameter the one its source
 * argument is, its types mapped by `substitute`. An input bound to none, a default, says nothing
 * of the call.
 */
export function boundBy(
  summary: Summary,
  binding: Binding,
  substitute: (type: Type) => Type,
): Summary {
  const parameterOf = (index: number): Input | undefined => {
    const source = binding[index];
    return source?.kind === 'argument' ? { kind: 'parameter', index: source.index } : undefined;
  };
  return mappedSummary(summary, { input: mappedInput(parameterOf, substitute), type: substitute });
}

/** An input mapped: a parameter by `parameterOf` (to none where it gives none), a part's type by `substitute`. */
function mappedInput(
  parameterOf: (index: number) => Input | undefined,
  substitute: (type: Type) => Type,
): (input: Input) => Input | undefined {
  const mapped = (input: Input): Input | undefined => {
    if (input.kind === 'path') {
      const of = mapped(input.of);
      return of === undefined ? undefined : { ...input, of, type: substitute(input.type) };
    }
    return input.kind === 'parameter' ? parameterOf(input.index) : input;
  };
  return mapped;
}
