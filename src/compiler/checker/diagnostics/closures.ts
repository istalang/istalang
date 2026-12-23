/**
 * The checker's diagnostics of closures and function values, codes 5500–5599 (§19.1, §6.4): a part
 * of the checker's one catalog (index.ts). Codes 5550–5569 are context parameters' (§6.1, proposal
 * 24): what a `using` clause may name, where one may stand, and what a call's context is filled
 * from.
 */

import { spelledParameter } from './calls.ts';

/**
 * A context as a report names it: by the shape its clause was written as (`Setup`), else by the
 * field the report is about and its type. A shape's fields are its author's to name: a call's
 * user may not see their types.
 */
export type ContextNaming =
  | { readonly kind: 'shape'; readonly shape: string }
  | { readonly kind: 'field'; readonly type: string };

/** What `callee` takes from its context, as `naming` names it, `field` the one reported. */
function takesText(callee: string, field: string, naming: ContextNaming): string {
  return naming.kind === 'shape'
    ? `${callee} needs a '${naming.shape}' context`
    : `${callee} takes '${field}: ${naming.type}' from its context`;
}

export const closureTemplates = {
  nestedFunctionForm: {
    code: 5500,
    message: (form: string) =>
      `A lambda or local function can't have ${form}: it is a single value (§6.4).`,
  },
  parameterTypeUnknown: {
    code: 5501,
    message: (name: string | undefined, expectedParameters: number | undefined) =>
      expectedParameters === undefined
        ? `The type of ${spelledParameter(name)} can't be inferred: write it, or pass the lambda where a function type is expected.`
        : `The type of ${spelledParameter(name)} can't be inferred: the function type expected here takes only ${expectedParameters} parameter(s).`,
  },
  capturedReference: {
    code: 5502,
    message: (name: string) => `'${name}' is a reference, which a closure can't capture.`,
  },
  functionValueUnchosen: {
    code: 5503,
    message: (name: string, expected?: string) =>
      expected === undefined
        ? `'${name}' names several functions, or a generic one: use it where a function type is expected.`
        : `'${name}' names several functions that may be a ${expected}: give its parameter types, rename one, or pass a lambda.`,
  },
  methodValue: {
    code: 5504,
    message: (name: string) => `'${name}' is a method: call it, or wrap the call in a lambda.`,
  },
  fieldOrMethod: {
    code: 5505,
    message: (type: string, name: string, valued: 'field' | 'getter') =>
      `${type} has both a ${valued} and a method named '${name}': write (x.${name})(…) to call ${valued === 'field' ? 'the field' : 'what the getter gives'}.`,
  },
  notFunction: {
    code: 5506,
    message: (found: string) =>
      `A ${found} can't be called: its type must be a function or a struct with an applicable 'op_call'.`,
  },
  functionValueMisfit: {
    code: 5507,
    message: (name: string, expected: string, isFinding = false) =>
      isFinding
        ? `'${name}' fits no ${expected}: none of the functions it names takes that many parameters and gives what is expected.`
        : `'${name}' fits no ${expected}: none of the functions it names takes those parameters as they are.`,
  },
  typeArgumentsOnValue: {
    code: 5508,
    message: (name: string) =>
      `Only a function named as a value takes type arguments, and '${name}' names none (§8.1).`,
  },
  contextNotStruct: {
    code: 5550,
    message: (written: string) =>
      `A 'using' clause names a struct type, a shape or a type parameter meeting '{}', and ${written} is none (§6.1).`,
  },
  contextEntryNotType: {
    code: 5551,
    message: (field: string) =>
      `A context's entry is a type, and '${field}' asks a condition: write the type its value has (§6.1).`,
  },
  contextOnBoundary: {
    code: 5552,
    message: (form: 'extern' | 'start') =>
      `${form === 'extern' ? 'An extern' : 'A start'} takes no context: the host calls it, and gives none (§6.1).`,
  },
  contextUnprovided: {
    code: 5553,
    /** `callee` as reports name it, quoted where a name. */
    message: (callee: string, field: string, needed: ContextNaming) =>
      `${takesText(callee, field, needed)}, and nothing here provides '${field}': ${
        needed.kind === 'shape'
          ? `call it in a function whose 'using' clause is '${needed.shape}'`
          : `call it inside 'Using{${field}: …}', or in a function whose 'using' clause names it`
      } (§6.1).`,
  },
  contextMistyped: {
    code: 5554,
    message: (callee: string, field: string, needed: ContextNaming, found: ContextNaming) =>
      `${takesText(callee, field, needed)}, and the nearest '${field}' provided here is ${
        found.kind === 'shape' ? `a '${found.shape}' context's` : found.type
      } (§6.1).`,
  },
  callerBesideOpenContext: {
    code: 5555,
    message: () =>
      "A function whose 'using' clause is a type parameter can't read '__caller': its context holds only that parameter's fields (§6.1).",
  },
  contextSpreadMisfit: {
    code: 5556,
    message: (wanted: string, found: string | undefined) =>
      found === undefined
        ? `A spread filling a context gives each of its fields, and this gives no '${wanted}' (§6.1).`
        : `A spread filling a context gives each of its fields, and this gives ${found} for '${wanted}' (§6.1).`,
  },
  contextOnlySpread: {
    code: 5557,
    /** `callee` as reports name it, quoted where a name. */
    message: (callee: string, context: string) =>
      `${callee} takes the context ${context}, whose fields only an instantiation names, so no function around the call provides them: pass a struct of them, spread last, '(...s)' (§6.1).`,
  },
  contextConflict: {
    code: 5558,
    /** Each call as reports name it, quoted where a name, with the type it needs `field` as. */
    message: (
      name: string,
      field: string,
      first: { readonly callee: string; readonly type: string },
      second: { readonly callee: string; readonly type: string },
    ) =>
      `'${name}' writes no 'using' clause, and its calls need '${field}' as ${first.type} (${first.callee}) and as ${second.type} (${second.callee}): write its clause, or provide '${field}' nearer one of them (§6.1).`,
  },
  contextInferredInCycle: {
    code: 5559,
    message: (name: string) =>
      `'${name}' writes no 'using' clause, and its context is needed while it is inferred, as where a value of it is typed by what its own body reads: write its clause (§6.1).`,
  },
  contextValueMisfit: {
    code: 5560,
    /** `value` as reports name it, quoted where a name. */
    message: (value: string, field: string, type: string, expected: string) =>
      `${value} needs '${field}' (${type}) of its context, which ${expected} doesn't give: pass it where a function type gives '${field}', or provide '${field}' inside it with 'Using{${field}: …}' (§6.1, §6.4).`,
  },
} as const;
