/**
 * The program's one index of the names denoting each declaration, against the binder's own
 * resolution of the corpus and against single programs.
 */

import { describe, expect, it } from 'vitest';
import { conformanceDirectory } from '../../../../test/conformance/harness/tree.ts';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import type { Entity } from '../../../compiler/binder/entities/index.ts';
import { entityInBody } from '../../../compiler/checker/surface/body/chosen-names.ts';
import { checkerOf } from '../../../compiler/compile.ts';
import type { Program } from '../../../compiler/program/program.ts';
import { isWrittenName } from '../../../compiler/syntax/tree/node.ts';
import { nodesUnder } from '../../../compiler/syntax/tree/traversal.ts';
import { loadProject } from '../../../project/project.ts';
import { findProjectSources } from '../../../project/sources.ts';
import { testSideRunner } from '../../../runtime/host/side-program.test-kit.ts';
import { isSamePlace, type NamePlace, nameAt, spanOfUse, spelledName } from './declarations.ts';
import { isAliasUse, navigable, placeOf } from './navigation.test-kit.ts';
import { namesDenoting, referencesAt } from './references.ts';

describe('the references of a declaration', () => {
  it("are a loop's label and the exits naming that loop, not another's of that name (§11.1)", () => {
    const { program, named } = navigable({
      main: 'fn f(xs: Array<Int>):\n  outer: for x in xs:\n    for y in xs:\n      if y > x: continue outer\n      break outer\n  outer: while true:\n    break outer\n',
    });
    const placesAt = (use: NamePlace) =>
      referencesAt(program, use.module, spanOfUse(program, use).start).map((each) =>
        placeOf(program, each),
      );
    const first = [0, 1, 2].map((nth) => placeOf(program, named('main', 'outer', nth)));
    expect(new Set(placesAt(named('main', 'outer', 1)))).toEqual(new Set(first));
    expect(new Set(placesAt(named('main', 'outer', 4)))).toEqual(
      new Set([3, 4].map((nth) => placeOf(program, named('main', 'outer', nth)))),
    );
  });

  it('are every name of a field: declared, read, named in a literal, a pattern or a target, in any module', () => {
    const { program, named } = navigable({
      main: "from '/pkg/lib' import Pair\nfn f(p: Pair) -> Int:\n  let q = Pair{first: p.first, second: 2}\n  q.first = 3\n  match q:\n    case Pair{first == 1}: 1\n    case _: 0\n",
      lib: 'struct Pair:\n  first: Int\n  second: Int\n',
    });
    const declaring = named('lib', 'first');
    const expected = [declaring, ...[0, 1, 2, 3].map((nth) => named('main', 'first', nth))];
    for (const use of expected) {
      const found = referencesAt(program, use.module, spanOfUse(program, use).start);
      expect(new Set(found.map((each) => placeOf(program, each)))).toEqual(
        new Set(expected.map((each) => placeOf(program, each))),
      );
      expect(found).toHaveLength(expected.length);
    }
  });

  it("are an alias's own and its uses, apart from the export's", () => {
    const { program, named } = navigable({
      main: "from '/pkg/lib' import tally as count, tally\nfn main() -> Int: count(1) + tally(2)\n",
      lib: 'fn tally(x: Int) -> Int: x\n',
    });
    const placesAt = (use: NamePlace) =>
      referencesAt(program, use.module, spanOfUse(program, use).start).map((each) =>
        placeOf(program, each),
      );
    const alias = [named('main', 'count'), named('main', 'count', 1)].map((each) =>
      placeOf(program, each),
    );
    const exported = [
      named('lib', 'tally'),
      ...[0, 1, 2].map((nth) => named('main', 'tally', nth)),
    ].map((each) => placeOf(program, each));
    expect(new Set(placesAt(named('main', 'count', 1)))).toEqual(new Set(alias));
    expect(new Set(placesAt(named('lib', 'tally')))).toEqual(new Set(exported));
  });

  it("are a method's declaration and its calls", () => {
    const { program, named } = navigable({
      main: 'struct Box:\n  value: Int\nfn get(self: Box) -> Int: self.value\nfn f(b: Box) -> Int: b.get() + get(b)\n',
    });
    const found = referencesAt(
      program,
      named('main', 'get').module,
      spanOfUse(program, named('main', 'get')).start,
    );
    expect(found.map((each) => placeOf(program, each))).toEqual(
      [0, 1, 2].map((nth) => placeOf(program, named('main', 'get', nth))),
    );
  });

  it("leave out the names an unmarked async head's implicit mark is given, which no text spells (§9.2)", () => {
    const { program, named } = navigable({
      main: 'async fn pause() -> Int: 1\nK async fn wait<K in Persistence>() -> Int: 1\n',
    });
    // The first is the bound the parser gives `pause`'s implicit mark.
    const written = named('main', 'Persistence', 1);
    const found = referencesAt(program, written.module, spanOfUse(program, written).start);
    const inMain = found.filter((each) => each.module === written.module);
    expect(inMain.map((each) => placeOf(program, each))).toEqual([placeOf(program, written)]);
  });

  it('say which name declares it', () => {
    const { program, named } = navigable({ main: 'fn f(x: Int) -> Int: x + x\n' });
    const use = named('main', 'x', 2);
    const found = referencesAt(program, use.module, spanOfUse(program, use).start);
    expect(found.filter(({ declares }) => declares).map((each) => placeOf(program, each))).toEqual([
      placeOf(program, named('main', 'x')),
    ]);
    expect(found).toHaveLength(3);
  });
});

/**
 * Every written name of `program`, by the entity it denotes as binding and checking chose it: checking
 * chooses what binding leaves open, such as `it` in a block (`entityInBody`).
 */
function namesByEntity(program: Program): ReadonlyMap<Entity | undefined, readonly NamePlace[]> {
  const checker = checkerOf(program);
  const names = [...program.modules].flatMap(([module, { tree }]) =>
    nodesUnder(tree, tree.root).flatMap((name) =>
      name.kind === 'Identifier' && isWrittenName(name) ? [{ module, name }] : [],
    ),
  );
  return Map.groupBy(names, ({ module, name }) =>
    entityInBody({ checker, module, body: checker.lookup.bodyHolding(module, name) }, name),
  );
}

/**
 * The names resolved to what `name` of `module` declares, by place, that neither the names
 * denoting it nor those denoting an alias of it hold; none where `name` declares no entity.
 */
function missedUses(
  program: Program,
  byEntity: ReadonlyMap<Entity | undefined, readonly NamePlace[]>,
  { module, name }: NamePlace,
): readonly string[] {
  const declaring = nameAt(
    program,
    module,
    spanOfUse(program, { module, name }).start,
  )?.declarations.find(({ at }) => isSamePlace(at, { module, name }));
  if (declaring === undefined || !('entity' in declaring.declared)) {
    return [];
  }
  const found = namesDenoting(program, declaring.at);
  const isFound = (use: NamePlace) =>
    found.some((each) => isSamePlace(each, use)) || isAliasUse(program, declaring.at, use);
  return (byEntity.get(declaring.declared.entity) ?? [])
    .filter((use) => !isFound(use))
    .map((use) => `${use.module}:${spanOfUse(program, use).start} ${spelledName(use.name)}`);
}

describe('the names denoting a declaration across the corpus', () => {
  it("include every use the binder resolves to the declaration's entity", {
    timeout: longTestTimeout,
  }, () => {
    const { program } = loadProject(
      conformanceDirectory,
      findProjectSources(conformanceDirectory),
      { sideRunner: testSideRunner },
    );
    const byEntity = namesByEntity(program);
    const missed = [...byEntity.values()]
      .flat()
      .flatMap((place) => missedUses(program, byEntity, place));
    expect(missed).toEqual([]);
  });
});
