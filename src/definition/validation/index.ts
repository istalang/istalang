/**
 * What a Definition must hold beyond its shape, checked as it is read, so a backend trusts every
 * index it follows (docs/arch/definition.md, "Validation").
 *
 * - Every index lands in its table: the tables' own references to each other (./references.ts),
 *   a code entry's operands (registers, labels, functions, constants, dictionaries) and the
 *   purpose's; an entry named with no dictionary, in code or a table, is one no instances share
 *   (./references.ts). Every dictionary holds an item of the kind each slot its entry's code reads expects,
 *   or a type where a shared extern's signature reads one; one a pass reads holds that item for each
 *   pass, as many as every other its pass counter reads. Every
 *   part code steps into lands among its type's parts, and a struct or variant is built in a
 *   register of its entry's type (./parts/).
 * - The purpose's `main` names a start, and no two starts share a key: a host starts one by key.
 *   Each start runs a code entry, whose parameters its arity is.
 * - Every code entry ends where no path runs off its end, and one `wrapping` a function value
 *   captures it, as a start follows it there (§18).
 * - The call rule (foundation/language/call-rule.ts) over the entries the purpose names, which the
 *   runtime calls itself: a test's runner and suites as ista code, the job server as live code. Any
 *   other call is checked by the run, against the mark of code running it.
 * - Ownership (./ownership.ts): every register owning something is let go of once on every path.
 * - A `park` keeps exactly what its code goes on to need, each by a key of its own (./keeps.ts).
 *
 * Issues name where they are, so a bad Definition is refused with the first thing wrong in it.
 */

import { mayCall } from '../../foundation/language/call-rule.ts';
import type { CodeMode } from '../../foundation/language/well-known/marks.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import {
  endsBlock,
  type Instruction,
  operandsOf,
  type SlotUse,
} from '../instructions/instruction.ts';
import { type DictionaryItem, isSlot } from '../tables/dictionaries.ts';
import type { FunctionDefinition } from '../tables/functions.ts';
import type { Definition, Purpose } from '../tables/index.ts';
import { assignmentIssues } from './assignment.ts';
import { keepIssues } from './keeps.ts';
import { lendIssues } from './lends.ts';
import { ownershipIssues } from './ownership.ts';
import { partIssues } from './parts/index.ts';
import type { PartScope } from './parts/scope.ts';
import { outsideIssue, referenceIssues, sharedEntriesOf, sharedEntryIssue } from './references.ts';

/** Every way `definition` breaks the rules above, each a message naming where. */
export function validationIssues(definition: Definition): readonly string[] {
  const shared = sharedEntriesOf(definition);
  const issues: string[] = [
    ...referenceIssues(definition, shared),
    ...startIssues(definition),
    ...keyIssues(definition),
    ...captureIssues(definition),
    ...dictionaryIssues(definition),
    ...fingerprintIssues(definition, shared),
  ];
  const { functions } = definition;
  const dictionariesOf = Map.groupBy(definition.dictionaries, (each) => each.function);
  for (const { function: called, caller, where } of purposeCalls(definition.purpose)) {
    const outside = outsideIssue('function', called, functions.length);
    if (outside !== undefined) {
      issues.push(`${where}: ${outside}`);
    }
    const entry = functions[called];
    if (entry !== undefined && !(entry.kind === 'code' && mayCall(caller, entry.mode))) {
      issues.push(`${where}: ${caller} code may not call ${entry.name}.`);
    }
  }
  functions.forEach((entry, index) => {
    if (entry.kind === 'code') {
      const dictionaries = (dictionariesOf.get(index) ?? []).map(({ items }) => items);
      const where = `function ${String(index)} (${entry.name})`;
      issues.push(
        ...codeIssues({ entry, types: definition.types, dictionaries }, where, definition, shared),
      );
      issues.push(
        ...ownershipIssues(entry, definition.types).map((issue) => `${entry.name}: ${issue}`),
        ...lendIssues(entry, definition.types).map((issue) => `${entry.name}: ${issue}`),
        ...assignmentIssues(entry).map((issue) => `${entry.name}: ${issue}`),
        ...keepIssues(entry).map((issue) => `${entry.name}: ${issue}`),
      );
    }
  });
  return issues;
}

function codeIssues(
  scope: PartScope,
  where: string,
  definition: Definition,
  shared: ReadonlySet<number>,
): readonly string[] {
  const { entry } = scope;
  const issues: string[] = [];
  const { instructions, registers } = entry;
  instructions.forEach((each, pc) => {
    const operands = operandsOf(each);
    const within = (what: string, indices: readonly number[], size: number, of?: string) => {
      for (const index of indices) {
        const outside = outsideIssue(what, index, size, of);
        if (outside !== undefined) {
          issues.push(`${atInstruction(where, pc, each)}: ${outside}`);
        }
      }
    };
    within('register', [...operands.read, ...operands.written], registers.length, 'frame');
    within('label', operands.labels, instructions.length, 'code');
    within('function', operands.entries, definition.functions.length);
    within('constant', operands.constants, definition.constants.length);
    within('dictionary', operands.dictionaries, definition.dictionaries.length);
    for (const named of operands.entries) {
      const issue = sharedEntryIssue(named, shared);
      if (issue !== undefined) {
        issues.push(`${atInstruction(where, pc, each)}: ${issue}`);
      }
    }
  });
  issues.push(...partIssues(scope, (pc, instruction) => atInstruction(where, pc, instruction)));
  const last = instructions.at(-1);
  if (last === undefined) {
    issues.push(`${where}: it has no instruction to run.`);
  } else if (!endsBlock(last)) {
    issues.push(`${where}: its last instruction, ${last.kind}, runs off the end.`);
  }
  if (entry.spans.length !== instructions.length) {
    issues.push(
      `${where}: ${String(entry.spans.length)} spans for ${String(instructions.length)} instructions.`,
    );
  }
  if (entry.wrapping === true && entry.captures.length === 0) {
    issues.push(`${where}: it wraps a function value, yet captures none.`);
  }
  return issues;
}

/**
 * Dictionaries missing an item, or of another kind, a slot of their entry's code or extern
 * signature reads; or holding a pass's items, as many for each slot one pass counter reads.
 */
function dictionaryIssues({ dictionaries, functions }: Definition): readonly string[] {
  // Each entry's, read once however many instances share it.
  const usesOf = new Map<number, readonly SlotUse[]>();
  return dictionaries.flatMap(({ function: shared, items }, at) => {
    const where = `dictionary ${String(at)}`;
    const entry = functions[shared];
    if (entry === undefined) {
      return [];
    }
    if (entry.kind === 'extern') {
      return [...entry.parameters.map(({ type }) => type), entry.result].flatMap((type) =>
        !isSlot(type) || items[type.slot]?.kind === 'signatureType'
          ? []
          : [`${where}: ${entry.name} reads slot ${String(type.slot)} as a type, which it lacks.`],
      );
    }
    const passCounts = new Map<number, number>();
    const uses = memo(usesOf, shared, () =>
      entry.instructions.flatMap((each) => operandsOf(each).slots),
    );
    return uses.flatMap((use) => {
      const issue = slotIssue(items, use, passCounts);
      return issue === undefined
        ? []
        : [`${where}: ${entry.name} reads slot ${String(use.slot)} ${issue}.`];
    });
  });
}

/**
 * What is wrong with what `use` reads of `items`, if anything; `passCounts` the passes of each
 * counter read so far, which every slot it reads holds as many items for.
 */
function slotIssue(
  items: readonly DictionaryItem[],
  { slot, kind, pass }: SlotUse,
  passCounts: Map<number, number>,
): string | undefined {
  const item = items[slot];
  if (pass === undefined) {
    return item?.kind === kind ? undefined : `as ${kind}, which holds ${item?.kind ?? 'nothing'}`;
  }
  if (item?.kind !== 'passes' || item.items.some((passed) => passed.kind !== kind)) {
    return `as ${kind} per pass, which it doesn't hold`;
  }
  const count = memo(passCounts, pass, () => item.items.length);
  return count === item.items.length
    ? undefined
    : `for ${String(item.items.length)} passes, its counter for ${String(count)}`;
}

/** Where instruction `pc` of the entry at `where` is, for an issue. */
function atInstruction(where: string, pc: number, { kind }: Instruction): string {
  return `${where} at ${String(pc)} (${kind})`;
}

/** Starts a host can't tell apart by key, and a `main` naming none. */
function startIssues({ starts, purpose, functions, dictionaries }: Definition): readonly string[] {
  const keys = starts.map(({ key }) => key);
  const runningNoCode = starts.filter((start) => functions[start.function]?.kind !== 'code');
  const targetingNoCode = starts.filter(({ target }) => {
    const entry =
      target.kind === 'entry' ? target.function : dictionaries[target.dictionary]?.function;
    return entry === undefined || functions[entry]?.kind !== 'code';
  });
  const main = purpose.kind === 'program' ? purpose.main : undefined;
  return [
    ...repeatedIn(keys).map((key) => `start ${key}: another start has its key.`),
    ...runningNoCode.map(({ key }) => `start ${key}: it runs no code entry.`),
    ...targetingNoCode.map(({ key }) => `start ${key}: its target is no code entry.`),
    ...(main === undefined || keys.includes(main) ? [] : [`main: no start has key ${main}.`]),
  ];
}

/**
 * Whether each function, type and dictionary has a key, no two instances or types one, so a key
 * finds what it names: an entry's own, or that of another instance sharing it.
 */
function keyIssues(definition: Definition): readonly string[] {
  const { functions, types, dictionaries } = definition;
  const sharing = functions.flatMap((entry) => (entry.sharing ?? []).map(({ key }) => key));
  return [
    ...keyedIssues('function', functions, definition.functionKeys, sharing),
    ...keyedIssues('type', types, definition.typeKeys),
    ...keyedIssues('dictionary', dictionaries, definition.dictionaryKeys),
  ];
}

/**
 * Whether what each closure of an entry carries is named apart, and typed for each instance the
 * entry runs as, so another build finds each.
 */
function captureIssues({ functions, dictionaries }: Definition): readonly string[] {
  const namesOf = (entry: FunctionDefinition | undefined) =>
    entry?.kind === 'code' ? entry.captures : [];
  const typed = (where: string, names: readonly string[], types: readonly unknown[]) =>
    types.length === names.length
      ? []
      : [`${where}: ${String(types.length)} types for ${String(names.length)} captures.`];
  return [
    ...functions.flatMap((entry) => [
      ...repeatedIn(namesOf(entry)).map((name) => `${entry.name}: it captures two '${name}'s.`),
      ...(entry.sharing ?? []).flatMap(({ captures }) =>
        typed(`${entry.name}, shared`, namesOf(entry), captures),
      ),
    ]),
    ...dictionaries.flatMap(({ function: of, captures = [] }, at) =>
      typed(`dictionary ${String(at)}`, namesOf(functions[of]), captures),
    ),
  ];
}

/** Whether each ista instance, and no other, has a fingerprint: its entry's, or its dictionary's. */
function fingerprintIssues(
  { functions, dictionaries }: Definition,
  shared: ReadonlySet<number>,
): readonly string[] {
  const isIsta = (entry: FunctionDefinition | undefined) =>
    entry?.kind === 'code' && entry.mode === 'ista';
  const issue = (where: string, expected: boolean, held: boolean) =>
    held === expected ? [] : [`${where}: ${held ? 'a' : 'no'} fingerprint, against its mode.`];
  return [
    ...functions.flatMap((entry, index) =>
      issue(
        entry.name,
        isIsta(entry) && !shared.has(index),
        entry.kind === 'code' && entry.fingerprint !== undefined,
      ),
    ),
    ...dictionaries.flatMap(({ function: of, fingerprint }, at) =>
      issue(`dictionary ${String(at)}`, isIsta(functions[of]), fingerprint !== undefined),
    ),
  ];
}

function keyedIssues(
  kind: string,
  entries: readonly unknown[],
  keys: readonly bigint[],
  others: readonly bigint[] = [],
): readonly string[] {
  return [
    ...(keys.length === entries.length
      ? []
      : [`keys: ${String(keys.length)} keys for ${String(entries.length)} ${kind} entries.`]),
    ...repeatedIn([...keys, ...others]).map(
      (key) => `keys: two ${kind}s are keyed ${String(key)}.`,
    ),
  ];
}

/** The keys `keys` holds more than once. */
function repeatedIn<Key>(keys: readonly Key[]): readonly Key[] {
  const met = new Set<Key>();
  return [...new Set(keys.filter((key) => met.size === met.add(key).size))];
}

/** The entries `purpose` names, each with the mode of the code calling it and where it is named. */
function purposeCalls(
  purpose: Purpose,
): readonly { readonly function: number; readonly caller: CodeMode; readonly where: string }[] {
  if (purpose.kind === 'program') {
    const { jobServer } = purpose;
    return jobServer === undefined
      ? []
      : [{ function: jobServer, caller: 'live', where: 'job server' }];
  }
  return [
    { function: purpose.list, caller: 'ista', where: "tests' list" },
    { function: purpose.run, caller: 'ista', where: "tests' runner" },
    ...purpose.suites.map((suite) => ({
      function: suite.function,
      caller: 'ista' as const,
      where: `suite ${suite.title}`,
    })),
  ];
}
