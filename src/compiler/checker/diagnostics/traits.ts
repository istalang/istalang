/**
 * The checker's diagnostics of traits, codes 5810–5829 (§8.2, proposal 22): a getter requirement
 * written twice. A part of the checker's one catalog (index.ts).
 */

export const traitTemplates = {
  getterRequiredTwice: {
    code: 5810,
    message: (name: string) =>
      `This trait already requires '${name}': 'fn get ${name}(self: Self) -> T' and '${name}: T' write one requirement, so write it once (proposal 22, Rule 1).`,
  },
} as const;
