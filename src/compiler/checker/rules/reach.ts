/**
 * What a generic function's code reaches (§8.1), as each of its instantiations will: the calls its
 * body and its defaults make, generic as checked, so the types in them may name the function's own
 * type parameters. The expansion rule judges a function by what it reaches
 * (constructs/declarations/expansion/functions.ts), and lowering closes the same calls per
 * instantiation (../surface/calls/witness-closing.ts), so what one counts the other makes.
 *
 * - Every call a written call makes, at any depth through the witnesses it passes, a requirement
 *   call included (`callsMadeWith`): which function that runs is its caller's witness.
 * - The prelude calls each case of a wait is written through, at the case's types, from the
 *   `onAwait` it makes (../surface/calls/wait-calls.ts).
 * - The calls the type entries of the types it makes run, which lowering's type table makes for
 *   each instantiation: a `dispose` that runs as code (§16) and the codec writing an instance's
 *   outcome (§17.4), for every value its code types, its signature's, and every type a call
 *   instantiates its callee at, at any depth of what such a value holds. Only a type naming the
 *   function's own type parameters is made anew per instantiation; any other is the same in all.
 *   One held type is one entry, however many values hold it.
 * - An instance a callee makes whose outcome no codec writes for the callee's own type parameters
 *   is encoded by the codec its instantiation finds, so the call giving the type arguments reaches
 *   it, as that call instantiates it: only a call whose type arguments name the function's own
 *   type parameters makes it anew per instantiation, so only such a call reads its callee's code.
 *   A callee leaves its caller the instances its own such calls leave it, at any depth
 *   (`calleeClosure`).
 * - **A set a generic function leaves its instantiation through its callees** is one entry per
 *   function (`calleeClosure`), so an answer never depends on which caller asked first. A
 *   function's call of itself adds nothing; the members of a longer cycle answer their own items,
 *   so what one leaves only through another is missed.
 */

import { wellKnown } from '../../../foundation/language/well-known/index.ts';
import type { Entries, EntryTable } from '../../../foundation/structures/memo/entries/index.ts';
import { typeParametersOf } from '../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { NodeOf } from '../../syntax/tree/node.ts';
import type { Checker } from '../check.ts';
import type { CheckerContext, CheckerNote } from '../contexts/context.ts';
import {
  callsMadeWith,
  instantiatingTypesOf,
  type MadeCall,
  type ReachedCall,
} from '../surface/calls/call-walks.ts';
import type { ResolvedCall } from '../surface/calls/resolved-call.ts';
import { waitCalls, waitCaseOfCall } from '../surface/calls/wait-calls.ts';
import { substitute, substitutionFor } from '../types/parts/substitution.ts';
import { openKeysIn } from '../types/parts/type-parts.ts';
import { heldTypes } from '../types/properties/value-walk.ts';
import type { OpenKey, Type } from '../types/type/index.ts';
import { wellKnownArguments } from '../types/type/well-known.ts';

type ReachSeams = Pick<
  Checker,
  | 'bodyOf'
  | 'defaultsOf'
  | 'parametersOf'
  | 'resultOf'
  | 'disposalOf'
  | 'json'
  | 'languageFunctions'
  | 'wellKnownType'
  | 'fieldsOf'
  | 'variantsOf'
  | 'sharedValueOf'
  | 'externHeldOf'
  | 'typeKeys'
  | 'typeRules'
>;

/** A type a function's code makes, and the node making it. */
interface MadeType {
  readonly site: NodeOf<string>;
  readonly type: Type;
}

/**
 * A set per function, closed over the generic callees its code calls: its `own` items, and what
 * `reached` reads of each callee's set (`closed`) through the call. A call of the function itself
 * reads none: it leaves only its own items again, at type arguments whose growth the expansion
 * rule judges by that call. The members of a longer cycle answer their own items alone, whichever
 * is entered first (the table's stand-in); `own` reads no such set.
 */
export function calleeClosure<Item>(
  entries: Entries<CheckerNote>,
  {
    name,
    own,
    reached,
  }: {
    readonly name: string;
    readonly own: (declaration: FunctionDeclaration) => readonly Item[];
    readonly reached: (
      declaration: FunctionDeclaration,
      closed: (callee: FunctionDeclaration) => readonly Item[],
    ) => readonly Item[];
  },
): (declaration: FunctionDeclaration) => readonly Item[] {
  const table: EntryTable<CheckerNote, FunctionDeclaration, readonly Item[]> = entries.table({
    name,
    compute: (declaration: FunctionDeclaration) => [
      ...own(declaration),
      ...reached(declaration, (callee) => (callee === declaration ? [] : table.get(callee))),
    ],
    cyclic: { standIn: (declaration: FunctionDeclaration) => own(declaration) },
  });
  return (declaration) => table.get(declaration);
}

/** `reachedCalls` over `checker`'s entries, each function's an entry of its own. */
export function reachedCallsQuery(
  checker: ReachSeams & Pick<CheckerContext, 'entries'>,
): CheckerContext['reachedCalls'] {
  const left = calleeClosure<Type>(checker.entries, {
    name: 'instances left to callers',
    own: (callee) =>
      unencodedBy(
        checker,
        callee,
        typesMadeBy(checker, callee).map(({ type }) => type),
      ),
    reached: (callee, closed) => {
      const parameters = ownParametersOf(callee);
      const through = writtenCallsOf(checker, callee).flatMap(({ call }) =>
        leftBy(checker, call, parameters, closed),
      );
      return unencodedBy(checker, callee, through);
    },
  });
  const table = checker.entries.table({
    name: 'reached calls',
    compute: (declaration: FunctionDeclaration) => reachedCalls(checker, declaration, left),
  });
  return (declaration) => table.get(declaration);
}

/** Every call `declaration`'s code reaches, at the node making it, `left` each callee's instances. */
function reachedCalls(
  checker: ReachSeams,
  declaration: FunctionDeclaration,
  left: (callee: FunctionDeclaration) => readonly Type[],
): readonly ReachedCall[] {
  const own = ownParametersOf(declaration);
  const written = writtenCallsOf(checker, declaration);
  const made = [
    ...written.flatMap(({ site, call }) =>
      [...instantiatingTypesOf(call), ...leftBy(checker, call, own, left)].map((type) => ({
        site,
        type,
      })),
    ),
    ...typesMadeBy(checker, declaration),
  ];
  // One held type, however many nodes make it, is one entry: reached at the first node making it,
  // a call instantiating it before a value typed by it.
  const first = new Map<string, MadeType>();
  for (const { site, type } of made) {
    for (const held of heldTypes(checker, type)) {
      const key = checker.typeKeys.typeKey(held);
      if (!first.has(key) && names(held, own)) {
        first.set(key, { site, type: held });
      }
    }
  }
  const entries = [...first.values()].flatMap(({ type, site }) =>
    entryCallsOf(checker, type).flatMap((call) =>
      callsMadeWith(call).map((each) => ({ site, call: each })),
    ),
  );
  return [...written, ...entries];
}

/**
 * The calls the wait `made`, an `onAwait` a case makes, is written through
 * (../surface/calls/wait-calls.ts).
 */
function waitCallsOf(checker: ReachSeams, made: MadeCall): readonly ResolvedCall[] {
  if (made.kind !== 'call' || made.role !== 'onAwait') {
    return [];
  }
  const waited = waitCaseOfCall(checker, made.call);
  return waited === undefined ? [] : waitCalls(checker, waited);
}

/** The types `declaration`'s code makes: each expression's its bodies type, and its signature's. */
function typesMadeBy(checker: ReachSeams, declaration: FunctionDeclaration): readonly MadeType[] {
  const bodies = [checker.bodyOf(declaration), checker.defaultsOf(declaration)];
  return [
    ...bodies.flatMap((body) => body?.madeTypes() ?? []),
    ...checker.parametersOf(declaration).map(({ node, type }) => ({ site: node, type })),
    { site: declaration.returnType ?? declaration.name, type: checker.resultOf(declaration) },
  ];
}

/** The calls `declaration`'s body and defaults make, through the witnesses they pass and waits. */
function writtenCallsOf(
  checker: ReachSeams,
  declaration: FunctionDeclaration,
): readonly ReachedCall[] {
  return [checker.bodyOf(declaration), checker.defaultsOf(declaration)]
    .flatMap((body) => body?.madeCalls() ?? [])
    .flatMap((recorded) =>
      [...callsMadeWith(recorded.call), ...waitCallsOf(checker, recorded)].map((call) => ({
        site: recorded.site,
        call,
      })),
    );
}

/**
 * The instances `call`'s callee leaves its caller to find the outcome codec of, as the call
 * instantiates them: only a call whose type arguments name the caller's `own` type parameters
 * makes them anew per instantiation.
 */
function leftBy(
  checker: ReachSeams,
  call: ResolvedCall,
  own: ReadonlySet<OpenKey>,
  left: (callee: FunctionDeclaration) => readonly Type[],
): readonly Type[] {
  if (call.kind !== 'function' || !call.typeArguments.some((type) => names(type, own))) {
    return [];
  }
  const substitution = substitutionFor(call.function.typeParameters, call.typeArguments);
  return left(call.function).map((type) => substitute(type, substitution, checker.typeRules));
}

/**
 * The instances among what `types` hold whose outcome no codec writes for `callee`'s own type
 * parameters: lowering finds an instance's codec where an instantiation makes its outcome known
 * (§17.4), so the code giving the type arguments reaches it.
 */
function unencodedBy(
  checker: ReachSeams,
  callee: FunctionDeclaration,
  types: readonly Type[],
): readonly Type[] {
  const parameters = ownParametersOf(callee);
  return types
    .flatMap((type) => heldTypes(checker, type))
    .filter((part) => {
      const outcome = outcomeOf(checker, part);
      return (
        outcome !== undefined &&
        names(outcome, parameters) &&
        checker.json.codecOf(outcome, 'write') === undefined
      );
    });
}

/** The type parameters `declaration` declares. */
function ownParametersOf(declaration: FunctionDeclaration): ReadonlySet<OpenKey> {
  return new Set<OpenKey>(typeParametersOf(declaration.typeParameters));
}

/**
 * The calls the type entries of a held `type` run: a `dispose` run as code (§16), and the codec
 * writing an instance's outcome for its host (§17.3).
 */
function entryCallsOf(checker: ReachSeams, type: Type): readonly ResolvedCall[] {
  if (type.kind !== 'nominal') {
    return [];
  }
  const outcome = outcomeOf(checker, type);
  const codec = outcome === undefined ? undefined : checker.json.codecOf(outcome, 'write');
  const { kind } = type.entity.declaration;
  const disposed = kind === 'SharedStructDeclaration' || kind === 'ExternStructDeclaration';
  const disposal = disposed ? checker.disposalOf(type) : undefined;
  return [
    ...(disposal?.kind === 'function' ? [disposal.call] : []),
    ...(codec === undefined ? [] : [codec]),
  ];
}

/** The outcome of an instance of `type`, an `Instance<T>`'s `T`; undefined for another type. */
function outcomeOf(checker: ReachSeams, type: Type): Type | undefined {
  return wellKnownArguments(checker, wellKnown.instance, type)?.[0];
}

/** Whether `type` names one of `parameters`. */
function names(type: Type, parameters: ReadonlySet<OpenKey>): boolean {
  return openKeysIn(type).some((parameter) => parameters.has(parameter));
}
