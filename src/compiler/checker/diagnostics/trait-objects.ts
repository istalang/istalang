/**
 * The checker's diagnostics of trait objects, codes 5150–5159 and 5813–5815 (§8.2): `any` types,
 * the traits they take, a shape converting to none (proposal 22, Rule 1), and values converted into
 * them or matched out of them; and what a test leaves of a type parameter, which may no longer meet
 * its traits (5157). A part of the checker's one catalog
 * (index.ts).
 */

/** How `any` takes a shape (proposal 22, Rule 1), which each refusal of one starts from. */
const shapeIntoAny = "'any' takes a shape as the traits of its fields' getters";

export const traitObjectTemplates = {
  notObjectSafe: {
    code: 5150,
    message: (trait: string, reason: string) =>
      `'any' can't take ${trait}: its value's own type is known only when it runs, but ${reason}.`,
  },
  entryNotConverted: {
    code: 5813,
    message: (field: string, namesSelf: boolean) =>
      namesSelf
        ? `${shapeIntoAny}, but the entry '${field}' names the shape's 'Self', the struct a value of the 'any' type hides: write the type it stands for instead (proposal 22, Rule 1).`
        : `${shapeIntoAny}, but the entry '${field}' gives no one type: write it 'within', 'in' or 'exactly' a type, not 'extends' or a trait (proposal 22, Rule 1).`,
  },
  othersNotConverted: {
    code: 5814,
    message: () => `${shapeIntoAny}, and '[_]' names no field to read (proposal 22, Rule 1).`,
  },
  noFieldConverted: {
    code: 5815,
    message: () => `${shapeIntoAny}, and this one has no field to read (proposal 22, Rule 1).`,
  },
  repeatedTrait: {
    code: 5151,
    message: (trait: string) => `${trait} is already among this 'any' type's traits.`,
  },
  memberOutsideAny: {
    code: 5156,
    message: (declaration: string, found: string, target: string) =>
      `'${declaration}' converts a value of ${found} into ${target} here, which some member of it can't enter: a value enters an 'any' type as the member it is, and each member must meet its traits itself, not through a function the union declares (§8.3).`,
  },
  narrowedUnmet: {
    code: 5157,
    message: (declaration: string, narrowed: string, trait: string) =>
      `'${declaration}' needs ${trait} of what a test leaves of its type parameter, which is ${narrowed} here and doesn't meet it: a union may meet a trait only whole, through a function of its own. Where '${declaration}' gives it to a function, it can name the type parameter itself, 'f<T>(x)' (§8.2).`,
  },
  genericDowncast: {
    code: 5154,
    message: (name: string) =>
      `'${name}' is generic, and a pattern gives no type arguments, so an 'any' value, or one of a type parameter, which an instantiation may make one, can't be matched against it (§11.3).`,
  },
  notDowncast: {
    code: 5155,
    message: () =>
      "An 'any' value is matched by a pattern naming its value's own type: a type, a variant qualified by its enum, or '_'.",
  },
  requiredFieldChanged: {
    code: 5152,
    message: (field: string) =>
      `'${field}' is a field a trait requires, read through an 'any' value or a type parameter, so it can't change: only the value's own type has the field.`,
  },
  readOnlyPart: {
    code: 5153,
    message: (part: string, type: string, through: 'meet' | 'difference' | 'variant' | 'union') => {
      switch (through) {
        case 'meet':
          return `'${part}' is read through a part of ${type}, so it can't change: a part leaving it open may be narrowed by its instance, and a field changes through a meet only where every part names it (§8.1).`;
        case 'difference':
          return `'${part}' of ${type} can't change: a write could make the value one the difference takes out (§4.2).`;
        case 'variant':
          return `'${part}' is a field of a variant of ${type}, read where a test proved the variant, so it can't change: a variant's fields are read-only (§5.3).`;
        case 'union':
          return `'${part}' is read through whichever member of ${type} the value is, so it can't change: a field every member of a union names is read-only (§4.2).`;
        default: {
          const unhandled: never = through;
          return unhandled;
        }
      }
    },
  },
} as const;
