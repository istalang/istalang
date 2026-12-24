/**
 * A program checked by what it uses, as a build checks one (§17.3): no module whole, but each
 * top-level item once the build uses it, by the rules a whole check holds it to
 * (module-checks.ts). A mistake in code the build never uses is `ista check`'s and the
 * editor's to report.
 *
 * - **What is used is lowering's to say**: only lowering knows every function a build's starts
 *   reach, the witnesses its instances choose among them, so it names each declaration as it first
 *   asks for its entry. An item then uses every type, trait, alias and constant it names itself,
 *   which lowering meets only as laid out. Rejected: following the calls checked bodies make, which
 *   misses what only an instance decides, such as a codec's.
 * - **What a constant's call ran is used with the constant**: it ran as the program was built, and
 *   lowering the program meets only the value. The checker notes it (`constantRun`).
 * - **A mistake deciding which code is used is one in used code**
 *   (unread-choices.ts).
 * - **A diagnostic is reported where its item is used.** Checking one item reads others no further
 *   than it needs: an overload's signature, the body an inferred result comes from. What that finds
 *   is kept by the item it stands in, and reported only once that item is used too. Checks noted
 *   there wait alike.
 * - **Endless instantiation is judged over every function run so far**, before lowering makes an
 *   instance: following one never ends (expansion/functions.ts).
 * - **A check uses a dependency's code by what may run** (`useReachable`), lowering nothing: what
 *   used items call, every function they name, any over a type used that a member's name may mean, and
 *   every one a trait could call on such a type, as a disposal, a conversion to `any` or a codec does. What
 *   it can't tell unused counts as used, a type the language or the std gives among it: it may
 *   report a mistake a build wouldn't meet, never pass one it would.
 * - **The std's items are never checked by rule**, as no compile checks the std whole; what checking
 *   the program's own items finds there is reported, whichever item it stands in.
 * - Every note is read once, over one set of walked entries, so checking item by item costs what
 *   checking a module at once does.
 */

import { isError } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import type { WalkedEntries } from '../../../../../foundation/structures/memo/entries/notes.ts';
import { memo } from '../../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Span } from '../../../../../foundation/text/span.ts';
import type { Entity } from '../../../../binder/entities/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import { programModule } from '../../../../program/modules.ts';
import type { Program } from '../../../../program/program.ts';
import {
  fieldsDeclarationOf,
  functionsOf,
  isFieldsFunction,
} from '../../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Declaration } from '../../../../syntax/declarations/index.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import { type AnchoredSpan, type Segment, spanIn } from '../../../../syntax/tree/positions.ts';
import { nodesUnder } from '../../../../syntax/tree/traversal.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import type { Hints } from '../../../rules/annotations/hints/index.ts';
import type { KeyedDeclaration } from '../../../surface/durable-keys.ts';
import type { UsedCode as UsedCodeQueries } from '../../../surface/used-code.ts';
import type { Expansion } from '../expansion/functions.ts';
import type { NotedChecks } from '../noted-checks/index.ts';
import { declaredItemsIn } from './declared-items.ts';
import {
  isMistakenText,
  itemAt,
  itemHolding,
  type TextMistake,
  textMistakesIn,
} from './mistaken-text.ts';
import { placedDiagnostics } from './placed-diagnostics.ts';
import { UnreadChoices } from './unread-choices.ts';

/** The items declaring a value: a mistake in any other may leave a type with no end. */
const valueItems: ReadonlySet<Declaration['kind']> = new Set([
  'FunctionDeclaration',
  'VariableDeclaration',
  'ExternConstantDeclaration',
  'ContextConstantDeclaration',
]);

/** What checking by use runs and reads of the checker. */
interface UsedChecks {
  readonly checker: Pick<
    CheckerContext,
    'moduleOf' | 'inputs' | 'bindings' | 'annotations' | 'parametersOf' | 'resultOf'
  >;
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
  /** The functions items used name, which a build uses only where lowering asks for them. */
  readonly #functionsNamed = new Set<FunctionDeclaration>();
  /** The names items used give members, any of which may be a function's. */
  readonly #membersNamed = new Set<string>();
  readonly #textMistakes = new Map<ModuleId, readonly TextMistake[]>();
  /** The modules whose items are checked as they are used: all but the std's. */
  readonly #byUse: readonly ModuleId[];
  readonly #choices: UnreadChoices;
  /** What the constants used ran, to be used with them. */
  #constantsRan: UsedItem[] = [];
  #mistakes = 0;
  /** Items whose mistake may leave a type, or what is instantiated, with no end. */
  readonly #mistakenTypes = new Set<Declaration>();
  readonly #items = new WeakMap<KeyedDeclaration | Declaration, UsedItem>();
  /** The item each segment is of: a segment is one item's, or its module's own. */
  readonly #bySegment = new WeakMap<Segment, { readonly item: Declaration | undefined }>();

  constructor(program: Program, checks: UsedChecks) {
    this.#program = program;
    this.#checks = checks;
    const modules = [...program.modules.keys()];
    this.#byUse = modules.filter((module) => !this.#isStd(module));
    this.#choices = new UnreadChoices(checks.checker, modules, this.#byUse);
  }

  readonly use = (...declarations: readonly (KeyedDeclaration | Declaration)[]): void => {
    this.#useWhole(declarations.map((declaration) => this.#itemOf(declaration)));
  };

  readonly useReachable = (...declarations: readonly Declaration[]): void => {
    const declared = declaredItemsIn(this.#checks.checker, this.#byUse);
    // A type the language or the std gives may be used with no item naming it.
    const mayBeUsed = (type: SyntaxNode | undefined) =>
      type === undefined || this.#isUsed(type) || !declared.holds(type);
    let pending: readonly (KeyedDeclaration | Declaration)[] = declarations;
    while (pending.length > 0) {
      this.use(...pending);
      const witnesses = this.#choices.witnessesOver(mayBeUsed);
      const members = [...this.#membersNamed]
        .flatMap(declared.functionsNamed)
        .filter((each) => this.#choices.isOver(this.#itemOf(each).module, each, mayBeUsed));
      pending = [...this.#run, ...this.#functionsNamed, ...members, ...witnesses].filter(
        (each) => !this.#used.has(this.#itemOf(each).item),
      );
    }
  };

  /** Uses `items`, and everything using them uses in turn. */
  #useWhole(items: readonly UsedItem[]): void {
    let pending = items;
    while (pending.length > 0) {
      const expanding = this.#checkExpansion(this.#useItems(pending));
      pending = [...expanding, ...this.#constantsRan];
      this.#constantsRan = [];
    }
  }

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

  readonly covers = (module: ModuleId, { start }: Span): boolean => {
    const item = itemAt(programModule(this.#program, module).tree, start);
    return item === undefined || this.#used.has(item);
  };

  readonly diagnostics = () => {
    for (
      let passed = this.#choices.passedOver(this.#isUsed);
      passed.length > 0;
      passed = this.#choices.passedOver(this.#isUsed)
    ) {
      this.#useWhole(passed);
    }
    for (const module of this.#modules) {
      for (const rule of this.#checks.amongFunctions) {
        rule.get(module);
        this.#sort(rule.unwalkedNotes(module, this.#walked));
      }
    }
    return this.#placed(this.#found);
  };

  readonly #isUsed = (node: SyntaxNode): boolean =>
    (this.#used as ReadonlySet<SyntaxNode>).has(node);

  readonly diagnosticsBeside = () => this.#placed([...this.#beside.values()].flat());

  /** Checks `item`, and takes what was found in it before. */
  #check(item: Declaration, module: ModuleId): void {
    const { checker } = this.#checks;
    if (
      isMistakenText(
        memo(this.#textMistakes, module, () => textMistakesIn(checker, module)),
        item,
      )
    ) {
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
      } else if (note.kind === 'constantRun') {
        this.#constantsRan.push(note.ran);
      } else if (note.kind !== 'check') {
        this.#take(note, item);
      } else if (!this.#isStd(note.module)) {
        pending.push(...this.#checks.notedChecks.run(note, this.#walked));
      }
    }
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

  #take(
    note: Exclude<CheckerNote, { kind: 'check' | 'constantRun' }>,
    item: Declaration | undefined,
  ): void {
    this.#found.push(note);
    if (note.kind === 'diagnostic' && isError(note.diagnostic)) {
      this.#mistake(item);
    }
  }

  /**
   * The types, traits, aliases and constants `item`'s text names, every item but the functions; and
   * those a mistake keeps one of its names from giving (unread-choices.ts).
   */
  #namedIn(item: Declaration, module: ModuleId): readonly UsedItem[] {
    const { bindings } = this.#checks.checker;
    const { tree } = programModule(this.#program, module);
    const named = new Map<Entity, string>();
    const members = new Set<string>();
    for (const node of nodesUnder(tree, item)) {
      const entity = node.kind === 'Identifier' ? bindings.entityOf(module, node) : undefined;
      if (node.kind === 'Identifier' && entity === undefined) {
        members.add(node.text);
      } else if (
        node.kind === 'Identifier' &&
        entity !== undefined &&
        bindings.isTopLevel(entity)
      ) {
        named.set(entity, node.text);
      }
    }
    for (const each of [...named.keys()].flatMap(overloadsOf)) {
      this.#functionsNamed.add(each);
    }
    for (const each of members) {
      this.#membersNamed.add(each);
    }
    // A member's name may be a function's, called as a method.
    const called = [...members].flatMap((name) =>
      this.#choices
        .redeclaring(module, name)
        .filter(({ kind }) => kind === 'FunctionDeclaration')
        .map((each) => ({ item: each, module })),
    );
    const declared = [...named].flatMap(([entity, name]) => {
      const node = declaringNode(entity);
      const declaring = bindings.moduleOf(entity);
      const redeclaring = [module, ...(declaring === undefined ? [] : [declaring])].flatMap((at) =>
        this.#choices.redeclaring(at, name).map((each) => ({ item: each, module: at })),
      );
      const aliases = this.#choices.aliasesIn(entity).map((each) => this.#itemOf(each));
      return [
        ...(node === undefined || declaring === undefined ? [] : [this.#holding(declaring, node)]),
        ...redeclaring,
        ...aliases,
      ];
    });
    return [...declared, ...called];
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
    const item = itemHolding(this.#checks.checker, module, node);
    return { item: item ?? unreachable('A declaration stands in no top-level item.'), module };
  }

  /** The item a note stands in; none for one in no item a build uses, such as an import's. */
  #itemOfNote(note: CheckerNote): Declaration | undefined {
    const { segment } = spanOf(note);
    return memo(this.#bySegment, segment, () => {
      const { tree } = programModule(this.#program, note.module);
      return { item: itemAt(tree, spanIn(tree, spanOf(note)).start) };
    }).item;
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

/** The functions `entity` names. */
function overloadsOf(entity: Entity): readonly FunctionDeclaration[] {
  return entity.kind === 'functions' ? entity.overloads : [];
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
    case 'constantRun':
      return note.at;
    case 'check':
      return note.check.at;
    default: {
      const unhandled: never = note;
      return unhandled;
    }
  }
}
