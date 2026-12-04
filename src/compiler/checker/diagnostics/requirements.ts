/**
 * The checker's diagnostics of trait requirements, codes 5810–5812 (§8.2, proposal 22 Rule 1): a
 * getter requirement written twice, or other than as `fn get x(self: Self) -> U`. A part of the
 * checker's one catalog (index.ts).
 */

export const requirementTemplates = {
  getterRequiredTwice: {
    code: 5810,
    message: (name: string) =>
      `This trait already requires '${name}': 'fn get ${name}(self: Self) -> T' and '${name}: T' write one requirement, so write it once (proposal 22, Rule 1).`,
  },
  getterRequirementBody: {
    code: 5811,
    message: (name: string) =>
      `A getter requirement has no body: each type meeting the trait gives '${name}' by its own field or getter, so write 'fn get ${name}(self: Self) -> T' alone (proposal 22, Rule 1).`,
  },
  getterRequirementSelf: {
    code: 5812,
    message: (name: string) =>
      `A getter requirement reads '${name}' off the type meeting the trait, so it takes 'self: Self' (proposal 22, Rule 1).`,
  },
} as const;
