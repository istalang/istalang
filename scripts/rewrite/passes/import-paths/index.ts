/**
 * The pass moving every import and re-export to proposal 18's paths: a bare path, which no longer
 * names a module, becomes absolute. A std module's name becomes its `/std/` path, the std's own
 * `endings` its internal `/std/_endings`, and any other bare path, which the toolchain read from the
 * project root, its `/pkg/` path. A relative path already means what it meant, so it is left alone,
 * and so is an absolute one, so the pass reads its own output as done, and so is a text no path
 * is (`pkg:library@2`), a host loader's own.
 *
 * Which bare names are std modules is the shipped list's (std-sources.ts), with the one renamed
 * module mapped from its old name.
 */

import { isModuleDirective } from '../../../../src/compiler/syntax/declarations/module-directives.ts';
import { spanIn } from '../../../../src/compiler/syntax/tree/positions.ts';
import { nodesUnder } from '../../../../src/compiler/syntax/tree/traversal.ts';
import { importPathOf } from '../../../../src/foundation/language/names/import-paths.ts';
import { packageRoot, stdRoot } from '../../../../src/foundation/language/names/path-segments.ts';
import { stdModuleSources } from '../../../../src/stdlib/std-sources.ts';
import type { Pass, Rewrite } from '../../pass.ts';

const renamed: Readonly<Record<string, string>> = { endings: '_endings' };

const stdNames: ReadonlySet<string> = new Set(Object.keys(stdModuleSources));

/**
 * Whether `value` is a bare path the toolchain once read: neither absolute nor relative, but a path
 * once rooted. Any other text is a host loader's own path, which the toolchain never read.
 */
function isBarePath(value: string): boolean {
  return (
    !(value.startsWith('/') || value.startsWith('.')) && importPathOf(`/${value}`) !== undefined
  );
}

/** The absolute path a bare path moves to. */
function movedPath(bare: string): string {
  const std = renamed[bare] ?? bare;
  return stdNames.has(std) ? `${stdRoot}/${std}` : `${packageRoot}/${bare}`;
}

export const importPaths: Pass = ({ source, tree }) =>
  nodesUnder(tree, tree.root).flatMap((node): readonly Rewrite[] => {
    if (!isModuleDirective(node) || node.path.kind !== 'StringLiteral') {
      return [];
    }
    const { value } = node.path;
    const span = spanIn(tree, node.path.span);
    const inner = { start: span.start + 1, end: span.end - 1 };
    const written = source.text.slice(inner.start, inner.end);
    if (!isBarePath(value) || written !== value) {
      return [];
    }
    return [{ rule: 'bare import path', edits: [{ span: inner, text: movedPath(value) }] }];
  });
