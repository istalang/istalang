/**
 * The checker's diagnostics of choosing, codes 5380–5389 (§8.1): a call chosen only once what it is
 * given settled, which what the scope settled read as no call; a choice a question past its budget
 * failed (proposal 21, Rule 2). A part of the checker's one catalog (index.ts).
 */

export const choosingTemplates = {
  undecidedCall: {
    code: 5380,
    message: (name: string) =>
      `Which '${name}' this calls can't be chosen while what it is given is still inferred; write the types it is given (§8.1).`,
  },
  questionTooLarge: {
    code: 5381,
    message: (question: string) =>
      `${question} can't be decided: the types it compares are too large to work out; write a simpler type here.`,
  },
} as const;
