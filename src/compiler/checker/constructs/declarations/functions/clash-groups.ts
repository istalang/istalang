/**
 * Only pairs first brought together by a declaration or re-export need checking (§6.3, §13.1).
 * Give each trial the complete public set: a third, more specific candidate can resolve a tie.
 */

import { introductionsOf } from '../../../../binder/bindings.ts';
import type { Entity } from '../../../../binder/entities/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { boundName, importedNames } from '../../../../syntax/declarations/module-directives.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';

import type { CheckerContext } from '../../../contexts/context.ts';
import type { FunctionsByName } from '../../../contexts/overload-sets.ts';
import {
  argumentDependent,
  exportedFunctions,
} from '../../../resolution/choosing/argument-homes.ts';
import { shownParametersOf } from '../../../surface/declared/parameters.ts';

interface ClashGroup {
  readonly name: string;
  readonly span: AnchoredSpan;
  readonly pairs: readonly (readonly [FunctionDeclaration, FunctionDeclaration])[];
  readonly all: readonly FunctionDeclaration[];
}

export function* clashGroups(checker: CheckerContext, module: ModuleId): Generator<ClashGroup> {
  const { topLevel, statics } = checker.overloadSetsIn(module);
  yield* declaredGroups(topLevel, (item, declared) =>
    externalOverloads(checker, module, item).filter((other) => !declared.includes(other)),
  );
  for (const named of statics.values()) {
    yield* declaredGroups(named, () => []);
  }
  yield* publishedGroups(checker, module);
  yield* importedGroups(checker, module);
}

function* publishedGroups(checker: CheckerContext, module: ModuleId): Generator<ClashGroup> {
  for (const [name, pub] of checker.bindings.publicationsOf(module)) {
    if (pub.entity?.kind === 'functions') {
      for (const { site, added, earlier } of introductionsOf(pub)) {
        yield {
          name,
          span: site.span,
          pairs: between(declarationsIn(added), declarationsIn(earlier)),
          all: pub.entity.overloads,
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
  named: FunctionsByName,
  external: (
    item: FunctionDeclaration,
    declared: readonly FunctionDeclaration[],
  ) => readonly FunctionDeclaration[],
): Generator<ClashGroup> {
  for (const [name, declared] of named) {
    for (const [index, item] of declared.entries()) {
      const others = external(item, declared);
      yield {
        name,
        span: item.name.span,
        pairs: [...declared.slice(0, index), ...others].map((other) => [item, other] as const),
        all: [...declared, ...others],
      };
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
          shownParametersOf(checker, fn).map(({ type }) => type),
        ),
      ].map(({ declaration }) => declaration),
    ),
  ];
}

function between(added: readonly FunctionDeclaration[], earlier: readonly FunctionDeclaration[]) {
  return added.flatMap((fn) => earlier.map((other) => [fn, other] as const));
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
      const pairs = between(
        added.overloads.filter((fn) => !base.overloads.includes(fn)),
        base.overloads.filter((fn) => !added.overloads.includes(fn)),
      );
      yield {
        name: name.text,
        span: name.span,
        pairs,
        all: checker.bindings.functionsNamed(module, name.text).map((f) => f.declaration),
      };
    }
  }
}
