/**
 * What `ista check` reports, as a client of the language server receives it, to state what the
 * server must publish: the project loaded as `ista check` loads it, its std trees parsed once per
 * test file, and each checker made afresh.
 */

import { pathToFileURL } from 'node:url';
import { conformanceDirectory } from '../../../test/conformance/harness/tree.ts';
import { diagnoseModule } from '../../compiler/compile.ts';
import { programModule } from '../../compiler/program/modules.ts';
import type { Program } from '../../compiler/program/program.ts';
import { lineMapOf } from '../../foundation/text/line-map.ts';
import type { SourceText } from '../../foundation/text/source-text.ts';
import type { Span } from '../../foundation/text/span.ts';
import { moduleIdIn } from '../../project/file-loader.test-kit.ts';
import { loadProject } from '../../project/project.ts';
import { findProjectSources } from '../../project/sources.ts';
import { testSideRunner } from '../../runtime/host/side-program.test-kit.ts';
import { projectDocuments } from './locations.ts';

/** What `ista check` reports in `file` of `program`, as a client receives it. */
export function checked(program: Program, file: string, root: string) {
  const { uriOf } = projectDocuments(root, () => new Map());
  const { source, diagnostics } = diagnoseModule(program, moduleIdIn(file, root));
  return diagnostics.map(({ span, severity, code, message, related }) => ({
    range: rangeIn(source, span),
    severity: ({ error: 1, warning: 2, hint: 4 } as const)[severity],
    code,
    source: 'ista',
    message,
    relatedInformation: related.map((each) => ({
      location: {
        uri: uriOf(each.module),
        range: rangeIn(programModule(program, each.module).tree.source, each.span),
      },
      message: each.message,
    })),
  }));
}

/** The lines and characters `span` covers in `source`, as a client counts them. */
function rangeIn(source: SourceText, span: Span) {
  const lines = lineMapOf(source);
  const position = (offset: number) => {
    const { line, column } = lines.positionAt(offset);
    return { line, character: column };
  };
  return { start: position(span.start), end: position(span.end) };
}

/** The std modules every program loads, parsed once for every project loaded after. */
const stdLoaded = loadProject(conformanceDirectory, [], { sideRunner: testSideRunner }).program;

/**
 * The program `ista check` makes of the project at `root`: its std trees are parsed alike whenever
 * loaded, so they are taken from `stdLoaded`; its checker is made afresh.
 */
export function projectProgram(root: string): Program {
  return loadProject(root, findProjectSources(root), {
    previous: stdLoaded,
    sideRunner: testSideRunner,
  }).program;
}

/** The URI a client opens `file` under. */
export const fileUriOf = (file: string) => pathToFileURL(file).href;
