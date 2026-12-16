/**
 * Renaming what a name denotes across the project (editor/language-service/navigation/rename.ts).
 * The client asks first whether the name can be renamed, so a refusal reaches its user, with the
 * reason, before a new name is typed.
 */

import {
  type Connection,
  LSPErrorCodes,
  ResponseError,
  type TextEdit,
  type WorkspaceEdit,
} from 'vscode-languageserver/node';
import { programModule } from '../../../../compiler/program/modules.ts';
import type { Program } from '../../../../compiler/program/program.ts';
import { addToGroup } from '../../../../foundation/structures/collections/groups.ts';
import { spelledName } from '../../../language-service/navigation/declarations.ts';
import {
  type NameEdit,
  type Refusal,
  renameEdits,
  renamingAt,
} from '../../../language-service/navigation/rename.ts';
import { type Documents, documentOffset, locationOf, rangeOf } from '../../locations.ts';
import type { ServedProjects } from '../../served-projects.ts';
import type { Provider } from '../provider.ts';

export const rename: Provider = {
  capabilities: { renameProvider: { prepareProvider: true } },
  register: (connection, projects) => {
    answerPreparing(connection, projects);
    answerRenaming(connection, projects);
  },
};

function answerPreparing(connection: Connection, projects: ServedProjects): void {
  connection.onPrepareRename((params) => {
    const project = projects.of(params.textDocument.uri);
    const { workspace, documents } = project;
    const at = documentOffset(project, params);
    if (at === undefined) {
      return null;
    }
    const { program } = workspace;
    const renaming = renamingAt(program, at.module, at.offset);
    if (renaming === undefined) {
      return null;
    }
    if (renaming.kind === 'refused') {
      return failed(renaming);
    }
    const { name } = renaming;
    return {
      range: locationOf(documents, program, at.module, name.span).range,
      placeholder: spelledName(name),
    };
  });
}

function answerRenaming(connection: Connection, projects: ServedProjects): void {
  connection.onRenameRequest((params) => {
    const project = projects.of(params.textDocument.uri);
    const { workspace, documents } = project;
    const at = documentOffset(project, params);
    const { program } = workspace;
    const renamed = at && renameEdits(program, at.module, at.offset, params.newName);
    if (renamed === undefined) {
      return null;
    }
    return renamed.kind === 'refused'
      ? failed(renamed)
      : workspaceEdit(documents, program, renamed.edits);
  });
}

function failed({ reason }: Refusal): ResponseError {
  return new ResponseError(LSPErrorCodes.RequestFailed, reason);
}

function workspaceEdit(
  documents: Documents,
  program: Program,
  edits: readonly NameEdit[],
): WorkspaceEdit {
  const changes = new Map<string, TextEdit[]>();
  for (const { module, span, text } of edits) {
    const range = rangeOf(programModule(program, module).tree.source, span);
    addToGroup(changes, documents.uriOf(module), { range, newText: text });
  }
  return { changes: Object.fromEntries(changes) };
}
