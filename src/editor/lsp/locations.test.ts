/**
 * A module's document URI (locations.ts): a file's from its path in the project, a std module's
 * with the `.ista` an editor tells its language by, an unsaved buffer's as it is, each read back as
 * the module it stands for.
 */

import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  projectModuleId,
  stdModuleId,
  unnamedModuleId,
} from '../../compiler/program/module-ids.ts';
import { projectDocuments } from './locations.ts';

const documents = projectDocuments('/project', () => new Map());

describe("a module's document URI", () => {
  it("is a std module's name with `.ista`, a file's URL and a buffer's URI, each read back", () => {
    const json = stdModuleId('json');
    const file = projectModuleId('purchase/main');
    const buffer = unnamedModuleId('untitled:Untitled-1');
    expect(documents.uriOf(json)).toBe('std:json.ista');
    expect(documents.uriOf(file)).toBe(pathToFileURL('/project/purchase/main.ista').href);
    expect(documents.uriOf(buffer)).toBe('untitled:Untitled-1');
    expect(
      [json, file, buffer].map((module) => documents.moduleOf(documents.uriOf(module))),
    ).toEqual([json, file, buffer]);
  });

  it("reads a std module's URI written without `.ista` as that module", () => {
    expect(documents.moduleOf('std:json')).toBe(stdModuleId('json'));
  });
});
