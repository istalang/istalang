/**
 * The checker's diagnostics of struct keys, codes 5160–5169 (§5.2, §7.3, §10.2, §11.2): `keyof`,
 * `S[K]`, mapped struct types, a field read or written through a key, what a field loop runs over,
 * and the fields a struct comprehension gives. A part of the checker's one catalog (index.ts).
 */

export const structKeyTemplates = {
  noStructKeys: {
    code: 5160,
    message: (type: string) =>
      `Only a struct type has keys, its fields' names, and ${type} is none: a struct declaration's, not shared or extern, an anonymous struct type, or a type parameter whose condition holds a shape (§5.2).`,
  },
  notKeyOf: {
    code: 5161,
    message: (key: string, type: string) =>
      `${key} is no key of ${type}: a key is a String literal naming one of its fields, or a union of such (§5.2).`,
  },
  mappedKeysNotNames: {
    code: 5162,
    message: (keys: string) =>
      `A mapped entry gives a field to each String literal of its union, which ${keys} isn't a union of (§5.2).`,
  },
  mappedFieldName: {
    code: 5163,
    message: (name: string) =>
      `A mapped entry's key "${name}" can't name a field: a field's name is a camelCase name (§5.2).`,
  },
  severalMappedEntries: {
    code: 5164,
    message: () => 'An anonymous struct type has one mapped entry at most (§5.2).',
  },
  severalKeysReferenced: {
    code: 5165,
    message: (key: string) =>
      `A field passed by '&' is one place, but a key of ${key} may name several fields, each of its own type; narrow the key to one first (§7.3).`,
  },
  comprehendedFieldsUnknown: {
    code: 5167,
    message: (type: string) =>
      `A struct comprehension over ${type}, whose fields aren't all known, builds only a type expected of it whose fields are its named fields and those (§5.2): give the literal one, such as a mapped struct type over its keys.`,
  },
  comprehendedFields: {
    code: 5168,
    message: (type: string) =>
      `This literal gives its named fields and those its struct comprehension runs over, which aren't exactly ${type}'s (§5.2).`,
  },
  fieldLoopSubject: {
    code: 5166,
    message: (type: string) =>
      `A field loop runs over the fields of a struct, and ${type} is none: a struct declaration's, not shared or extern, an anonymous struct type, or a type parameter whose condition holds a shape; '...*x' runs over the value behind a shared struct (§11.2).`,
  },
} as const;
