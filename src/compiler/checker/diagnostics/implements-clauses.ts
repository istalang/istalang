/**
 * The checker's diagnostics of an `implements` clause's own form (§8.2), codes 5955–5957: what the
 * clause may name. A type that doesn't meet what it names is reported as an unmet bound is, by
 * that bound's own diagnostics, never here. A part of the checker's one catalog (index.ts).
 */

export const implementsClauseTemplates = {
  implementsAlternatives: {
    code: 5955,
    message: () =>
      "An 'implements' clause asserts everything it names, so it takes no 'or' or '|': join the traits and shapes the type meets with '&' (§8.2).",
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
} as const;
