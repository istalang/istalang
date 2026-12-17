/**
 * The checker's diagnostics of a head's clause's own form, codes 5955–5960: what a type's
 * `implements` (§8.2) and a trait's or a shape's `extends` (§8.2, §8.6) may name, and an `extends`
 * cycle. A type that doesn't meet what its `implements` names is reported as an unmet bound is, by
 * that bound's own diagnostics, never here; a shape whose parts no struct meets together, as a
 * condition no type meets is (5834). A part of the checker's one catalog (index.ts).
 */

export const headClauseTemplates = {
  clauseAlternatives: {
    code: 5955,
    message: (word: 'implements' | 'extends') =>
      word === 'implements'
        ? "An 'implements' clause asserts everything it names, so it takes no 'or' or '|': join the traits and shapes the type meets with '&' (§8.2)."
        : "An 'extends' clause adds everything it names, so it takes no 'or' or '|': join what it extends with '&' (§8.2, §8.6).",
  },
  implementsNoCondition: {
    code: 5956,
    message: (written: string) =>
      `An 'implements' clause names traits and shapes, and '${written}' is neither: which values a type has is its declaration's to say (§8.2).`,
  },
  implementsShapeOnUnstored: {
    code: 5957,
    message: (declared: 'an enum' | 'a shared struct' | 'an extern struct') =>
      declared === 'an enum'
        ? "An enum stores no fields, so it meets no shape: take the shape out of its 'implements' clause (§8.6)."
        : `${declared === 'a shared struct' ? 'A shared struct' : 'An extern struct'}'s fields are read with '->', so it meets no shape: take the shape out of its 'implements' clause (§8.6).`,
  },
  extendsCycle: {
    code: 5959,
    message: (trait: string) =>
      `The trait '${trait}' extends itself, directly or through the traits it extends, so what it requires never closes: take it out of the cycle (§8.2).`,
  },
  extendsOtherKind: {
    code: 5960,
    message: (declared: 'trait' | 'shape', found: 'a trait' | 'a shape' | 'a type' | 'braces') =>
      declared === 'trait'
        ? `A trait extends traits, and this is ${found}: a trait asks for no fields or values of its own (§8.2).`
        : `A shape extends declared shapes, and this is ${found}: write the fields it asks in its own braces (§8.6).`,
  },
} as const;
