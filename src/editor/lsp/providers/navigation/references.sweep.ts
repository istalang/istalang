/**
 * The references of every declaration over the corpus and std modules, through the protocol: the
 * names going to a definition lands on it, the declaration itself included or left out, but those
 * reaching it through a renaming import's or re-export's alias: they reach the export's definition,
 * yet are the alias's own references (§13.1, navigation/declarations.ts). Where going to a
 * definition lands is read of the program (`nameAt`), which the definition sweep holds the server's
 * answers to, so a slice asks the server only for its own documents' references.
 *
 * Requests go one document at a time: the client's writer queues every request not sent yet, at a
 * cost growing with the queue, so asking for every name at once spends more on queueing than on
 * answering.
 */

import { describe, expect, it } from 'vitest';
import type { Location } from 'vscode-languageserver/node';
import type { StringLiteral } from '../../../../compiler/syntax/expressions/literals/literals.ts';
import type { SyntaxTree } from '../../../../compiler/syntax/tree/index.ts';
import type { Identifier } from '../../../../compiler/syntax/tree/node.ts';
import { spanIn } from '../../../../compiler/syntax/tree/positions.ts';
import { addToGroup } from '../../../../foundation/structures/collections/groups.ts';
import { lineMapOf } from '../../../../foundation/text/line-map.ts';
import { type NamePlace, nameAt } from '../../../language-service/navigation/declarations.ts';
import { isAliasUse } from '../../../language-service/navigation/navigation.test-kit.ts';
import {
  type CorpusSweep,
  corpusDocuments,
  corpusDocumentsOf,
  corpusProgram,
  type OpenDocument,
} from '../../corpus-client.test-kit.ts';
import { locationOf } from '../../locations.ts';
import type { TestClient } from '../../server.test-kit.ts';
import { namesOf, placeOf, positionOf, referencesAt } from './navigation.test-kit.ts';

/** Where `name` stands in the document `uri` holding `tree`. */
function locationIn(uri: string, tree: SyntaxTree, name: Identifier | StringLiteral): Location {
  const { start, end } = spanIn(tree, name.span);
  return {
    uri,
    range: { start: positionOf(tree.source, start), end: positionOf(tree.source, end) },
  };
}

/** Each name of `document` with the declarations going to its definition lands on. */
function landingsIn({ uri, tree }: OpenDocument) {
  const module = corpusDocumentsOf.moduleOf(uri);
  return namesOf(tree).flatMap((name) => {
    const location = locationIn(uri, tree, name);
    return (nameAt(corpusProgram, module, spanIn(tree, name.span).start)?.declarations ?? []).map(
      ({ at }) => ({
        declaration: placeOf(locationOf(corpusDocumentsOf, corpusProgram, at.module, at.name.span)),
        use: { location },
      }),
    );
  });
}

/**
 * Every name of every document, by the place of each declaration going to its definition lands on.
 */
const namesByDeclaration: ReadonlyMap<string, readonly Use[]> = (() => {
  const byDeclaration = new Map<string, Use[]>();
  for (const document of corpusDocuments) {
    for (const { declaration, use } of landingsIn(document)) {
      addToGroup(byDeclaration, declaration, use);
    }
  }
  return byDeclaration;
})();

/** A name, where it stands. */
interface Use {
  readonly location: Location;
}

/** The name of the corpus program standing where `location` starts. */
function programPlaceOf({ uri, range }: Location): NamePlace | undefined {
  const module = corpusDocumentsOf.moduleOf(uri);
  const tree = corpusProgram.modules.get(module)?.tree;
  const offset =
    tree &&
    lineMapOf(tree.source).offsetAt({ line: range.start.line, column: range.start.character });
  const name = offset === undefined ? undefined : nameAt(corpusProgram, module, offset)?.name;
  return name && { module, name };
}

/**
 * The places of `uses`, names whose definition is the declaration at `declaration`, that are its
 * references: all but those reaching it through a renaming alias, the alias's own (§13.1).
 */
function referencesAmong(uses: readonly Use[], declaration: Location): readonly string[] {
  const declaring = programPlaceOf(declaration);
  return uses
    .filter(({ location }) => {
      const use = programPlaceOf(location);
      return (
        declaring === undefined || use === undefined || !isAliasUse(corpusProgram, declaring, use)
      );
    })
    .map(({ location }) => placeOf(location));
}

/** Whether `places` holds each of `expected` once, and nothing else. */
function isSetOf(places: readonly string[], expected: ReadonlySet<string>): boolean {
  return places.length === expected.size && places.every((place) => expected.has(place));
}

/** The declarations of `document` whose references aren't the names `byDeclaration` gives them. */
async function mismatchesIn(
  client: TestClient,
  { uri, tree }: OpenDocument,
): Promise<readonly string[]> {
  const wrong = await Promise.all(
    namesOf(tree).map(async (name) => {
      const location = locationIn(uri, tree, name);
      const declaration = placeOf(location);
      const landing = namesByDeclaration.get(declaration);
      if (landing === undefined) {
        return [];
      }
      const names = referencesAmong(landing, location);
      const all = (await referencesAt(client, location, true)).map(placeOf);
      const uses = (await referencesAt(client, location, false)).map(placeOf);
      const expected = new Set(names);
      const expectedUses = new Set(names.filter((each) => each !== declaration));
      return isSetOf(all, expected) && isSetOf(uses, expectedUses) ? [] : [declaration];
    }),
  );
  return wrong.flat();
}

/** Registers the documents `slice` runs. */
export const referencesSweep: CorpusSweep = (slice, client) => {
  describe('the references of a declaration', () => {
    it.each(slice.of(corpusDocuments))(
      'are the names whose definition is it, in every module: $name',
      async (document) => {
        expect(await mismatchesIn(client(), document)).toEqual([]);
      },
    );
  });
};
