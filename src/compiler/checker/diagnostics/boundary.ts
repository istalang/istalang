/**
 * The checker's diagnostics of the host boundary and of tests, codes 5900–5999 (§17.2, §5.5, §17.4,
 * §18): a part of the checker's one catalog (index.ts), a block of codes per family below. A type
 * that can't cross as JSON is a constraint not met (generics.ts).
 */

export const boundaryTemplates = {
  // The host boundary, 5900–5949 (§17.2, §5.5, §17.4): externs a host implements, and annotations.
  hostReference: {
    code: 5901,
    message: () =>
      "An extern the host implements can't take '&': its arguments cross as JSON, which the host can't write back.",
  },
  notAnnotation: {
    code: 5902,
    message: (found: string) => `An annotation is a struct value, and ${found} isn't one.`,
  },
  misplacedAnnotation: {
    code: 5903,
    message: (annotation: string, place: string) => `'@${annotation}' has no meaning on ${place}.`,
  },
  repeatedAnnotation: {
    code: 5904,
    message: (annotation: string) => `'@${annotation}' is already on this item.`,
  },
  skippedWithoutDefault: {
    code: 5905,
    message: (type: string) =>
      `A field '@JsonSkip' leaves out needs an initializer or its type's default(), and ${type} isn't Default.`,
  },
  bigIntNotInt: {
    code: 5906,
    message: (type: string) =>
      `'@JsonBigInt' writes an int as a string, and this field is ${type}.`,
  },
  jsonNameClash: {
    code: 5907,
    message: (name: string) => `Another field already has the JSON name '${name}'.`,
  },
  waypointWithoutWait: {
    code: 5908,
    message: () =>
      "'@Waypoint' names where a statement waits, and this one has no 'await' or 'select'.",
  },
  annotationNotConstant: {
    code: 5909,
    message: (computed: string) =>
      `An annotation field needs a value compile time computes, as a top-level const does (§5.1): ${computed}.`,
  },
  untetheredDisposable: {
    code: 5910,
    message: (type: string) =>
      `A 'dispose' can't make ${type} disposable: a disposable value has an identity of its own, which never leaves its instance, so declare it 'extern shared struct' or 'extern live struct' (§17.2, §16).`,
  },
  resourceConstant: {
    code: 5911,
    message: (type: string) =>
      `An extern constant is read once and the same value given to every read, so it can't hold ${type}, whose values each have an identity of their own.`,
  },
  anonymousStructFieldAnnotation: {
    code: 5912,
    message: () =>
      "An anonymous struct's field takes no annotation, since no declaration carries it; a field that needs one belongs to a struct.",
  },
  annotationOfInstances: {
    code: 5914,
    message: (annotation: string, place: string) =>
      `'@${annotation}' names a type parameter, yet an annotation on ${place} has one value for every instance; name the types it means (§5.5).`,
  },
  hostExternMark: {
    code: 5913,
    message: (name: string) =>
      `The host's extern '${name}' is unmarked or 'live': only the runtime runs ista code or fills an ista future (proposal 8, Rule 9). Declare it 'extern live', and reach it from ista code through 'runtime.delegate'.`,
  },

  /** `blocksRelease`: the function is also `@BlocksRelease`, so a release build refuses the use. */
  warnedFunction: {
    code: 5915,
    severity: 'warning',
    message: (name: string, message: string, blocksRelease: boolean) =>
      `${message || `'${name}' is marked @Warn.`}${blocksRelease ? ' (@BlocksRelease: a release build refuses it)' : ''}`,
  },

  invalidFunctionAlias: {
    code: 5916,
    message: (reason: string) => `Invalid @AliasFor: ${reason} (§5.5).`,
  },
  functionNeedsBody: {
    code: 5917,
    message: (name: string) =>
      `Function '${name}' needs a body or a module-level @AliasFor declaration (§6.1).`,
  },
  unknownPlaceholder: {
    code: 5918,
    message: (annotation: string, written: string, names: readonly string[]) =>
      `'${written}' in '@${annotation}' is no placeholder: a hint's placeholder is a closed '{P}' naming a type parameter of what it annotates${names.length === 0 ? ', which takes none' : `, ${names.map((each) => `{${each}}`).join(', ')}`}, and '{{' and '}}' write braces (§5.5).`,
  },
  blocksReleaseWithoutWarn: {
    code: 5958,
    message: () =>
      "'@BlocksRelease' stands beside '@Warn' on a function or a trait requirement: a release build refuses only the uses every other build warns of (§5.5).",
  },
  annotationHoldsAny: {
    code: 5919,
    message: () =>
      "An annotation's value can't hold a value of an 'any' type, though a top-level const may (§5.1, §5.5): it is kept with what it annotates, which is laid out before every type an 'any' type holds is known.",
  },

  // Tests, 5950–5954 (§18): suite functions, and the testing module's calls whose arguments
  // its signatures can't constrain.
  suiteSignature: {
    code: 5950,
    message: () =>
      "A suite is an 'fn' or 'ista fn', not async, taking nothing and returning Array<Test>.",
  },
  suiteEffect: {
    code: 5951,
    message: () =>
      "A suite function only builds its list of tests: it can't call an extern or touch a handle, such as a shared struct or a slot, so every call builds the same list.",
  },
  mockTarget: {
    code: 5952,
    message: () =>
      "A mock's target must name a function: a lambda or a variable has no identity to replace, and a variant is built where it is called.",
  },
  handleOfNonExtern: {
    code: 5953,
    message: (type: string) =>
      `testing.handle makes a value of a host type, and ${type} isn't one.`,
  },
  annotationCycle: {
    code: 5961,
    message: () =>
      "This annotation reads, through 'annotation', the annotations it stands among, so computing it needs its own value first (§5.1, §5.5).",
  },
  mockLeavesDefaults: {
    code: 5954,
    message: (name: string) =>
      `A mock replaces '${name}' once its defaults are filled, so its replacement takes every parameter: name '${name}' at a type taking them all, not one leaving its defaults out.`,
  },
} as const;
