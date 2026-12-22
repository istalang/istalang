/**
 * Renaming through the server across the corpus: a rename keeps every diagnostic and every renamed
 * name denoting what it did.
 *
 * Every rename re-diagnoses the whole corpus, a tenth of a second or more, so the work is split
 * into tests: one per name of the programs of computed types, every one renamed, and a sampled
 * property's runs `runsPerTest` a test, long-limit work (test/timeouts.ts). The tests are
 * dealt round the editor sweeps' slices (editor-corpus.sweep.ts).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  PrepareRenameRequest,
  RenameRequest,
  type WorkspaceEdit,
} from 'vscode-languageserver/node';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import { checkerOf, diagnoseModule } from '../../../../compiler/compile.ts';
import type { ModuleId } from '../../../../compiler/program/module-ids.ts';
import { isStdModule, programModule } from '../../../../compiler/program/modules.ts';
import type { Program } from '../../../../compiler/program/program.ts';
import type { SyntaxNode } from '../../../../compiler/syntax/tree/index.ts';
import { spanIn } from '../../../../compiler/syntax/tree/positions.ts';
import { nodesUnder, parentOf } from '../../../../compiler/syntax/tree/traversal.ts';
import { entryBracesKindOf } from '../../../../compiler/syntax/types/conditions.ts';
import { structTypeFieldOf } from '../../../../compiler/syntax/types/structs.ts';
import { isError } from '../../../../foundation/diagnostics/diagnostic.ts';
import { operatorFunctions } from '../../../../foundation/language/well-known/implicit-calls.ts';
import { lineMapOf } from '../../../../foundation/text/line-map.ts';
import { testSideRunner } from '../../../../runtime/host/side-program.test-kit.ts';
import type { NamePlace } from '../../../language-service/navigation/declarations.ts';
import {
  isSamePlace,
  nameAt,
  spelledName,
} from '../../../language-service/navigation/declarations.ts';
import { namesDenoting } from '../../../language-service/navigation/references.ts';
import { renamingAt } from '../../../language-service/navigation/rename.ts';
import {
  type CorpusSweep,
  corpus,
  corpusDocumentsOf,
  corpusProgram,
} from '../../corpus-client.test-kit.ts';
import { rangeOf } from '../../locations.ts';
import { projectProgramLoader } from '../../project-loader.ts';
import type { TestClient } from '../../server.test-kit.ts';
import { namesOf, positionOf } from './navigation.test-kit.ts';

/**
 * The names keyed reads spell (§10.2), by module: `d.city` denotes the `op_index` it calls alone, so
 * renaming the field its key names leaves the read behind. TODO(F36): rename reaches keyed reads.
 */
const keyedReadNames = new Set(
  [...corpusProgram.modules].flatMap(([module, { tree }]) =>
    isStdModule(corpusProgram, module)
      ? []
      : namesOf(tree).flatMap((name) => {
          const at = nameAt(corpusProgram, module, spanIn(tree, name.span).start);
          const callsIndex = at?.declarations.some(
            ({ declared }) =>
              declared.kind === 'function' &&
              declared.declaration.name.text === operatorFunctions.index &&
              spelledName(name) !== operatorFunctions.index,
          );
          return callsIndex === true ? [`${module} ${spelledName(name)}`] : [];
        }),
  ),
);

/**
 * The names anonymous struct types give their fields, over the corpus: such a type fits a struct by
 * its fields' names alone (§5.2), so renaming the struct's field leaves the type's behind, and a
 * value of the struct stops fitting it. Renaming leaves them, as TypeScript does (rename.test.ts).
 */
const structTypeFieldNames = new Set(
  [...corpusProgram.modules.values()].flatMap(({ tree }) =>
    nodesUnder(tree, tree.root).flatMap((node) => {
      const field =
        node.kind === 'FieldEntry' && entryBracesKindOf(tree, node) === 'structType'
          ? structTypeFieldOf(node)
          : undefined;
      return field === undefined ? [] : [field.name.text];
    }),
  ),
);

/** Whether `declaring` is a declared field an anonymous struct type matches by shape alone. */
function matchedByShape({ module, name }: NamePlace): boolean {
  const holder = parentOf(programModule(corpusProgram, module).tree, name);
  return holder?.kind === 'DeclaredField' && structTypeFieldNames.has(spelledName(name));
}

/**
 * Every name of the corpus project's modules that check clean and declares what it may rename. In
 * a module with errors, a name meant for a declaration may not resolve to it, so renaming the
 * declaration leaves it, and its diagnostic, behind. A field an anonymous struct type matches by
 * shape alone is left out too (`matchedByShape`).
 */
const renamable: readonly NamePlace[] = [...corpusProgram.modules].flatMap(([module, { tree }]) =>
  isStdModule(corpusProgram, module) ||
  diagnoseModule(corpusProgram, module).diagnostics.some(isError)
    ? []
    : namesOf(tree).flatMap((name) => {
        const renaming = renamingAt(corpusProgram, module, spanIn(tree, name.span).start);
        const use = { module, name };
        const declares = renaming?.kind === 'renamable' && isSamePlace(renaming.target.at, use);
        return declares &&
          !keyedReadNames.has(`${module} ${spelledName(name)}`) &&
          !matchedByShape(use)
          ? [use]
          : [];
      }),
);

/**
 * Whether a name denoting what `declaring` declares is a shorthand, naming a field and a variable.
 */
function hasShorthand(declaring: NamePlace): boolean {
  return namesDenoting(corpusProgram, declaring).some(({ module, name }) => {
    const holder = parentOf(programModule(corpusProgram, module).tree, name);
    return (
      (holder?.kind === 'FieldInitializer' && holder.value === undefined) ||
      (holder?.kind === 'BindFieldPattern' && holder.alias === undefined)
    );
  });
}

const writtenNames = new Set(
  [...corpusProgram.modules.values()].flatMap(({ tree }) => namesOf(tree).map(spelledName)),
);

/**
 * A program's diagnostics, each as its module, line, code and message, the names in it as `spell`
 * spells them.
 */
function diagnosticsOf(program: Program, spell: (message: string) => string): readonly string[] {
  return [...program.modules.keys()].flatMap((module) => {
    const { source, diagnostics } = diagnoseModule(program, module);
    const lines = lineMapOf(source);
    return diagnostics.map(
      ({ span, severity, code, message }) =>
        `${module}:${lines.positionAt(span.start).line} ${severity} ${code} ${spell(message)}`,
    );
  });
}

const diagnosticsBefore = diagnosticsOf(corpusProgram, (message) => message);

/** Each edited module's new text, and where each name it renamed starts in it. */
function applied(edit: WorkspaceEdit, newName: string) {
  const texts = new Map<ModuleId, string>();
  const moved = new Map<string, number>();
  for (const [uri, edits] of Object.entries(edit.changes ?? {})) {
    const module = corpusDocumentsOf.moduleOf(uri);
    const { source } = programModule(corpusProgram, module).tree;
    const lines = lineMapOf(source);
    const offsets = edits
      .map(({ range, newText }) => ({
        start: lines.offsetAt({ line: range.start.line, column: range.start.character }),
        end: lines.offsetAt({ line: range.end.line, column: range.end.character }),
        newText,
      }))
      .toSorted((first, second) => first.start - second.start);
    let text = '';
    let read = 0;
    for (const { start, end, newText } of offsets) {
      text += source.text.slice(read, start);
      const renamedAt = newText.startsWith(newName) ? 0 : newText.length - newName.length;
      moved.set(`${module} ${start}`, text.length + renamedAt);
      text += newText;
      read = end;
    }
    texts.set(module, text + source.text.slice(read));
  }
  return { texts, moved };
}

/**
 * What goes wrong renaming `declaring` through the server: its range or placeholder misread, a
 * diagnostic changed, or a renamed name no longer denoting it. Nothing, when the program means what
 * it meant.
 */
async function renamingProblems(
  client: TestClient,
  declaring: NamePlace,
): Promise<readonly string[]> {
  const uri = corpusDocumentsOf.uriOf(declaring.module);
  const { tree } = programModule(corpusProgram, declaring.module);
  const { source } = tree;
  const declaringAt = spanIn(tree, declaring.name.span);
  const position = positionOf(source, declaringAt.start);
  const old = spelledName(declaring.name);
  const newName = `${old}Renamed`;
  const prepared = await client.connection.sendRequest(PrepareRenameRequest.type, {
    textDocument: { uri },
    position,
  });
  const expected = { range: rangeOf(source, declaringAt), placeholder: old };
  const edit = await client.connection.sendRequest(RenameRequest.type, {
    textDocument: { uri },
    position,
    newName,
  });
  const { texts, moved } = applied(edit ?? {}, newName);
  const renamed = projectProgramLoader(corpus.directory, testSideRunner)(texts, corpusProgram);
  // Checked as the language server checks an edit: after the corpus, re-checking what it changed.
  checkerOf(renamed, { previous: corpusProgram });
  const after = diagnosticsOf(renamed, (message) => message.replaceAll(newName, old));
  const declaringNow = moved.get(`${declaring.module} ${declaringAt.start}`);
  return [
    ...(writtenNames.has(newName) ? [`${newName} is written already`] : []),
    ...(JSON.stringify(prepared) === JSON.stringify(expected) ? [] : ['prepared another range']),
    ...diagnosticsBefore.filter((each) => !after.includes(each)).map((each) => `lost: ${each}`),
    ...after.filter((each) => !diagnosticsBefore.includes(each)).map((each) => `gained: ${each}`),
    ...[...moved].flatMap(([place, offset]) => {
      const module = place.slice(0, place.lastIndexOf(' ')) as ModuleId;
      const denoted = nameAt(renamed, module, offset)?.declarations ?? [];
      const still = denoted.some(
        ({ at }) =>
          at.module === declaring.module &&
          spanIn(programModule(renamed, at.module).tree, at.name.span).start === declaringNow,
      );
      return still ? [] : [`${place} no longer denotes it`];
    }),
  ];
}

/** A sampled property: renaming `runsPerTest` of `names` in each of `tests` keeps what each meant. */
interface Sampled {
  readonly name: string;
  readonly names: () => readonly NamePlace[];
  readonly tests: number;
}

/** The renames a test of a sampled property makes. */
const runsPerTest = 20;

const sampled: readonly Sampled[] = [
  {
    name: 'keeps every diagnostic, and every renamed name denoting what it did',
    names: () => renamable,
    tests: 2,
  },
  {
    name: 'spells shorthands out, keeping what they mean',
    names: () => renamable.filter(hasShorthand),
    tests: 1,
  },
];

/** Each test of the sampled properties, numbered when its property has more than one. */
const sampledTests = sampled.flatMap(({ name, names, tests }) =>
  Array.from({ length: tests }, (_, index) => ({
    name: tests === 1 ? name : `${name}, sample ${index + 1} of ${tests}`,
    names,
  })),
);

/** What writes a computed type: a type `match` (§4.6), a key's or a keyed field's type (§5.2). */
const computedTypeKinds: ReadonlySet<SyntaxNode['kind']> = new Set([
  'TypeMatch',
  'KeyofType',
  'IndexedType',
  'MappedField',
]);

/** Whether `module` of the corpus writes a computed type, which renaming must keep reducing alike. */
function writesComputedType(module: ModuleId): boolean {
  const { tree } = programModule(corpusProgram, module);
  return nodesUnder(tree, tree.root).some(({ kind }) => computedTypeKinds.has(kind));
}

/** Every name of the programs of computed types, renamed each, not sampled, by where it stands. */
const computedNames = renamable.flatMap((declaring) =>
  writesComputedType(declaring.module)
    ? [{ declaring, at: `${declaring.module} ${spelledName(declaring.name)}` }]
    : [],
);

/** Registers the renames `slice` runs. */
export const renameSweep: CorpusSweep = (slice, client) => {
  describe('renaming across the corpus', () => {
    for (const { name, names } of slice.of(sampledTests)) {
      it(name, { timeout: longTestTimeout }, async () => {
        const sample = names();
        expect(sample.length).toBeGreaterThan(0);
        await fc.assert(
          fc.asyncProperty(fc.constantFrom(...sample), async (declaring) => {
            expect(await renamingProblems(client(), declaring)).toEqual([]);
          }),
          { numRuns: runsPerTest },
        );
      });
    }

    it.each(slice.of(computedNames))(
      'keeps what a program of computed types means, renaming $at',
      async ({ declaring }) => {
        expect(await renamingProblems(client(), declaring)).toEqual([]);
      },
    );
  });
};
