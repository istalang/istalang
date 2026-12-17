/**
 * The checker's diagnostics of patterns, optional operators and propagation, codes 5400–5499
 * (§11.3, §12, §10.4): a part of the checker's one catalog (index.ts).
 */

export const patternTemplates = {
  nonExhaustiveMatch: {
    code: 5400,
    message: (missing: string) =>
      `This 'match' doesn't handle ${missing}; add a case, or end with 'case _'.`,
  },
  unreachableCase: {
    code: 5401,
    severity: 'warning',
    message: () => 'No value reaches this case: the cases before it match everything it does.',
  },
  notPatternName: {
    code: 5402,
    message: (name: string) =>
      `'${name}' names no variant, type or constant, so a pattern can't compare with it.`,
  },
  ambiguousPropagation: {
    code: 5436,
    message: (operator: string, found: string) =>
      `'${operator}' can't tell whether to take none or an Err from ${found}; use 'match' to handle them.`,
  },
  propagateOutsideOptional: {
    code: 5437,
    message: (result: string) =>
      `'?' would return none from a function returning ${result}; use 'match' to handle none.`,
  },
  propagateOutsideResult: {
    code: 5404,
    message: (result: string) =>
      `'?' returns the Err from the function, so it must return a Result, not ${result}; use 'match' to handle the Err.`,
  },
  propagateErrorType: {
    code: 5405,
    message: (returned: string, found: string) =>
      `'?' would return an Err of ${found} from a function whose Result holds ${returned}.`,
  },
  propagateOutsideFunction: {
    code: 5408,
    message: () => "'?' returns early from a function, but this value isn't in one.",
  },
  returnOutsideFunction: {
    code: 5410,
    message: () => "'return' leaves a function, but this value isn't in one.",
  },
  redundantOptional: {
    code: 5406,
    severity: 'warning',
    message: (operator: string, found: string) =>
      `'${operator}' does nothing here: ${found} is never none.`,
  },
  forceUnwrap: {
    code: 5411,
    severity: 'warning',
    message: (carrier: 'optional' | 'result') =>
      carrier === 'optional'
        ? "'!' panics when the optional is none; handle none with '??', 'is' or 'match' instead (§10.4)."
        : "'!' panics when the Result is an Err; handle the Err with '?' or 'match' instead (§10.4).",
  },
  unwrapUnwritableError: {
    code: 5438,
    message: (error: string) =>
      `'!' panics with an Err's text, but ${error} isn't Stringable; handle the Err with 'match' (§10.4).`,
  },
  differentAlternatives: {
    code: 5412,
    message: () =>
      "Every alternative of '|' binds the same names, of the same types, so whichever matched, the body reads them (§11.3).",
  },
  notArrayPattern: {
    code: 5413,
    message: (found: string) => `An array pattern matches an Array, not ${found}.`,
  },
  notIntRangePattern: {
    code: 5414,
    message: (found: string) =>
      `A range pattern matches an Int between Int literals, not ${found} (§11.3).`,
  },
  emptyRangePattern: {
    code: 5415,
    message: () => 'This range pattern matches no Int: its end is not past its start.',
  },
  genericAliasPattern: {
    code: 5416,
    message: (name: string) =>
      `'${name}' is a generic alias, which stands for no one type without its type arguments, and a pattern gives none; name the type it stands for.`,
  },
  severalMembers: {
    code: 5418,
    message: (union: string, members: readonly string[], telling: string) =>
      `This pattern matches the members ${members.join(', ')} of ${union}; ${telling} (§11.3).`,
  },
  typeArgumentsOutsideUnion: {
    code: 5419,
    message: (name: string) =>
      `Only a pattern on a union gives type arguments, to tell apart its members instantiating '${name}'; here the value's type gives them (§11.3).`,
  },
  variantInBracesPattern: {
    code: 5433,
    message: (name: string) =>
      `A variant is taken apart by its call pattern, as in '${name}(…)', not by naming its fields in braces (§11.3).`,
  },
  decidedCondition: {
    code: 5421,
    severity: 'warning',
    message: (decided: DecidedWording) => decidedWordings[decided],
  },
  takenApartUndecided: {
    code: 5435,
    message: (type: string, named: string) =>
      `A pattern can't take apart a value of ${type} as a ${named}: an instantiation may leave it none to take apart (§11.3).`,
  },
  heldNoValue: {
    code: 5422,
    severity: 'warning',
    message: () =>
      "No value reaches this case: its subject's type can't hold what the pattern matches, so it never runs (§11.3).",
  },
  patternTypeTwice: {
    code: 5423,
    message: (type: string) =>
      `This pattern names its type, ${type}, so the parameter takes no annotation, which would name it twice (§6.1).`,
  },
  patternWithoutBody: {
    code: 5424,
    message: (what: string) =>
      `A parameter's pattern binds names in a body of its function's own, which ${what} has none of: name the parameter (§6.1).`,
  },
  patternByReference: {
    code: 5425,
    message: () =>
      "A pattern takes a value apart, while '&' passes a place: a parameter taking a reference is a name (§6.1, §7.3).",
  },
  notVariantCalled: {
    code: 5426,
    message: (name: string) =>
      `'${name}' isn't a variant: only a variant is taken apart as a call is written; take a struct apart in braces (§11.3).`,
  },
  callPatternArity: {
    code: 5427,
    message: (variant: string, maximum: number, found: number) =>
      `'${variant}' has ${maximum} field${maximum === 1 ? '' : 's'} to match by position, found ${found} (§11.3).`,
  },
  callPatternMissing: {
    code: 5428,
    message: (variant: string, field: string) =>
      `This pattern gives no '${field}' of '${variant}': give it, or end the pattern with '...' to leave the fields it doesn't give (§11.3).`,
  },
  callPatternTwice: {
    code: 5429,
    message: (field: string) => `This pattern gives the field '${field}' twice (§11.3).`,
  },
  callPatternSpread: {
    code: 5430,
    message: (variant: string) =>
      `'${variant}' has no rest field for a spread to take; a lone '...' leaves the fields the pattern doesn't give (§11.3).`,
  },
  bareVariantPattern: {
    code: 5431,
    severity: 'warning',
    message: (name: string) =>
      `The variant '${name}' has fields: write '${name}(...)' to match it whatever they hold (§11.3).`,
  },
  defaultsCallPattern: {
    code: 5432,
    severity: 'warning',
    message: (name: string) =>
      `'${name}()' matches every '${name}', not only one built with its defaults: write '${name}(...)' (§11.3).`,
  },
  insideOptional: {
    code: 5409,
    message: (found: string, operator: string) =>
      `${found} is optional: reach inside it with '${operator}' (§10.4).`,
  },
} as const;

/**
 * How a decided test is warned of: always false; always true; or always true as the last `elif`
 * of a chain with no `else`, which `else:` could be written in place of (proposal 19, Rule 4).
 */
export type DecidedWording = 'alwaysFalse' | 'alwaysTrue' | 'elseInstead';

const decidedWordings = {
  alwaysFalse:
    "This is always false, by its operands' types: a branch it guards never runs (§11.1).",
  alwaysTrue:
    "This is always true, by its operands' types: a branch it guards always runs (§11.1).",
  elseInstead:
    "This is always true, by its operands' types: write 'else:' in place of this 'elif' (§11.1).",
} satisfies Record<DecidedWording, string>;
