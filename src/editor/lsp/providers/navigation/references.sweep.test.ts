/**
 * The references of every declaration over the corpus and std modules, through the protocol: the
 * names going to a definition lands on it, the declaration itself included or left out, but those
 * spelled as a renaming import's or re-export's alias: they reach the export's definition, yet are
 * the alias's own references (§13.1, navigation/declarations.ts).
 *
 * Requests go one document at a time: the client's writer queues every request not sent yet, at a
 * cost growing with the queue, so asking for every name at once spends more on queueing than on
 * answering.
 */

import { describe, expect, it } from 'vitest';
import type { Location } from 'vscode-languageserver/node';
import { slowTestTimeout } from '../../../../../test/timeouts.ts';
import type { StringLiteral } from '../../../../compiler/syntax/expressions/literals/literals.ts';
import type { SyntaxTree } from '../../../../compiler/syntax/tree/index.ts';
import type { Identifier } from '../../../../compiler/syntax/tree/node.ts';
import { spanIn } from '../../../../compiler/syntax/tree/positions.ts';
import { nodesUnder } from '../../../../compiler/syntax/tree/traversal.ts';
import { addToGroup } from '../../../../foundation/structures/groups.ts';
import { spelledName } from '../../../language-service/navigation/declarations.ts';
import {
  corpusDocuments,
  type OpenDocument,
  sharedCorpusClient,
} from '../../corpus-client.test-kit.ts';
import {
  definitionsAt,
  namesOf,
  placeOf,
  positionOf,
  referencesAt,
} from './navigation.test-kit.ts';

const client = sharedCorpusClient();

/** Where `name` stands in the document `uri` holding `tree`. */
function locationOf(uri: string, tree: SyntaxTree, name: Identifier | StringLiteral): Location {
  const { start, end } = spanIn(tree, name.span);
  return {
    uri,
    range: { start: positionOf(tree.source, start), end: positionOf(tree.source, end) },
  };
}

/** Each name of `document` with the declarations going to its definition lands on. */
async function landingsIn({ uri, tree }: OpenDocument) {
  const landings = await Promise.all(
    namesOf(tree).map(async (name) => {
      const location = locationOf(uri, tree, name);
      const declarations = await definitionsAt(client(), uri, location.range.start);
      return declarations.map((declaration) => ({
        declaration,
        use: { location, spelled: spelledName(name) },
      }));
    }),
  );
  return landings.flat();
}

/**
 * Every name of every document, by the place of each declaration going to its definition lands on.
 */
async function namesByDeclaration(): Promise<ReadonlyMap<string, readonly Use[]>> {
  const byDeclaration = new Map<string, Use[]>();
  for (const document of corpusDocuments) {
    for (const { declaration, use } of await landingsIn(document)) {
      addToGroup(byDeclaration, placeOf(declaration), use);
    }
  }
  return byDeclaration;
}

/** A name, where it stands, and what it spells. */
interface Use {
  readonly location: Location;
  readonly spelled: string;
}

/**
 * What a renaming import or re-export spells its alias (`import Point as P`, `export pick as
 * choose`), in any corpus document: the names spelled so reach the export's definition through the
 * alias, whose own references they are (§13.1).
 */
const aliasSpellings: ReadonlySet<string> = new Set(
  corpusDocuments.flatMap(({ tree }) =>
    nodesUnder(tree, tree.root).flatMap((node) =>
      node.kind === 'ImportedName' && node.alias !== undefined ? [node.alias.text] : [],
    ),
  ),
);

/**
 * The places of `uses`, names whose definition is the declaration spelled `spelled`, that are its
 * references: all but those spelled as a renaming alias, the alias's own.
 */
function referencesAmong(uses: readonly Use[], spelled: string): readonly string[] {
  return uses
    .filter((use) => use.spelled === spelled || !aliasSpellings.has(use.spelled))
    .map(({ location }) => placeOf(location));
}

/** Whether `places` holds each of `expected` once, and nothing else. */
function isSetOf(places: readonly string[], expected: ReadonlySet<string>): boolean {
  return places.length === expected.size && places.every((place) => expected.has(place));
}

/** The declarations of `document` whose references aren't the names `byDeclaration` gives them. */
async function mismatchesIn(
  { uri, tree }: OpenDocument,
  byDeclaration: ReadonlyMap<string, readonly Use[]>,
): Promise<readonly string[]> {
  const wrong = await Promise.all(
    namesOf(tree).map(async (name) => {
      const location = locationOf(uri, tree, name);
      const declaration = placeOf(location);
      const landing = byDeclaration.get(declaration);
      if (landing === undefined) {
        return [];
      }
      const names = referencesAmong(landing, spelledName(name));
      const all = (await referencesAt(client(), location, true)).map(placeOf);
      const uses = (await referencesAt(client(), location, false)).map(placeOf);
      const expected = new Set(names);
      const expectedUses = new Set(names.filter((each) => each !== declaration));
      return isSetOf(all, expected) && isSetOf(uses, expectedUses) ? [] : [declaration];
    }),
  );
  return wrong.flat();
}

describe('the references of a declaration', () => {
  it('are the names whose definition is it, in every module', {
    timeout: slowTestTimeout,
  }, async () => {
    const byDeclaration = await namesByDeclaration();
    const mismatched: string[] = [];
    for (const document of corpusDocuments) {
      // biome-ignore lint/performance/noAwaitInLoops: one document's requests at a time (the banner).
      mismatched.push(...(await mismatchesIn(document, byDeclaration)));
    }
    expect(mismatched).toEqual([]);
  });
});
