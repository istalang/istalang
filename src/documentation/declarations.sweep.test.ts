/** Every public declaration the std's own text holds is described, held against the outline's names. */

import { expect, it } from 'vitest';
import { parseText } from '../compiler/parser/parse.test-kit.ts';
import { symbolsOf } from '../editor/language-service/outline/symbols.ts';
import { isPrivate } from '../foundation/language/names/naming.ts';
import { stdModuleSources } from '../stdlib/std-sources.ts';
import { describeModule, publicStdModules } from './index.ts';

const onPrivate = /\(self: _/u;

/** The public names a module's own text declares, a name once per declaration of it. */
function declaredIn(text: string): readonly string[] {
  return symbolsOf(parseText(text))
    .filter(({ kind, name, span }) => {
      const onPrivateType = onPrivate.test(text.slice(span.start, span.end).split('\n')[0] ?? '');
      return kind !== 'module' && !onPrivateType && !name.split('.').some(isPrivate);
    })
    .map(({ name }) => name);
}

it.each(publicStdModules)('%s lists every public declaration, each with its head', (path) => {
  const source = Object.entries(stdModuleSources).find(([name]) => path === `/std/${name}`)?.[1];
  const { declarations } = describeModule(path);
  const listed = declarations.map(({ name }) => name);
  const missing = [...declaredIn(source ?? '')];
  for (const name of listed) {
    const index = missing.indexOf(name);
    if (index !== -1) {
      missing.splice(index, 1);
    }
  }
  expect(missing).toEqual([]);
  expect(listed.length).toBeGreaterThan(0);
  for (const { name, head } of declarations) {
    expect(head).toContain(name.split('.').at(-1));
  }
});
