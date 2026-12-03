/**
 * The checker's diagnostics of lifetimes (§7.1, §11.1, §16), a part of the checker's one catalog
 * (index.ts):
 *
 * - holders and disposal, codes 5700–5799, including labels named by `break` and `continue`,
 *   and the std's annotations of what its externs hold and keep (5750–5759, §5.5);
 * - the cycles static lifetimes rejects, codes 5720–5739 (§16), apart so tests that run them can
 *   tell them from the rest;
 * - the weak side of disposal, codes 5800–5899: an async call's `disposing()`. Which name denotes
 *   the call, and where none does, is the binder's to report.
 */

export const lifetimeTemplates = {
  disposeType: {
    code: 5700,
    message: (type: string) =>
      `'dispose' can't be declared for ${type}: only a shared struct (§5.4) or an extern type a host provides has a single identity to dispose (§16).`,
  },
  disposeSignature: {
    code: 5701,
    message: () =>
      "'dispose' takes its value as its one parameter, returns Unit and can't be async (§16).",
  },
  disposeGetter: {
    code: 5712,
    message: () =>
      "'dispose' is the runtime's to call (§16), so it is never a getter, which code reads (§5.2).",
  },
  disposeSelfEscapes: {
    code: 5702,
    message: (name: string) =>
      `In 'dispose', '${name}' can only be used as '*${name}', '${name}->field' or passed to an extern function, so the value can't outlive its disposal.`,
  },
  disposeNotFound: {
    code: 5703,
    message: (type: string) =>
      `This 'dispose' is never found for ${type}: declare one, beside the type it disposes, in that type's module.`,
  },
  droppedVariableUsed: {
    code: 5704,
    message: (name: string) => `'${name}' was dropped, so it can't be used here.`,
  },
  notDroppable: {
    code: 5705,
    message: (name: string, reason: string) => `'${name}' can't be dropped: ${reason}.`,
  },
  unknownLoopLabel: {
    code: 5706,
    message: (keyword: string, name: string) =>
      `No loop around this '${keyword}' is labelled '${name}'.`,
  },
  repeatedLabel: {
    code: 5709,
    message: (name: string) => `'${name}' already labels a loop around this one.`,
  },
  unusedLabel: {
    code: 5711,
    severity: 'warning',
    message: (name: string) => `Nothing names the label '${name}'; remove it.`,
  },
  dropNeedsVariable: {
    code: 5713,
    message: () =>
      "'drop' takes an owned variable. Keep the value in a variable to release it, or use '_ =' to discard an ordinary result (§16).",
  },
  holdsOutsideStd: {
    code: 5750,
    message: () =>
      "'@Holds' stands only on an extern struct of the std: any other type shows what its values hold, and a host's hold no language values (§5.5).",
  },
  keepsOutsideStd: {
    code: 5751,
    message: () =>
      "'@Keeps' stands only on a function of the std: any other function shows what it keeps, and a host's keep no language values (§5.5).",
  },
  keepsUnknownParameter: {
    code: 5752,
    message: (name: string, function_: string) =>
      `'${function_}' has no parameter '${name}' for '@Keeps' to name (§5.5).`,
  },
} as const;

/** The cycles static lifetimes rejects (§16). */
export const cycleTemplates = {
  cycleWrite: {
    code: 5720,
    message: (holder: string) =>
      `What is written here may already reach what it is written into, so this makes a cycle holding ${holder}, which reaches a disposable: no cycle may (§16). Hold one side through a 'WeakRef'.`,
  },
  cycleCall: {
    code: 5721,
    message: (callee: string | undefined, holder: string) =>
      `${calledHere(callee)} writes one of what it is given here into another that may already reach it, making a cycle holding ${holder}, which reaches a disposable: no cycle may (§16). Hold one side through a 'WeakRef'.`,
  },
  cycleEscaping: {
    code: 5722,
    message: (holder: string) =>
      `Code that calls this function may give it values making a cycle holding ${holder}, which reaches a disposable: no cycle may (§16). Hold one side through a 'WeakRef'.`,
  },
  cycleWitness: {
    code: 5723,
    message: (witness: string | undefined, holder: string) =>
      `${calledHere(witness)}, which this runs through a type's witness, may be given values making a cycle holding ${holder}, which reaches a disposable: no cycle may (§16). Hold one side through a 'WeakRef'.`,
  },
  cycleInstance: {
    code: 5724,
    message: (callee: string | undefined, holder: string) =>
      `${calledHere(callee)} makes a cycle holding ${holder} at the types this call gives it, which reaches a disposable: no cycle may (§16). Hold one side through a 'WeakRef'.`,
  },
  cycleSeparation: {
    code: 5725,
    message: (callee: string | undefined, holder: string) =>
      `${calledHere(callee)} runs code given here, relying on what that code reaches to share nothing with another value given here, of type ${holder}: the two may share one here, and what that code changes could close a cycle through a disposable (§16). Give values sharing nothing, or hold one side through a 'WeakRef'.`,
  },
} as const;

/** The function a call runs, by name where it has one: a closure or a dispatch has none. */
function calledHere(name: string | undefined): string {
  return name === undefined ? 'What is called here' : `'${name}'`;
}

/**
 * The checker's diagnostics of the weak side of disposal, codes 5800–5899 (§16): an async call's
 * `disposing()`. Which name denotes the call, and where none does, is the binder's to report. A
 * part of the checker's one catalog (index.ts).
 */
export const weakSideTemplates = {
  awaitInCleanup: {
    code: 5802,
    severity: 'warning',
    message: () =>
      "The call is being disposed, so this 'await' stops it: cleanup in a 'disposing()' case can't wait.",
  },
} as const;
