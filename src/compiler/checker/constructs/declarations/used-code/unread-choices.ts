/**
 * The items a mistake keeps used code from choosing (§17.3): where an error leaves out what a name
 * or a witness would otherwise give, the program would silently do something else, so the item
 * holding it counts as used, and its mistake is reported.
 *
 * - **A name declared again**, or declared beside an import of it: what the name gives is one of
 *   several, picked by order, wherever the others stand.
 * - **An alias** (`@AliasFor`): a call resolves through it to its target, which alone is lowered.
 * - **A witness with an error in its signature**: conformance passes it over for a derived one or
 *   none. Which requirement a type's instance is asked for only a finished signature would say, so
 *   any function named as a trait requires, over a type used, counts.
 *
 * What starts a host may start is asked alike (lowering's starts/unread-starts.ts).
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { Entity } from '../../../../binder/entities/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Declaration } from '../../../../syntax/declarations/index.ts';
import { targetNames } from '../../../../syntax/patterns/readings.ts';
import type { SyntaxNode, SyntaxTree } from '../../../../syntax/tree/index.ts';
import { spanIn } from '../../../../syntax/tree/positions.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { mentionsError } from '../../../types/parts/type-parts.ts';
import type { Type } from '../../../types/type/index.ts';
import { textMistakesIn } from './mistaken-text.ts';

type Reading = Pick<
  CheckerContext,
  'inputs' | 'bindings' | 'annotations' | 'parametersOf' | 'resultOf'
>;

/** A function that may be a witness, and its module. */
interface NamedWitness {
  readonly item: FunctionDeclaration;
  readonly module: ModuleId;
}

/** Whether a type is used, given what declares it, if anything does. */
type IsTypeUsed = (declaration: SyntaxNode | undefined) => boolean;

export class UnreadChoices {
  readonly #checker: Reading;
  readonly #witnesses: () => readonly NamedWitness[];
  readonly #redeclared = new Map<ModuleId, ReadonlyMap<string, readonly Declaration[]>>();

  /** Over the program's `modules`, any but those of `own` never a source of mistaken witnesses. */
  constructor(checker: Reading, modules: readonly ModuleId[], own: readonly ModuleId[]) {
    this.#checker = checker;
    let witnesses: readonly NamedWitness[] | undefined;
    this.#witnesses = () => {
      witnesses ??= this.#namedAsRequired(modules, own);
      return witnesses;
    };
  }

  /** The items of `module` declaring `name` where another declaration or an import has it too. */
  redeclaring(module: ModuleId, name: string): readonly Declaration[] {
    return memo(this.#redeclared, module, () => this.#redeclaredIn(module)).get(name) ?? [];
  }

  /** The aliases among the functions `entity` names. */
  aliasesIn(entity: Entity): readonly FunctionDeclaration[] {
    return entity.kind === 'functions'
      ? entity.overloads.filter(
          (each) =>
            each.annotations !== undefined && this.#checker.annotations.aliasOf(each) !== undefined,
        )
      : [];
  }

  /** The functions a trait may call on a type `isUsed` holds, given what declares it, if anything. */
  witnessesOver(isUsed: IsTypeUsed): readonly FunctionDeclaration[] {
    return this.#witnesses().flatMap(({ item, module }) =>
      this.isOver(module, item, isUsed) ? [item] : [],
    );
  }

  /** The witnesses of the types `isUsed` holds that a mistake in their signature passes over. */
  passedOver(isUsed: (node: SyntaxNode) => boolean): readonly NamedWitness[] {
    return this.#witnesses().filter(
      ({ item, module }) =>
        !isUsed(item) &&
        this.isOver(module, item, (node) => node !== undefined && isUsed(node)) &&
        this.#hasMistakenHead(module, item),
    );
  }

  #redeclaredIn(module: ModuleId): ReadonlyMap<string, readonly Declaration[]> {
    const tree = this.#checker.inputs.treeOf(module);
    const mistaken = textMistakesIn(this.#checker, module).flatMap(({ item, start }) =>
      item === undefined
        ? []
        : namesOf(item)
            .filter((name) => spanIn(tree, name.span).start === start)
            .map((name) => ({ name: name.text, item })),
    );
    return new Map(
      [...Map.groupBy(mistaken, ({ name }) => name)].map(([name, each]) => [
        name,
        each.map(({ item }) => item),
      ]),
    );
  }

  #namedAsRequired(
    modules: readonly ModuleId[],
    own: readonly ModuleId[],
  ): readonly NamedWitness[] {
    const { inputs } = this.#checker;
    const required = new Set(
      modules
        .flatMap((module) => inputs.itemsOf(module))
        .flatMap((item) => (item.kind === 'TraitDeclaration' ? item.members : []))
        .flatMap((member) => (member.kind === 'FunctionDeclaration' ? [member.name.text] : [])),
    );
    return own.flatMap((module) =>
      inputs
        .itemsOf(module)
        .flatMap((item) =>
          item.kind === 'FunctionDeclaration' && required.has(item.name.text)
            ? [{ item, module }]
            : [],
        ),
    );
  }

  /**
   * Whether `item` is a method or a static function of a type `isUsed` holds, whatever name its
   * `self` is written by, or a method of any type its type parameter may be.
   */
  isOver(module: ModuleId, item: FunctionDeclaration, isUsed: IsTypeUsed): boolean {
    const owner =
      item.owner === undefined ? undefined : this.#checker.bindings.entityOf(module, item.owner);
    if (owner?.kind === 'type' && owner.declaration !== undefined && isUsed(owner.declaration)) {
      return true;
    }
    const [self] = this.#checker.parametersOf(item);
    const over = self === undefined ? [] : membersOf(self.type);
    return over.some(
      (type) =>
        type.kind === 'parameter' ||
        isUsed(type.kind === 'nominal' ? type.entity.declaration : undefined),
    );
  }

  /** Whether an error stands in what `item` declares before its body, or in what that names. */
  #hasMistakenHead(module: ModuleId, item: FunctionDeclaration): boolean {
    const tree = this.#checker.inputs.treeOf(module);
    return (
      textMistakesIn(this.#checker, module).some(
        (each) => each.item === item && each.start < headEnd(tree, item),
      ) ||
      this.#checker.parametersOf(item).some(({ type }) => mentionsError(type)) ||
      (item.returnType !== undefined && mentionsError(this.#checker.resultOf(item)))
    );
  }
}

/** The types a value of `type` may be of: a union's members, or itself. */
function membersOf(type: Type): readonly Type[] {
  return type.kind === 'union' ? type.members : [type];
}

/** Where `item`'s head ends: a function's own span covers no body. */
function headEnd(tree: SyntaxTree, item: FunctionDeclaration): number {
  return spanIn(tree, item.span).end;
}

/** The names `item` declares at its module's top level. */
function namesOf(item: Declaration) {
  switch (item.kind) {
    case 'ImportDeclaration':
    case 'ExportDeclaration':
      return [];
    case 'VariableDeclaration':
      return item.targets.flatMap(targetNames);
    default:
      return [item.name];
  }
}
