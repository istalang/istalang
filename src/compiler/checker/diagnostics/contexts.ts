/**
 * The checker's diagnostics of context parameters, codes 5550–5569 (§6.3, proposal 24): what a
 * `using` clause may name, where one may stand, and what a call's context is filled from. A part of
 * the checker's one catalog (index.ts).
 */

export const contextTemplates = {
  contextNotStruct: {
    code: 5550,
    message: (written: string) =>
      `A 'using' clause names a struct type, a shape or a type parameter meeting '{}', and ${written} is none (§6.3).`,
  },
  contextEntryNotType: {
    code: 5551,
    message: (field: string) =>
      `A context's entry is a type, and '${field}' asks a condition: write the type its value has (§6.3).`,
  },
  contextOnBoundary: {
    code: 5552,
    message: (form: 'extern' | 'start') =>
      `${form === 'extern' ? 'An extern' : 'A start'} takes no context: the host calls it, and gives none (§6.3).`,
  },
  contextUnprovided: {
    code: 5553,
    message: (callee: string, field: string, type: string) =>
      `'${callee}' takes '${field}: ${type}' from its context, and nothing here provides '${field}': call it inside 'Using{${field}: …}', or in a function whose 'using' clause names it (§6.3).`,
  },
  contextMistyped: {
    code: 5554,
    message: (callee: string, field: string, expected: string, found: string) =>
      `'${callee}' takes '${field}: ${expected}' from its context, and the nearest '${field}' provided here is ${found} (§6.3).`,
  },
  callerBesideOpenContext: {
    code: 5555,
    message: () =>
      "A function whose 'using' clause is a type parameter can't read '__caller': its context holds only that parameter's fields (§6.1, §6.3).",
  },
} as const;
