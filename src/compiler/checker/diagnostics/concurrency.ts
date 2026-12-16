/**
 * The checker's diagnostics of concurrency, codes 5600–5699 (§6.4, §9.1, §9.2, §15.2, §15.4):
 * `select`, sendable function types, kinds, trailing lambdas (5640–5649), the lambda written after a
 * call, as `spawn` and `onExit` take one (§6.5, §16, §17.1), and `Fn`'s parameters and heads' marks
 * (5690–5699). A part of the checker's one catalog (index.ts).
 */

/** Where an unmarked async head stands that no mark of its own makes generic (§9.1, §9.2). */
export type UnkindedAsync = 'generic' | 'extern' | 'type' | 'nested';

/** What 5612 asks of each unmarked async head, the advice its form can follow. */
const unkindedAdvice = {
  generic:
    "An unmarked 'async fn' with type parameters has no kind for its future to take; write 'live async fn' or 'ista async fn', or 'K async fn' with 'K in Persistence' among its type parameters (§9.2).",
  extern:
    "An unmarked 'extern async fn' has no kind for its future to take; write 'extern live async fn' (§17.2).",
  type: "An unmarked 'async fn' type has no kind for its future to take; write 'live async fn' or 'ista async fn' (§6.4).",
  nested:
    "An unmarked async function in a body has no kind for its future to take; write 'live async fn' or 'ista async fn' (§9.1).",
} as const satisfies Record<UnkindedAsync, string>;

export const concurrencyTemplates = {
  caseNeedsFuture: {
    code: 5600,
    message: (found: string) =>
      `A select case waits on an awaitable, a type with an 'onAwait', not ${found}.`,
  },
  selectWithoutElse: {
    code: 5601,
    message: () =>
      "A 'select' without 'await' never waits, so it needs an 'else' for when no case is ready.",
  },
  awaitedSelectElse: {
    code: 5602,
    message: () => "An 'await select' waits for one of its cases, so it has no 'else'.",
  },
  blockArities: {
    code: 5648,
    message: (name: string) =>
      `'${name}' takes callbacks of different arities, so a block can't tell which: declare its parameters, 'fn(…): …' (§6.5).`,
  },
  takesNoTrailing: {
    code: 5641,
    message: (name: string) =>
      `'${name}' takes no trailing lambda: its last parameter isn't a function (§6.5).`,
  },
  missingComma: {
    code: 5642,
    message: (name: string) =>
      `'${name}' takes no trailing lambda, so the call after it reads as none: is a ',' missing after it (§6.5)?`,
  },
  itHides: {
    code: 5649,
    message: () =>
      "This block's 'it' would hide the 'it' declared outside it: declare the block's parameter, 'fn(x): …' (§6.5).",
  },
  captureBeyondSendability: {
    code: 5644,
    message: (sendability: string, found: string) =>
      `The function taken here is ${sendability}, so what it captures must be ${sendability}, and ${found} isn't (§6.4).`,
  },
  itUnbound: {
    code: 5645,
    message: (count: number) =>
      `'it' names a block's one parameter, and this block takes ${count}: declare them, 'fn(…): …' (§6.5).`,
  },
  returnInBlock: {
    code: 5646,
    message: () =>
      "A trailing lambda's block has no 'return', so nothing in it reads as leaving the code around it: give its value as its last expression, or write 'fn(…): …' (§6.5).",
  },
  sharedLetSent: {
    code: 5647,
    message: (sendability: string, name: string) =>
      `The function taken here is ${sendability}, so it can't share the 'let' '${name}': put its value in a 'const' first (§7.4).`,
  },
  unmarkedCalls: {
    code: 5606,
    message: (caller: string, kind: string, callee: string) =>
      `${caller} calls ${kind} ${callee}; declare it '${kind} fn' (§9.1).`,
  },
  kindsMeet: {
    code: 5607,
    message: (callerKind: string, calleeKind: string, callee: string) =>
      `${callerKind} code calls nothing ${calleeKind}: ${callee} is ${calleeKind} (§9.1).`,
  },
  waitOfOtherKind: {
    code: 5608,
    message: (found: string, kind: string) =>
      `An 'await' waits in its function's kind, ${kind}, so it can't wait on ${found} (§14).`,
  },
  unmarkedWaits: {
    code: 5611,
    message: (waiter: string, kind: string, found: string, head: string) =>
      `${waiter} waits on ${found}, of kind ${kind}; declare it '${kind} ${head}' (§9.1).`,
  },
  unkindedFuture: {
    code: 5612,
    message: (form: UnkindedAsync) => unkindedAdvice[form],
  },
  oneKindOfEither: {
    code: 5613,
    message: (holder: string) =>
      `${holder} runs in one of the two kinds, which simple code can't give it; declare the function calling it 'live' or 'ista' (§9.1).`,
  },
  unmarkedHolds: {
    code: 5609,
    message: (holder: string, kind: string, held: string) =>
      `${holder} holds ${held}, of kind ${kind}; declare it '${kind} fn' (§9.1).`,
  },
  holdsBothKinds: {
    code: 5615,
    message: (held: string) =>
      `${held} holds both kinds of data, live and ista, which no code may handle (§9.1).`,
  },
  unmarkableHolds: {
    code: 5616,
    message: (holder: string, kind: string, held: string, remedy: string) =>
      `${holder} is simple code, so it can't hold ${held}, of kind ${kind}${remedy} (§9.1).`,
  },
  defaultTypedFieldKind: {
    code: 5617,
    message: (field: string, held: string) =>
      `The field '${field}' takes its type from its default, which holds values of ${held}, whose kind the type arguments decide; write the field's type, which gives the type its kind (§9.1).`,
  },
  kindsHeld: {
    code: 5610,
    message: (holder: string, kind: string, held: string) =>
      `${holder} is ${kind} code, so it can't hold ${held}, of the other kind (§9.1).`,
  },

  // `Fn` and marks, 5690–5699 (§6.4, §9.2): how `Fn` takes its parameters, and the mark a head
  // names.
  fnArgumentsNotTuple: {
    code: 5690,
    message: (written: string) =>
      `'Fn' takes its parameters as a tuple, '(A,)' for one, or a pack, not '${written}' (§6.4).`,
  },
  misplacedItemPassing: {
    code: 5691,
    message: () =>
      "'&', 'mut' and 'esc' stand only on a parameter, or on an item of the tuple of an 'Fn''s parameters (§6.4).",
  },
  unknownMark: {
    code: 5692,
    message: (written: string) =>
      `'${written}' is no mark: a head names a type parameter 'M: Persistence' or 'K in Persistence' as its mark (§9.2).`,
  },
  asyncMarkNotKind: {
    code: 5693,
    message: (written: string) =>
      `An async head's mark is one of the two kinds, which its future takes: declare '${written}' 'in Persistence' (§9.2).`,
  },
} as const;
