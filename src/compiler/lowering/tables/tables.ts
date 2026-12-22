/**
 * The tables a Definition is assembled from, each entry made once (docs/arch/definition.md).
 *
 * - Function instances (instances/index.ts) are numbered when first referenced and lowered
 *   afterwards (function-table.ts). Only what `main` reaches is lowered: generics are compiled per
 *   instantiation (§8.1), which only reachability can enumerate.
 * - An entry is keyed by its kind and its identity within it, which the kind table gives
 *   (entries.ts), so one asked for twice is one entry.
 * - Types and constants are interned: one entry per distinct type (type-table/) or value, a
 *   value keyed by its persisted text.
 * - An entry the std alone decides, which a program over the same std lowered before, is taken over
 *   from it (std/std-lowering.ts) in place of being lowered, and once the program is lowered, its
 *   own such entries are offered to the programs after it.
 */

import { z } from 'zod';
import { makesInstances } from '../../../definition/analysis/instance-makers.ts';
import { encodeJson } from '../../../definition/formats/codec.ts';
import type { FunctionId, TypeId } from '../../../definition/table-ids.ts';
import type { FunctionDefinition } from '../../../definition/tables/functions.ts';
import type { Definition, Purpose, Start } from '../../../definition/tables/index.ts';
import { value } from '../../../definition/values/on-disk.ts';
import type { Value } from '../../../definition/values/values.ts';
import { isPrivate } from '../../../foundation/language/names/naming.ts';
import { compareOrdered } from '../../../foundation/language/values/order.ts';
import { disposeFunction } from '../../../foundation/language/well-known/implicit-calls.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { lineMapOf } from '../../../foundation/text/line-map.ts';
import type { Checker } from '../../checker/check.ts';
import { passesAll } from '../../checker/surface/calls/call-bindings.ts';
import type { FunctionInstance } from '../../checker/surface/calls/witness-closing/index.ts';
import {
  constantPlace,
  functionPlace,
} from '../../checker/surface/declared/annotations/checked-annotation.ts';
import { qualifiedNameOf } from '../../checker/surface/qualified-names.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import { programModule } from '../../program/modules.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type {
  ConstantDeclaration,
  ContextConstantDeclaration,
} from '../../syntax/declarations/index.ts';
import type { SyntaxTree } from '../../syntax/tree/index.ts';
import { type AnchoredSpan, spanIn } from '../../syntax/tree/positions.ts';
import { type ClosedCall, leavesOut } from '../calls/closed-calls.ts';
import type { Lowering } from '../context.ts';
import { type DeclaredTypes, declaredTypesOf } from '../declared-types.ts';
import { annotationValues } from './constants.ts';
import {
  type EntryIdentities,
  type HostExternDeclaration,
  identityOf,
  type LoweredEntry,
  startDeclarationOf,
} from './entries.ts';
import { type ClassesOf, classesApart, foldClasses } from './folding/classes.ts';
import { folded } from './folding/index.ts';
import type { UnfoldedFunction } from './folding/unfolded.ts';
import { FunctionTable, firstPending, type PendingOrder } from './function-table.ts';
import { type EntryKeys, entryKeysOf } from './instances/entry-keys.ts';
import { type NestedInstance, ownerInstance } from './instances/index.ts';
import { instanceNameParts, nestedNameParts, nestedPlace } from './instances/instance-keys.ts';
import { ownEntryOf } from './instances/own-entries.ts';
import { orderedByKeys } from './keys/key-order.ts';
import { fingerprintsOf } from './keys/lowered-fingerprints.ts';
import { TableRequests } from './requests.ts';
import type { KeptEntries } from './std/kept-entries.ts';
import { StdReuse } from './std/std-reuse.ts';
import { completed, defaultsOfType, type TypeDefaults } from './type-table/field-defaults.ts';
import { TypeTable } from './type-table/index.ts';

/**
 * What every function-table entry starts with: its name, and where it is declared, which lowering
 * always writes (a release build drops them later, codegen/build/release.ts).
 */
export interface EntryHeader
  extends Pick<FunctionDefinition, 'module' | 'annotations' | 'untraced'> {
  readonly name: string;
  readonly span: NonNullable<FunctionDefinition['span']>;
}

export class DefinitionTables {
  readonly #checker: Checker;
  /** Lowering as these tables do it: their checker, and themselves. */
  readonly #lowering: Lowering;
  /** Lowering's one reader of declared types, over the whole checker (../declared-types.ts). */
  readonly declared: DeclaredTypes;
  readonly types: TypeTable;
  readonly #modules: (Definition['modules'][number] & { readonly id: ModuleId })[] = [];
  readonly #moduleIndexes = new Map<ModuleId, number>();
  readonly #constants: Value[] = [];
  readonly #constantIndexes = new Map<string, number>();
  readonly #functions: FunctionTable;
  readonly #identities: EntryIdentities;
  readonly #keys: EntryKeys;
  /** The entries completing older values of each type, by its index (`lowerFieldDefaults`). */
  readonly #defaults = new Map<TypeId, TypeDefaults>();
  /** The one list of a build's starts, each with the entry a host starts it through. */
  readonly #starts: ListedStart[] = [];
  readonly #requests = new TableRequests();
  /** Entries taken over from programs over the same std, and offered to them (std/std-reuse.ts). */
  readonly #std: StdReuse;

  /** How the finished entries are classed to fold: by their code, or each apart. */
  readonly #classesOf: ClassesOf;

  /** Whether the Definition runs tests, whose functions' slots may be rebound (§18). */
  readonly rebindable: boolean;

  /**
   * Tables for `checker`'s program, telling entries apart by the kind table's `identities`, taking
   * over the entries `kept` holds.
   */
  constructor(
    checker: Checker,
    {
      rebindable,
      identities,
      kept,
      fold,
      order = firstPending,
      declared = declaredTypesOf(checker),
    }: {
      readonly rebindable: boolean;
      readonly identities: EntryIdentities;
      readonly kept: KeptEntries;
      readonly fold: boolean;
      readonly order?: PendingOrder;
      /** What lowering reads of the checker, `declaredTypesOf`'s unless a lowering narrows it. */
      readonly declared?: DeclaredTypes;
    },
  ) {
    this.#checker = checker;
    this.#lowering = { checker, tables: this };
    this.#classesOf = fold ? foldClasses : classesApart;
    this.declared = declared;
    this.rebindable = rebindable;
    this.#identities = identities;
    this.#keys = entryKeysOf(checker);
    const requests = this.#requests;
    this.types = new TypeTable(
      checker,
      {
        functionIndex: (instance) => this.index({ kind: 'instance', instance }),
        callIndex: (call) => this.callIndex(call),
        annotationValues: (annotations) => annotationValues(this.#lowering, annotations),
        declared: this.declared,
      },
      { requests, variantsRead: (any, count) => this.#functions.variantsRead(any, count) },
    );
    this.#functions = new FunctionTable({
      checker,
      identities,
      keys: this.#keys,
      types: this.types,
      requests,
      order,
    });
    this.#std = new StdReuse(kept, {
      checker,
      identities,
      functions: this.#functions,
      types: this.types,
      requests,
      constant: (contents) => this.constant(contents),
      moduleIndex: (module) => this.moduleIndex(module),
    });
  }

  /** The index of `module` in the module table, with its line starts for spans. */
  moduleIndex(module: ModuleId): number {
    const index = memo(this.#moduleIndexes, module, () => this.#addModule(module));
    this.#requests.record('module', index);
    return index;
  }

  /** The tree of the module at `index` of the module table, which an entry's spans point into. */
  treeAt(index: number): SyntaxTree {
    const module = this.#modules[index];
    if (module === undefined) {
      return unreachable(`No module ${index} is in the module table.`);
    }
    return programModule(this.#checker.program, module.id).tree;
  }

  #addModule(module: ModuleId): number {
    const { lineStarts } = lineMapOf(programModule(this.#checker.program, module).tree.source);
    return this.#modules.push({ id: module, lineStarts: [...lineStarts] }) - 1;
  }

  /**
   * The index of a constant holding `value`; equal values, as their persisted texts are, share one.
   */
  constant(contents: Value): number {
    const key = encodeJson(z.encode(value, contents));
    const index = memo(this.#constantIndexes, key, () => this.#constants.push(contents) - 1);
    this.#requests.record('constant', index);
    return index;
  }

  /**
   * What every function-table entry for `instance` starts with: its name, where it is, and the
   * annotations its declaration carries (§5.5).
   */
  entryHeader(instance: FunctionInstance): EntryHeader {
    const { declaration } = instance;
    const module = this.#checker.moduleOf(declaration);
    return {
      name: instanceNameParts(this.#checker, instance).join(''),
      module: this.moduleIndex(module),
      span: spanIn(programModule(this.#checker.program, module).tree, declaration.name.span),
      annotations: this.#functionAnnotations(module, declaration),
      ...this.#tracing(module, declaration),
    };
  }

  /**
   * `untraced` (`FunctionDefinition.untraced`) where `declaration`, of `module`, is the language's
   * own machinery, the functions it nests included.
   */
  #tracing(module: ModuleId, declaration: FunctionDeclaration | undefined): { untraced?: true } {
    const name = declaration?.name.text;
    const machinery =
      name !== undefined &&
      module === this.#checker.program.roles.prelude &&
      (isPrivate(name) || name === disposeFunction);
    return machinery ? { untraced: true } : {};
  }

  /** The header of a nested function's entry: named after its owner, where its node is. */
  nestedHeader(nested: NestedInstance): EntryHeader {
    const { module, span } = nestedPlace(this.#checker, nested);
    return {
      ...this.#tracing(module, ownerInstance(nested.owner)?.declaration),
      name: nestedNameParts(this.#checker, nested).join(''),
      module: this.moduleIndex(module),
      span,
      annotations:
        nested.node.kind === 'FunctionDeclaration'
          ? this.#functionAnnotations(module, nested.node)
          : [],
    };
  }

  #functionAnnotations(module: ModuleId, declaration: FunctionDeclaration): Value[] {
    return annotationValues(
      this.#lowering,
      this.#checker.annotations.of(module, declaration, functionPlace(declaration)),
    );
  }

  /**
   * The header of an entry standing for `declaration` as a whole: its qualified name, its place,
   * and a constant's annotations, which tools read off its entries (§5.5).
   */
  declarationHeader(
    declaration:
      | HostExternDeclaration
      | FunctionDeclaration
      | ConstantDeclaration
      | ContextConstantDeclaration,
  ): EntryHeader {
    const module = this.#checker.moduleOf(declaration);
    const name = qualifiedNameOf(this.#checker, declaration);
    const at =
      declaration.kind === 'VariableDeclaration' ? declaration.span : declaration.name.span;
    const header = this.headerAt(name, module, at);
    if (declaration.kind === 'FunctionDeclaration') {
      return header;
    }
    const annotations = this.#checker.annotations.of(
      module,
      declaration,
      constantPlace(declaration),
    );
    return {
      ...header,
      annotations: annotationValues(this.#lowering, annotations),
    };
  }

  /** The header of an entry named `name` that stands at `at` in `module`, with no annotations. */
  headerAt(name: string, module: ModuleId, at: AnchoredSpan): EntryHeader {
    const span = spanIn(programModule(this.#checker.program, module).tree, at);
    return { name, module: this.moduleIndex(module), span, annotations: [] };
  }

  /**
   * The index of the entry taking a closed call's arguments as it passes them, for a caller that
   * gets an entry to call later, a function value's or the runtime's: its function's, which
   * computes what the call leaves out (`leavingOutIndex`), or its dispatch's (§8.2).
   */
  callIndex(call: ClosedCall): FunctionId {
    if (call.kind === 'function') {
      return leavesOut(this.declared, call)
        ? this.leavingOutIndex(call.instance)
        : this.index({ kind: 'instance', instance: call.instance });
    }
    if (!passesAll(call.binding)) {
      unreachable(
        'A requirement is never spawned or named as a value with its arguments reordered.',
      );
    }
    return this.index({ kind: 'dispatch', dispatch: call.dispatch });
  }

  /**
   * The index of `entry`, numbered the first time it is asked for, then lowered from the worklist,
   * or, a closing entry, written once the worklist is empty and again as its `any` type grows.
   */
  index(entry: LoweredEntry): FunctionId {
    return this.#std.index(this.#keyOf(entry), entry);
  }

  /** The index of `entry`; undefined while nothing asked for it. */
  numbered(entry: LoweredEntry): FunctionId | undefined {
    return this.#functions.numbered(this.#keyOf(entry));
  }

  /** Each entry lowered here by its key's number, as the finished Definition names it. */
  loweredByNumber(): ReadonlyMap<bigint, LoweredEntry> {
    return this.#functions.loweredByNumber();
  }

  /** What tells `entry` apart from every other: its kind, then its identity within it. */
  #keyOf(entry: LoweredEntry): string {
    const { identity } = identityOf(this.#identities, entry);
    return `${entry.kind}:${identity(this.#keys, entry)}`;
  }

  /**
   * The index a call leaving parameters of `instance` out calls (§6.1): its own entry, which
   * computes them; for an extern bound to its native, which computes nothing, an entry computing
   * them, then calling it (instances/own-entries.ts).
   */
  leavingOutIndex(instance: FunctionInstance): FunctionId {
    const native = ownEntryOf(this.#lowering, instance).kind === 'native';
    return this.index({ kind: native ? 'externDefaults' : 'instance', instance });
  }

  /**
   * The index of the entry a host starts through, `started` (a function's start entry, or the
   * build's constant leaves), listed under `key` with `encoder`, the codec writing its outcome, and
   * `entry`, the one a function value of it runs (§17.3).
   */
  startIndex(
    started: StartedEntry,
    start: {
      readonly key: string;
      /** None only for a side call no codec writes (synthesized/side-programs/side-calls.ts). */
      readonly encoder: ClosedCall | undefined;
      readonly entry: FunctionId;
      readonly runs: Start['runs'];
    },
  ): FunctionId {
    const index = this.index(started);
    const encode =
      start.encoder === undefined
        ? undefined
        : ({ kind: 'entry', function: this.callIndex(start.encoder) } as const);
    // Two declarations a key can't tell apart share one start entry: each is kept, so the build is
    // refused for their clash (`ListedStart`).
    const { key, entry, runs } = start;
    const declaration = declarationListed(started);
    const listed = this.#starts.some(
      (each) => each.row.key === key && declarationListed(each.started) === declaration,
    );
    if (!listed) {
      const target = { kind: 'entry', function: entry } as const;
      const row = { key, function: index, target, runs };
      this.#starts.push({ started, row: encode === undefined ? row : { ...row, encode } });
    }
    return index;
  }

  /**
   * The starts listed so far, by key: whatever listed them, before or while the worklist runs, so
   * neither the Definition nor what is told of it shows the order entries were lowered in.
   */
  listedStarts(): readonly ListedStart[] {
    return this.#starts.toSorted((first, second) => compareOrdered(first.row.key, second.row.key));
  }

  /** Lowers, by `lowerEntry`, every entry asked for so far and every entry those ask for. */
  lowerReached(lowerEntry: (entry: LoweredEntry) => UnfoldedFunction): void {
    this.#functions.lowerReached(lowerEntry);
  }

  /**
   * Lowers, by `lowerEntry`, the entries completing older values of the types reached
   * (type-table/field-defaults.ts), and what those reach, where the program makes instances.
   */
  lowerFieldDefaults(lowerEntry: (entry: LoweredEntry) => UnfoldedFunction): void {
    const starts = this.#starts.map(({ row }) => row);
    if (!makesInstances({ functions: this.#functions.finished().functions, starts })) {
      return;
    }
    // Each entry asked for may reach more types, whose rows are then asked for in turn.
    for (const [index, type] of this.types.made) {
      memo(this.#defaults, index, () => defaultsOfType(this.#lowering, type));
      this.lowerReached(lowerEntry);
    }
  }

  /**
   * The finished tables, every referenced function lowered, for `purpose`: folded once the std
   * took what it keeps, then numbered by key.
   */
  finish(purpose: Purpose): Definition {
    const { functions, keys, nameParts } = this.#functions.finished();
    this.#std.offer({ functionKeys: keys, modules: this.#modules, constants: this.#constants });
    const types = this.types.entries;
    const unfolded = {
      modules: this.#modules,
      types: types.map((entry, index) => {
        const defaults = this.#defaults.get(index);
        return defaults === undefined ? entry : completed(types, index, defaults);
      }),
      functions,
      constants: this.#constants,
      // One row per key: a build whose keys clash is still finished before it is refused for them.
      starts: [...new Map(this.listedStarts().map(({ row }) => [row.key, row])).values()],
      purpose,
    };
    const fingerprints = fingerprintsOf(unfolded, {
      functions: keys,
      types: this.types.keys,
      isAny: (index) => this.types.isAny(index),
    });
    const shared = folded(unfolded, { keys, nameParts, fingerprints }, this.#classesOf);
    return orderedByKeys(shared.definition, {
      functions: shared.keys,
      types: this.types.keys,
      dictionaries: shared.dictionaryKeys,
    });
  }
}

/** The entry a host starts through: a function's start entry, or a side program's call. */
type StartedEntry = Extract<LoweredEntry, { readonly kind: 'start' | 'sideCall' }>;

/**
 * A start listed: the entry a host starts it through, and its row of the Definition's starts. Rows
 * of one key name different declarations only where their keys clash, which refuses the build.
 */
export interface ListedStart {
  readonly started: StartedEntry;
  readonly row: Start;
}

/** What a start listed as `started` starts: a function's declaration, or where a side call stands. */
export function declarationListed(started: StartedEntry) {
  return started.kind === 'start' ? startDeclarationOf(started.target) : started.anchor;
}
