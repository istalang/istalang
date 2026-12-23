/**
 * Only pairs first brought together by a declaration or re-export need checking (§6.3, §13.1), and
 * of those only ones some call may fit both of (overload-index.ts). Each trial is given every
 * overload that may take its calls: a third, more specific candidate can resolve a tie.
 */

import { introductionsOf } from '../../../../../binder/bindings.ts';
import type { Entity } from '../../../../../binder/entities/index.ts';
import type { ModuleId } from '../../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import { boundName, importedNames } from '../../../../../syntax/declarations/module-directives.ts';
import type { AnchoredSpan } from '../../../../../syntax/tree/positions.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import type { FunctionsByName } from '../../../../contexts/overload-sets.ts';
import {
  argumentDependent,
  exportedFunctions,
} from '../../../../resolution/choosing/argument-homes.ts';
import { OverloadIndex } from './overload-index.ts';

interface ClashGroup {
  readonly name: string;
  readonly span: AnchoredSpan;
  readonly trials: readonly Trial[];
}

/** Two functions some call may fit both of, and every overload that may take such a call. */
interface Trial {
  readonly pair: readonly [FunctionDeclaration, FunctionDeclaration];
  readonly overloads: readonly FunctionDeclaration[];
}

export function* clashGroups(checker: CheckerContext, module: ModuleId): Generator<ClashGroup> {
  const { topLevel, statics } = checker.overloadSetsIn(module);
  yield* declaredGroups(checker, topLevel, (item, declared) =>
    externalOverloads(checker, module, item).filter((other) => !declared.includes(other)),
  );
  for (const named of statics.values()) {
    yield* declaredGroups(checker, named, () => []);
  }
  yield* publishedGroups(checker, module);
  yield* importedGroups(checker, module);
}

function* publishedGroups(checker: CheckerContext, module: ModuleId): Generator<ClashGroup> {
  for (const [name, pub] of checker.bindings.publicationsOf(module)) {
    if (pub.entity?.kind === 'functions') {
      const all = new OverloadIndex(checker, pub.entity.overloads);
      for (const { site, added, earlier } of introductionsOf(pub)) {
        yield {
          name,
          span: site.span,
          trials: trialsOf(
            declarationsIn(added),
            [new OverloadIndex(checker, declarationsIn(earlier))],
            [all],
          ),
        };
      }
    }
  }
}

function declarationsIn(entities: readonly Entity[]): readonly FunctionDeclaration[] {
  return entities.flatMap((entity) => (entity.kind === 'functions' ? entity.overloads : []));
}

/** One group per declaration of `named`, with its earlier overloads and `external` ones. */
function* declaredGroups(
  checker: CheckerContext,
  named: FunctionsByName,
  external: (
    item: FunctionDeclaration,
    declared: readonly FunctionDeclaration[],
  ) => readonly FunctionDeclaration[],
): Generator<ClashGroup> {
  for (const [name, declared] of named) {
    const all = new OverloadIndex(checker, declared);
    const earlier = new OverloadIndex(checker);
    for (const item of declared) {
      const others = new OverloadIndex(checker, external(item, declared));
      yield {
        name,
        span: item.name.span,
        trials: trialsOf([item], [earlier, others], [all, others]),
      };
      earlier.add(item);
    }
  }
}

function externalOverloads(
  checker: CheckerContext,
  module: ModuleId,
  fn: FunctionDeclaration,
): FunctionDeclaration[] {
  const wanted = { kind: 'named', name: fn.name.text } as const;
  const prelude = checker.inputs.role('prelude');
  const visible =
    prelude === undefined || prelude === module ? [] : exportedFunctions(checker, prelude, wanted);
  return [
    ...new Set(
      [
        ...visible,
        ...argumentDependent(
          checker,
          wanted,
          checker.parametersOf(fn).map(({ type }) => type),
        ),
      ].map(({ declaration }) => declaration),
    ),
  ];
}

/** The trials of `added` with the functions of `earlier`, among the overloads of `all`. */
function trialsOf(
  added: readonly FunctionDeclaration[],
  earlier: readonly OverloadIndex[],
  all: readonly OverloadIndex[],
): readonly Trial[] {
  return added.flatMap((fn) =>
    earlier
      .flatMap((index) => index.beside(fn))
      .map((other) => ({
        pair: [fn, other] as const,
        overloads: all.flatMap((index) => index.beside(fn, other)),
      })),
  );
}

/** A named import first brings a facade's public overloads together with the prelude in this
 * module. A namespace reference uses only that facade's published set. */
function* importedGroups(checker: CheckerContext, module: ModuleId): Generator<ClashGroup> {
  const prelude = checker.inputs.role('prelude');
  if (prelude === undefined || module === prelude) {
    return;
  }
  const published = checker.bindings.exportsOf(prelude);
  const imports = checker.inputs
    .itemsOf(module)
    .flatMap((item) => (item.kind === 'ImportDeclaration' ? importedNames(item) : []));
  for (const item of imports) {
    const name = boundName(item);
    const base = published.get(name.text);
    const added = checker.bindings.entityOf(module, name);
    if (
      name.text === item.name.text &&
      base?.kind === 'functions' &&
      added?.kind === 'functions' &&
      added !== base
    ) {
      const [ofAdded, ofBase] = [new Set(added.overloads), new Set(base.overloads)];
      const all = checker.bindings.functionsNamed(module, name.text).map((f) => f.declaration);
      yield {
        name: name.text,
        span: name.span,
        trials: trialsOf(
          added.overloads.filter((fn) => !ofBase.has(fn)),
          [
            new OverloadIndex(
              checker,
              base.overloads.filter((fn) => !ofAdded.has(fn)),
            ),
          ],
          [new OverloadIndex(checker, all)],
        ),
      };
    }
  }
}
