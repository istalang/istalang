/**
 * What a testing pattern (`match`'s case, `is`, `is not`) may bind, judged once its module's names
 * are linked (§11.3).
 *
 * - A bare name never hides a module constant, one the module sees through a `*` import included:
 *   it would bind where a reader expects a comparison, so the report names `==` as the fix.
 * - `is not` binds nothing, so a name its pattern binds is refused; one hiding a constant is
 *   reported once, as hiding it, whose report names the fix.
 */

import { binderDiagnostics } from '../diagnostics.ts';
import type { Entity } from '../entities/index.ts';
import { type ModuleLinks, resolvedImport } from './module-links.ts';
import { including } from './top-level/star-imports.ts';

/** A testing binder must not hide a unique or ambiguously visible module constant (§11.3). */
export function checkPatternConstants(
  links: ModuleLinks,
  beyond: (name: string) => readonly Entity[] | undefined,
): void {
  for (const name of links.local.patternBindings) {
    const candidates = patternCandidates(links, name.text, beyond);
    if (candidates.some((entity) => entity.kind === 'variable')) {
      links.diagnostics.push(
        candidates.length > 1
          ? binderDiagnostics.ambiguousName(name.span, name.text, 'pattern')
          : binderDiagnostics.patternHidesConstant(name.span, name.text),
      );
      links.refused.add(name);
    }
  }
}

/** Refuses the names an `is not`'s pattern binds, past those `checkPatternConstants` refused. */
export function checkNegatedBindings(links: ModuleLinks): void {
  for (const name of links.local.negatedBindings) {
    if (!links.refused.has(name)) {
      links.diagnostics.push(binderDiagnostics.negatedPatternBinds(name.span, name.text));
    }
  }
}

/** Ordinary reads of a local declaration or named import also check competing star exports. */
function patternCandidates(
  links: ModuleLinks,
  text: string,
  beyond: (name: string) => readonly Entity[] | undefined,
): readonly Entity[] {
  const local = links.local.topLevel.get(text)?.entity;
  if (local === undefined) {
    return beyond(text) ?? [];
  }
  const own = resolvedImport(links, local);
  return own === undefined ? [] : including(links.starred.get(text) ?? [], own);
}
