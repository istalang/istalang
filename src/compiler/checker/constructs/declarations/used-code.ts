/**
 * A program checked by what it uses, as a build checks one (§17.3): no module whole, but each
 * top-level item once the build uses it, by the rules a whole check holds it to
 * (module-checks.ts). A mistake in code the build never uses is `ista check`'s and the editor's to
 * report.
 *
 * - **What is used is lowering's to say**: only lowering knows every function a build's starts
 *   reach, the witnesses its instances choose among them, so it names each declaration as it first
 *   asks for its entry. An item then uses every type, trait, alias and constant it names itself,
 *   which lowering meets only as laid out. Rejected: following the calls checked bodies make, which
 *   misses what only an instance decides, such as a codec's.
 * - **A diagnostic is reported where its item is used.** Checking one item reads others no further
 *   than it needs: an overload's signature, the body an inferred result comes from. What that finds
 *   is kept by the item it stands in, and reported only once that item is used too. Checks noted
 *   there wait alike.
 * - **Endless instantiation is judged over every function run so far**, before lowering makes an
 *   instance: following one never ends (expansion/functions.ts).
 * - **The std's items are never checked by rule**, as no compile checks the std whole; what checking
 *   the program's own items finds there is reported, whichever item it stands in.
 * - Every note is read once, over one set of walked entries, so checking item by item costs what
 *   checking a module at once does.
 */

import { isError } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { WalkedEntries } from '../../../../foundation/structures/memo/entries/entry.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Span } from '../../../../foundation/text/span.ts';
import type { Bindings } from '../../../binder/bindings.ts';
import type { Entity } from '../../../binder/entities/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { programModule } from '../../../program/modules.ts';
import type { Program } from '../../../program/program.ts';
import {
  fieldsDeclarationOf,
  functionsOf,
  isFieldsFunction,
} from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Declaration } from '../../../syntax/declarations/index.ts';
import { isModuleDirective } from '../../../syntax/declarations/module-directives.ts';
import type { SyntaxNode } from '../../../syntax/tree/index.ts';
import { type AnchoredSpan, type Segment, spanIn } from '../../../syntax/tree/positions.ts';
import { extentIn, nodesUnder } from '../../../syntax/tree/traversal.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import type { Hints } from '../../rules/annotations/hints/index.ts';
import type { KeyedDeclaration } from '../../surface/durable-keys.ts';
import type { UsedCode as UsedCodeQueries } from '../../surface/used-code.ts';
import type { Expansion } from './expansion/functions.ts';
import type { NotedChecks } from './noted-checks/index.ts';
import { placedDiagnostics } from './placed-diagnostics.ts';

/** The items declaring a value: a mistake in any other may leave a type with no end. */
const valueItems: ReadonlySet<Declaration['kind']> = new Set([
  'FunctionDeclaration',
  'VariableDeclaration',
  'ExternConstantDeclaration',
  'ContextConstantDeclaration',
]);

/** What checking by use runs and reads of the checker. */
interface UsedChecks {
  readonly checker: Pick<CheckerContext, 'moduleOf' | 'inputs'> & { readonly bindings: Bindings };
  /** One item checked by every rule over it. */
  readonly items: EntryTable<CheckerNote, Declaration, void, ModuleId>;
  /** The rules over a module's functions together. */
  readonly amongFunctions: readonly EntryTable<CheckerNote, ModuleId, void>[];
  readonly expansion: Pick<Expansion, 'runsOf' | 'expandingAmong'>;
  readonly notedChecks: Pick<NotedChecks, 'run'>;
  readonly hints: Hints;
}

/** A top-level item, and the module it is of. */
interface UsedItem {
  readonly item: Declaration;
  readonly module: ModuleId;
}

export class UsedCode implements UsedCodeQueries {
  readonly #program: Program;
  readonly #checks: UsedChecks;
  readonly #used = new Set<Declaration>();
  readonly #modules = new Set<ModuleId>();
  readonly #walked: WalkedEntries = new Set();
  /** The diagnostics and annotated uses found in items used, and in no item. */
  readonly #found: CheckerNote[] = [];
  /** What was found in each item not used yet. */
  readonly #beside = new Map<Declaration, CheckerNote[]>();
  readonly #mistaken = new Set<Declaration>();
  /** The functions items used run, at any depth, whose instantiations are known to end. */
  readonly #run = new Set<FunctionDeclaration>();
  readonly #mistakenText = new Map<ModuleId, ReadonlySet<Declaration | undefined>>();
  #mistakes = 0;
  /** Items whose mistake may leave a type, or what is instantiated, with no end. */
  readonly #mistakenTypes = new Set<Declaration>();
  readonly #items = new WeakMap<KeyedDeclaration | Declaration, UsedItem>();
  /** The item each segment is of: a segment is one item's, or its module's own. */
  readonly #bySegment = new WeakMap<Segment, { readonly item: Declaration | undefined }>();

  constructor(program: Program, checks: UsedChecks) {
    this.#program = program;
    this.#checks = checks;
  }

  readonly use = (...declarations: readonly (KeyedDeclaration | Declaration)[]): void => {
    let pending = declarations.map((declaration) => this.#itemOf(declaration));
    while (pending.length > 0) {
      const added = this.#useItems(pending);
      pending = this.#checkExpansion(added);
    }
  };

  /** Uses `items` and every item they name, checking each; those of the program's own used first now. */
  #useItems(items: readonly UsedItem[]): readonly Declaration[] {
    const added: Declaration[] = [];
    const pending = [...items];
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      const { item, module } = next;
      if (!this.#used.has(item)) {
        this.#used.add(item);
        if (!this.#isStd(module)) {
          this.#modules.add(module);
          this.#check(item, module);
          added.push(item);
          pending.push(...this.#namedIn(item, module));
        }
      }
    }
    return added;
  }

  readonly isMistaken = (declaration: KeyedDeclaration): boolean =>
    this.#mistakenTypes.size > 0 || this.#mistaken.has(this.#itemOf(declaration).item);

  readonly holdsMistake = (): boolean => this.#mistakes > 0;

  readonly usesModule = (module: ModuleId): boolean => this.#modules.has(module);

  readonly covers = (module: ModuleId, { start }: Span): boolean => {
    const item = this.#itemAt(module, start);
    return item === undefined || this.#used.has(item);
  };

  readonly diagnostics = () => {
    for (const module of this.#modules) {
      for (const rule of this.#checks.amongFunctions) {
        rule.get(module);
        this.#sort(rule.unwalkedNotes(module, this.#walked));
      }
    }
    return this.#placed(this.#found);
  };

  readonly diagnosticsBeside = () => this.#placed([...this.#beside.values()].flat());

  /** Checks `item`, and takes what was found in it before. */
  #check(item: Declaration, module: ModuleId): void {
    const inText = memo(this.#mistakenText, module, () => this.#mistakenTextOf(module));
    if (inText.has(item) || inText.has(undefined)) {
      this.#mistake(item);
    }
    const { items } = this.#checks;
    items.get(item, module);
    const before = this.#beside.get(item) ?? [];
    this.#beside.delete(item);
    this.#sort([...before, ...items.unwalkedNotes(item, this.#walked)]);
  }

  /**
   * Checks that instantiating what `items` run ends, before lowering instantiates any of it; the
   * items holding a call that never does, to be used, being on a cycle `items` run.
   */
  #checkExpansion(items: readonly Declaration[]): UsedItem[] {
    const { expansion } = this.#checks;
    const pending = functionsOf({ items }).filter((each) => !this.#run.has(each));
    if (pending.length === 0) {
      return [];
    }
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      if (!this.#run.has(next)) {
        this.#run.add(next);
        pending.push(...expansion.runsOf(next));
      }
    }
    return [...expansion.expandingAmong(this.#run)].map(([caller, diagnostics]) => {
      const expanding = this.#itemOf(caller);
      const { module } = expanding;
      this.#sort(diagnostics.map((diagnostic) => ({ kind: 'diagnostic', module, diagnostic })));
      this.#mistakenTypes.add(expanding.item);
      return expanding;
    });
  }

  /** Takes each of `notes` standing in what is used, running the checks among them, and keeps the rest. */
  #sort(notes: readonly CheckerNote[]): void {
    const pending = [...notes];
    for (let note = pending.pop(); note !== undefined; note = pending.pop()) {
      const item = this.#itemOfNote(note);
      if (item !== undefined && !this.#used.has(item) && !this.#isStd(note.module)) {
        memo(this.#beside, item, (): CheckerNote[] => []).push(note);
      } else if (note.kind !== 'check') {
        this.#take(note, item);
      } else if (!this.#isStd(note.module)) {
        pending.push(...this.#checks.notedChecks.run(note, this.#walked));
      }
    }
  }

  /**
   * The items of `module` its parse or its names found a mistake in, which the coordinator reports;
   * undefined among them for one in no item.
   */
  #mistakenTextOf(module: ModuleId): ReadonlySet<Declaration | undefined> {
    const { tree } = programModule(this.#program, module);
    const found = [...tree.diagnostics, ...this.#checks.checker.bindings.diagnosticsOf(module)];
    return new Set(found.filter(isError).map(({ span }) => this.#itemAt(module, span.start)));
  }

  #mistake(item: Declaration | undefined): void {
    this.#mistakes += 1;
    if (item !== undefined) {
      this.#mistaken.add(item);
      if (!valueItems.has(item.kind)) {
        this.#mistakenTypes.add(item);
      }
    }
  }

  #take(note: Exclude<CheckerNote, { kind: 'check' }>, item: Declaration | undefined): void {
    this.#found.push(note);
    if (note.kind === 'diagnostic' && isError(note.diagnostic)) {
      this.#mistake(item);
    }
  }

  /** The types, traits, aliases and constants `item`'s text names: every item but the functions. */
  #namedIn(item: Declaration, module: ModuleId): readonly UsedItem[] {
    const { bindings } = this.#checks.checker;
    const { tree } = programModule(this.#program, module);
    const named = new Set(
      nodesUnder(tree, item).flatMap((node) => {
        const entity = node.kind === 'Identifier' ? bindings.entityOf(module, node) : undefined;
        return entity === undefined || !bindings.isTopLevel(entity) ? [] : [entity];
      }),
    );
    return [...named].flatMap((entity) => {
      const node = declaringNode(entity);
      const declaring = bindings.moduleOf(entity);
      return node === undefined || declaring === undefined ? [] : [this.#holding(declaring, node)];
    });
  }

  /** The top-level item `declaration` is or stands in; a fields function's struct or enum. */
  #itemOf(declaration: KeyedDeclaration | Declaration): UsedItem {
    return memo(this.#items, declaration, () =>
      this.#holding(
        this.#checks.checker.moduleOf(declaration),
        declaration.kind === 'FunctionDeclaration' && isFieldsFunction(declaration)
          ? fieldsDeclarationOf(declaration)
          : declaration,
      ),
    );
  }

  #holding(module: ModuleId, node: SyntaxNode): UsedItem {
    const outermost = this.#checks.checker.inputs.holdersOf(module, node).at(-1);
    const item = programModule(this.#program, module).tree.root.items.find(
      (each): each is Declaration => each.kind !== 'Invalid' && each === outermost,
    );
    return { item: item ?? unreachable('A declaration stands in no top-level item.'), module };
  }

  /** The item a note stands in; none for one in no item a build uses, such as an import's. */
  #itemOfNote(note: CheckerNote): Declaration | undefined {
    const { segment } = spanOf(note);
    return memo(this.#bySegment, segment, () => {
      const { tree } = programModule(this.#program, note.module);
      return { item: this.#itemAt(note.module, spanIn(tree, spanOf(note)).start) };
    }).item;
  }

  /** The item of `module` holding `offset`: any but its imports and re-exports. */
  #itemAt(module: ModuleId, offset: number): Declaration | undefined {
    const { tree } = programModule(this.#program, module);
    return tree.root.items.find((item): item is Declaration => {
      if (item.kind === 'Invalid' || isModuleDirective(item)) {
        return false;
      }
      const { start, end } = extentIn(tree, item);
      return start <= offset && offset < end;
    });
  }

  /** Whether `module` is the std's, and none the program names a root, which is checked as its own. */
  #isStd(module: ModuleId): boolean {
    return programModule(this.#program, module).isStd && !this.#program.roots.includes(module);
  }

  /** `notes`' diagnostics as they leave the checker, by module. */
  #placed(notes: readonly CheckerNote[]) {
    return new Map(
      [...Map.groupBy(notes, (note) => note.module)].map(([module, each]) => [
        module,
        placedDiagnostics(this.#program, module, this.#checks.hints.diagnosticsIn(module, each)),
      ]),
    );
  }
}

/** The node declaring what `entity` names; none for what is no item, and for functions (the banner). */
function declaringNode(entity: Entity): SyntaxNode | undefined {
  switch (entity.kind) {
    case 'type':
      return entity.declaration;
    case 'variant':
      return entity.enum;
    case 'variable':
      return entity.name;
    default:
      return undefined;
  }
}

/** Where `note` stands. */
function spanOf(note: CheckerNote): AnchoredSpan {
  switch (note.kind) {
    case 'diagnostic':
      return note.diagnostic.span;
    case 'annotatedUse':
      return note.span;
    case 'check':
      return note.check.at;
    default: {
      const unhandled: never = note;
      return unhandled;
    }
  }
}
