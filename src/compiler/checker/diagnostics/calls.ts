/**
 * The checker's diagnostics of generics and calls, codes 5100–5149 (§4.6, §6.1, §6.2, §8.1–§8.4,
 * §10.2, §11.3): inference, conformance, parameters and arguments, aliases and overloads. A part of
 * the checker's one catalog (index.ts). How messages spell a parameter is here too: messages of
 * several parts name parameters, so the spelling is one.
 */

/**
 * A call on a union made through a trait (§8.2), which finds the trait's type arguments from the
 * call's own arguments alone: where none gives one, no type argument can be written for it either,
 * a `for`'s `iterate` least of all, so its report says what can be.
 */
export interface UnionTraitCall {
  readonly trait: string;
  readonly union: string;
}

export const callTemplates = {
  cannotInfer: {
    code: 5100,
    message: (name: string, parameter: string, through?: UnionTraitCall) =>
      through === undefined
        ? `Can't infer '${parameter}' for '${name}'; give the type arguments explicitly.`
        : `Can't infer '${parameter}' of '${through.trait}' for '${name}' on ${through.union}: a union's members aren't asked which '${through.trait}' they agree on, so narrow it to one member first (§8.2).`,
  },
  notConforming: {
    code: 5101,
    message: (type: string, trait: string, missing: string) =>
      `${type} doesn't satisfy ${trait}: it needs ${missing}.`,
  },
  unmetCondition: {
    code: 5134,
    message: (reason: string, type: string, condition: string) =>
      `${reason[0]?.toUpperCase() ?? ''}${reason.slice(1)}, so ${type} doesn't meet ${condition} (§8.1).`,
  },
  emptyMeet: {
    code: 5147,
    message: (meet: string) =>
      `${meet} holds no value, whatever its type parameters become: no value is of all of its parts, a struct value being of its own struct type only (§4.2, §8.5).`,
  },
  untestedDifference: {
    code: 5140,
    message: () =>
      `A test can't tell these values apart when the program runs, so they can't follow '-': write literals, None, types named as a pattern names them, any(…), or tuples and unions of these (§4.2).`,
  },
  noFunctionNamed: {
    code: 5103,
    message: (name: string) => `No function '${name}' is visible here.`,
  },
  lowercaseConversion: {
    code: 5126,
    message: (name: string, primitive: string) =>
      `No function '${name}' is visible here; type names are PascalCase, so did you mean '${primitive}'?`,
  },
  noStaticFunction: {
    code: 5104,
    message: (type: string, name: string) => `${type} has no static function '${name}'.`,
  },
  overloadClash: {
    code: 5105,
    message: (name: string) =>
      `This '${name}' takes the same parameter types as another; overloads must differ.`,
  },
  aliasCycle: {
    code: 5106,
    message: (name: string) =>
      `The alias '${name}' refers to itself where it would have to be known first: a recursive alias names itself only inside a type built from others (a nominal type's argument, or an alias's its body guards, a trait's argument in an 'any' type, a field, a tuple element, a function's parameter or result) (§4.6).`,
  },
  irregularAlias: {
    code: 5128,
    message: (name: string, named: string) =>
      `The recursive alias '${name}' must pass its own type parameters, in order, where it names '${named}': other type arguments would need endlessly many types (§4.6).`,
  },
  irregularDefault: {
    code: 5142,
    message: (name: string, named: string) =>
      `The recursive default of '${name}' must pass the parameters before it, in order, where it names '${named}': other type arguments would need endlessly many types (§8.1).`,
  },
  variantSharesTypeName: {
    code: 5108,
    message: (name: string, qualified: readonly string[]) =>
      `'${name}' names a type here, though ${qualified.join(' and ')} ${qualified.length === 1 ? 'is a variant' : 'are variants'} of that name: write ${qualified.map((each) => `'${each}'`).join(' or ')}, as a name a variant and a type share is qualified (§5.3).`,
  },
  bareVariant: {
    code: 5107,
    message: (name: string, qualified: readonly string[]) =>
      qualified.length === 0
        ? `'${name}' is a variant, and no enum type is expected here; qualify it with its enum.`
        : `'${name}' is a variant, and no enum type is expected here; qualify it, as in ${qualified.map((each) => `'${each}'`).join(' or ')}.`,
  },
  variantFields: {
    code: 5109,
    message: (name: string, written: string) =>
      `The variant '${name}' has fields; give them, as in '${written}'.`,
  },
  variantInBraces: {
    code: 5139,
    message: (name: string) =>
      `A variant is built by calling it, as in '${name}(…)', not by naming its fields in braces or a block (§5.3).`,
  },
  fieldlessCalled: {
    code: 5138,
    severity: 'warning',
    message: (name: string) =>
      `The variant '${name}' has no fields, so it is a value: write '${name}', without '()' (§5.3).`,
  },
  disposeCall: {
    code: 5110,
    message: () =>
      "'dispose' is called by the runtime once nothing holds a value; release it with 'drop'.",
  },
  expandingInstantiation: {
    code: 5111,
    message: (name: string) =>
      `'${name}' would need endlessly many instantiations: it calls itself, directly or not, with a type argument built from its own.`,
  },
  expandingType: {
    code: 5125,
    message: (type: string, field: string) =>
      `'${type}' would need endlessly many instantiations: its field '${field}' names it again, directly or not, with a type argument built from its own.`,
  },
  boundCycle: {
    code: 5137,
    message: (name: string) =>
      `The bound of '${name}' needs itself to be known: a bound names '${name}' only where nothing of it is read (§8.1, §8.2).`,
  },
  defaultCycle: {
    code: 5112,
    message: (name: string, typedBy?: string) =>
      typedBy === undefined
        ? `A default of '${name}' depends on '${name}' itself.`
        : `A default of '${name}' depends on '${name}' itself: '${typedBy}' takes its type from its default, which needs that type; write its type (\`${typedBy}: …\`) (§5.2).`,
  },
  defaultMissing: {
    code: 5113,
    message: (name: string | undefined) =>
      `${spelledParameter(name, true)} comes after a parameter with a default, so it needs a default too; only a last parameter taking a function may come after one without (§6.1).`,
  },
  parameterTypeMissing: {
    code: 5129,
    message: (name: string | undefined) =>
      `${spelledParameter(name, true)} has no type: write one, or give it a default to take it from (§4.4).`,
  },
  endlessConformance: {
    code: 5114,
    message: (type: string, trait: string) =>
      `Finding how ${type} satisfies ${trait} doesn't end: what meets it needs ${trait} again, of a type as large or larger.`,
  },
  restNotLast: {
    code: 5115,
    message: (name: string) =>
      `The rest parameter '${name}' must be the last parameter, or for an array's, last but a parameter taking a function (§6.1).`,
  },
  restNotArray: {
    code: 5116,
    message: (name: string, found: string) =>
      `The rest parameter '${name}' collects arguments into an array or a pack, so its type is an Array<T> or a pack (§8.1), not ${found}.`,
  },
  restDefault: {
    code: 5117,
    message: (name: string) =>
      `The rest parameter '${name}' can't have a default: it is empty when no argument fills it.`,
  },
  referenceDefault: {
    code: 5143,
    message: () =>
      "A '&' parameter can't have a default: a default is a value, while '&' passes the caller's place (§6.1, §7.3).",
  },
  noParameterNamed: {
    code: 5118,
    message: (name: string, parameter: string) =>
      `'${name}' has no parameter named '${parameter}' to name in a call.`,
  },
  givenTwice: {
    code: 5119,
    message: (parameter: string) => `The parameter '${parameter}' is given twice.`,
  },
  missingArgument: {
    code: 5120,
    message: (name: string, parameter: string) =>
      `The call gives no '${parameter}', and '${name}' has no default for it.`,
  },
  spreadWithoutRest: {
    code: 5121,
    message: (name: string) => `'${name}' has no rest parameter for a spread to fill.`,
  },
  mockMadeAsync: {
    code: 5123,
    message: () =>
      "An async replacement can't mock a plain function: the target would be made async, which is another function.",
  },
  requiredDefault: {
    code: 5124,
    message: (name: string | undefined) =>
      `A trait's required function has no defaults, so ${spelledParameter(name)} can't have one: each type meeting the trait could give another.`,
  },
  valueCallArgument: {
    code: 5122,
    message: (form: string) =>
      `A function value takes its arguments by position, so it takes no ${form}.`,
  },
  overlappingWitnesses: {
    code: 5141,
    message: ({
      name,
      member,
      other,
      trait,
    }: {
      readonly name: string;
      readonly member: string;
      readonly other: string;
      readonly trait: string;
    }) =>
      `This '${name}' and the one declared for ${other} both meet ${trait} for ${member}, which has no '${name}' of its own, so which runs on its values is unclear; declare one for ${member} (§8.2).`,
  },
  keylessCaller: {
    code: 5190,
    severity: 'warning',
    message: (name: string) =>
      `'${name}' takes '__caller', which this call can't give: a lambda as alike as another in the same function, in type and body, has no key, nor has one inside it (§6.1); tell them apart.`,
  },
  unownedWitness: {
    code: 5145,
    severity: 'warning',
    message: (name: string, type: string, trait: string) =>
      `This needs ${type} to meet ${trait}, passing over this module's '${name}', which would meet it: a module declaring neither ${type} nor ${trait} declares no witness (§8.2); declare it beside one of them, or pass it as a function value.`,
  },
  severalTraits: {
    code: 5127,
    message: (name: string, union: string, traits: readonly string[]) =>
      `'${name}' on ${union} could be what any of ${traits.join(', ')} requires, each a trait it meets; convert the value into the 'any' type of the one meant, then call it (§8.3).`,
  },
  noAssociatedType: {
    code: 5132,
    message: (type: string, name: string) => `${type} has no associated type '${name}' (§5.2).`,
  },
  severalOtherFields: {
    code: 5133,
    message: () =>
      "A shape has one '[_]' entry at most: it asks of every field the others don't name (§8.1).",
  },
  notMemberArgument: {
    code: 5131,
    message: (parameter: string, union: string, found: string) =>
      `'${parameter}' stands for one member of ${union}, which ${found} isn't (§8.1).`,
  },
  associatedItself: {
    code: 5136,
    message: (use: string) =>
      `'${use}' refers to itself: an associated type may name itself only when its body is a type 'match', whose recursive uses close into a recursive type (§5.2, §4.6).`,
  },
  memberOfMemberParameter: {
    code: 5135,
    message: (parameter: string) =>
      `'${parameter}' stands for one member of a union, and a member parameter is one type already, with no members to choose from: write the union itself after 'in' (§8.1).`,
  },
  conditionInMemberUnion: {
    code: 5148,
    message: (parameter: string) =>
      `'${parameter}' stands for one member of the union after 'in', and this writes a condition (a trait, a shape or '_') where each member must be a type: write the condition after ':', as '<${parameter}: …>' (§8.1).`,
  },
  unstatedTypeParameter: {
    code: 5144,
    message: (parameter: string, name: string) =>
      `'${name}' names its type parameter '${parameter}' only where it declares it, so no call can infer it and no type argument changes what '${name}' does: remove it, or name it where '${name}' takes or gives a value (§8.1).`,
  },
  aliasSpelled: {
    code: 5146,
    severity: 'hint',
    message: (name: string, target: string) => `'${name}' is an alias for '${target}'.`,
  },
  severalMembersArgument: {
    code: 5130,
    message: (parameter: string, union: string, found: string) =>
      `'${parameter}' stands for one member of ${union}, and a value of ${found} may be several; narrow it first, with a literal or a pattern (§8.1).`,
  },
} as const;

/**
 * `'name'`, or "this pattern" for a parameter that is a pattern alone, capitalized to start a
 * sentence.
 */
export function spelledParameter(name: string | undefined, starts = false): string {
  if (name !== undefined) {
    return `'${name}'`;
  }
  return starts ? 'This pattern' : 'this pattern';
}
