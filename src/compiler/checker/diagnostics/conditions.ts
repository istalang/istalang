/**
 * The checker's diagnostics of written conditions, codes 5830–5899 (§8.1, proposal 22): an operand
 * of the wrong kind for its relation, a condition no inhabited type meets or one too large, `in`
 * and `exactly` beside `or`, a shape where a type stands, entries braces of the other kind can't
 * hold, a value given to a field an entry leaves open, a type parameter only one type meets, a
 * condition where no condition's position is, `within` and `in` mistaken for each other (Rule 6),
 * the hint where a literal settles a parameter on its union bound (Rule 4), and a type `match`'s
 * cases as a whole (Rule 7). A part of the checker's one catalog (index.ts).
 */

export const conditionTemplates = {
  notExtendable: {
    code: 5830,
    message: (keyword: 'extends' | 'any', operand: string, inUnion: boolean) => {
      if (keyword === 'any') {
        return `'any' takes traits, shapes and struct types, and ${operand} is none: name a trait it meets (§8.3).`;
      }
      return inUnion
        ? `'extends' takes traits, shapes and struct types, and ${operand} is none: write it as an alternative of its own, '${operand} or extends …' (§8.1).`
        : `'extends' takes a trait, a shape or a struct type, and ${operand} is none: drop 'extends' for a type within ${operand} (§8.1).`;
    },
  },
  conditionAsType: {
    code: 5831,
    message: (relation: string, operand: string, kind: 'trait' | 'shape') =>
      `'${relation}' takes a type, and ${operand} is a ${kind}: drop '${relation}' for a type meeting it (§8.1).`,
  },
  exactlyOnBinder: {
    code: 5832,
    message: (name: string) =>
      `'exactly' would make '${name}' a second name for its type: write that type where '${name}' stands (§8.1).`,
  },
  alternativeOfOneType: {
    code: 5833,
    message: (relation: string) =>
      `'${relation}' stands for one type, so an 'or' takes it whole, every alternative keeping it, as in '${relation} U and (A or B)'; a union would meet alternatives member by member: write the union after one '${relation}', as 'in A | B' (§8.1).`,
  },
  uninhabitedCondition: {
    code: 5834,
    message: () =>
      'No type with values meets this condition: what it joins asks for types that share none (§8.1).',
  },
  conditionTooLarge: {
    code: 5842,
    message: (most: number) =>
      `This condition has more than ${most} alternatives once its groups are distributed, more than the checker works out (§8.5); write it with fewer.`,
  },
  shapeAsType: {
    code: 5835,
    message: (shape: string) =>
      `${shape} is a shape, a condition rather than a type: take a type parameter meeting it, '<S: ${shape}>', or 'any(${shape})' to read its fields (§8.1).`,
  },
  mappedEntryInShape: {
    code: 5836,
    message: () =>
      "A shape has no mapped entry: write 'struct { … }' for a mapped struct type (§5.2).",
  },
  conditionEntryInStructType: {
    code: 5837,
    message: () =>
      "A struct type gives each field its type: '[_]' and an entry's relation belong to a shape, which braces are where a condition stands (§8.1).",
  },
  fieldsOfHandle: {
    code: 5838,
    message: (keyword: 'extends' | 'any', struct: string) =>
      `${struct} is a shared or extern struct, whose fields aren't read with '.', so '${keyword}' has no shape of it (§5.2).`,
  },
  shapeCycle: {
    code: 5839,
    message: (shape: string) =>
      `The shape '${shape}' asks for itself, so what it asks is never known: a shape can't name itself, though an entry may name a type parameter it bounds (§8.1).`,
  },
  openEntryGiven: {
    code: 5840,
    message: (field: string, found: string, entry: string, within: string) =>
      `Expected ${field}, found ${found}: under '${entry}: ${within}' the field is some type within ${within}, so it takes only its own values; '${entry}: exactly ${within}' makes it ${within} (§8.1).`,
  },
  boundToOneType: {
    code: 5841,
    severity: 'warning',
    message: (name: string, type: string) =>
      `No type but ${type} itself, and Never, is within ${type}, so '${name}' stands for it: take a value of it, as 'p: ${type}', or write '${name} extends ${type}' for any struct storing its fields (§8.1).`,
  },
  conditionOutsideCondition: {
    code: 5870,
    message: () =>
      'A condition stands for a type only inside a condition or a case pattern, at a type argument, a tuple item, a function type part or a struct type field; here a type is expected (§8.1).',
  },
  inferredOnOneSide: {
    code: 5871,
    message: (name: string) =>
      `'${name}' is inferred on one side of 'or' only: every alternative infers the same names, so the case reads them whichever matched (§4.6).`,
  },
  withinMatched: {
    code: 5880,
    message: (name: string, union: string) =>
      `'${name}' is some type within ${union}, a union of its members or one, so cases covering ${union} are exhaustive over it only where it is declared 'in ${union}', one member: declare it so, or end with 'case _' (§8.1).`,
  },
  literalSettledOnBound: {
    code: 5881,
    severity: 'hint',
    message: (name: string, union: string, literal: string) =>
      `'${name}' settles on ${union}, its bound, since ${literal}'s base is not within it: '${name} in ${union}' would keep ${literal}, one member (§8.1).`,
  },
  widerStruct: {
    code: 5882,
    message: ({
      expected,
      found,
      inside,
      named,
    }: {
      readonly expected: string;
      readonly found: string;
      /** The wider struct and the struct type it stands for, where they are parts of the two. */
      readonly inside?: { readonly wider: string; readonly narrower: string } | undefined;
      /** The narrower struct type's name, where it is a declared one. */
      readonly named?: string | undefined;
    }) =>
      `Expected ${expected}, found ${found}${inside === undefined ? ', which has more fields' : `: ${inside.wider} has more fields than ${inside.narrower}`}, and a struct type takes exactly its fields. To take a wider struct, declare a type parameter ${named === undefined ? '' : `'<S extends ${named}>', or one `}with a shape of the fields it needs (§5.2, §8.6).`,
  },
  traitsForAny: {
    code: 5883,
    severity: 'hint',
    message: (name: string, any: string, traits: string) =>
      `'${name}' takes ${any} where '${name}: ${traits}' admits the same calls: a call gives '${name}' one argument's type, so nothing is boxed into ${any}, and '${name}: ${traits}' also lets the body call static requirements (§8.5).`,
  },
  withinAsValue: {
    code: 5890,
    message: (name: string, union: string) =>
      `'${name}' is some type within ${union}, a union of its members or one, so it names no one value: '${name} in ${union}' stands for one member, which a body reads as its value (§8.1).`,
  },
  unionForMember: {
    code: 5891,
    message: (name: string, union: string, found: string) =>
      `'${name}' stands for one member of ${union}, and ${found} is several: '${name}: ${union}' takes a union of its members (§8.1).`,
  },
  exactlyUnionCase: {
    code: 5892,
    message: (union: string, form: 'exactly' | 'infer' = 'exactly') =>
      form === 'exactly'
        ? `A union subject is matched member by member, so no member is exactly ${union}: match a one-element tuple, 'match (T,)' with 'case (exactly ${union},):', for the union whole (§4.6).`
        : `A union subject is matched member by member, so no member meets ${union}, whose 'infer' stands beside fixed members: match a one-element tuple, 'match (T,)', with the case written inside one, '(…,)', for the union whole (§4.6).`,
  },
  unreachableTypeCase: {
    code: 5893,
    severity: 'warning',
    message: () =>
      'No type reaches this case: every type it matches, a case before it matches (§4.6).',
  },
} as const;
