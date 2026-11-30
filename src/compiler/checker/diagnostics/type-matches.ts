/**
 * The checker's diagnostics of type `match`es, codes 5170–5179 (§8.1, §4.6): a use no case matches,
 * reductions without end, and `infer` written outside a case's pattern. A part of the checker's one
 * catalog (index.ts).
 */

export const typeMatchTemplates = {
  noCaseMatches: {
    code: 5170,
    message: (use: string) =>
      `No case of ${use} matches its subject: a type match gives the type of its first case matching its subject, so it needs one that does, such as 'case _' (§4.6).`,
  },
  endlessTypeMatch: {
    code: 5171,
    message: (alias: string) =>
      `${alias} reduces to itself with a type built from its own type parameter, so its reductions never end (§8.1, §4.6).`,
  },
  inferOutsideCase: {
    code: 5172,
    message: () =>
      "'infer' binds a type variable only in a type match case's pattern, to the part of the subject standing there (§4.6).",
  },
} as const;
