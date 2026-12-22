/**
 * The skill's `references/std.md`: what every std module offers, from the std's own sources, for an agent to
 * look a name up in. `npm run skill-std` writes it, and skill-std.test.ts holds it to the sources.
 *
 * - A declaration is shown once, where it is declared: the prelude re-exports from other modules, whose
 *   methods are then in scope without an import, which their module's heading can't say, so the prelude names them.
 * - Operators, second names (`@AliasFor`) and the functions the language calls for a program (`dispose`, the JSON
 *   and text conversions) are left out: nobody looks them up to call them.
 * - Each comes with its documentation's first sentence; the rest is the site's.
 */

import { writeFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import type { DescribedModule } from '../src/documentation/declarations.ts';
import { describeStd, summarized } from '../src/documentation/index.ts';

type Declaration = DescribedModule['declarations'][number];

export const stdReferencePath = fileURLToPath(
  new URL('../skills/istalang/references/std.md', import.meta.url),
);

const heading = `# The standard library

What the std offers, by module, but for operators, second names of a function, and the text and JSON conversions the language
calls itself. Search this file for a name rather than reading it whole. The prelude needs no import, nor does
a method declared beside its type, \`text.trim()\` say; the rest is imported: \`from '/std/time' import * as time, Duration\`.
A default is written \`…\`.`;

/** The reference's text, as the sources stand. */
export function stdReference(): string {
  const modules = describeStd();
  const paths = new Set(modules.map(({ path }) => path));
  const shown = modules.map((module) => moduleText(module, paths));
  return `${[heading, ...shown].join('\n\n')}\n`;
}

function moduleText(
  { path, doc, declarations }: DescribedModule,
  paths: ReadonlySet<string>,
): string {
  const own = declarations.filter(
    (each) => isCalled(each) && (each.declaredIn === path || !paths.has(each.declaredIn)),
  );
  return [`## ${path}`, doc?.trim() ?? '', code(own.map(declarationText).join('\n'))]
    .filter((part) => part !== '')
    .join('\n\n');
}

const calledByLanguage = /^(?:op_\w+|dispose|onAwait|toString|toJson|(?:\w+\.)?fromJson)$/u;

/** Whether a program's author calls or names it (banner). */
const isCalled = ({ name, aliasFor }: Declaration) =>
  aliasFor === undefined && !calledByLanguage.test(name);

/** Not an example to check: a head alone is no program. */
const code = (text: string) => `\`\`\`text\n${text}\n\`\`\``;

function declarationText({ head, doc }: Declaration): string {
  const { summary } = summarized(doc ?? '');
  return summary === undefined ? head : `# ${summary}\n${head}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(stdReferencePath, stdReference());
}
