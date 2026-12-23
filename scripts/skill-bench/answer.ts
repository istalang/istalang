/**
 * What a model may answer, and how it is read: whole files, each named on a line of its own before its
 * fence, or, where the setup has references, a request to read one.
 *
 * An answer is refused with a reason the model can act on, so a slip of format costs it a repair, not
 * the task. A path outside the package, a hidden test's, or the manifest's is never written.
 */

import { sourceExtension } from '../../src/foundation/language/names/source-files.ts';
import type { Files } from './tasks.ts';

export type Answer =
  | { readonly kind: 'files'; readonly files: Files }
  | { readonly kind: 'read'; readonly reference: string }
  | { readonly kind: 'refused'; readonly why: string };

/** How a model is told to answer. */
export const answerFormat = `Answer with every file you write or change, whole. Before each, give its path in the package on a line of its own,
then the file in a fence:

FILE: some-name.ista
\`\`\`ista
…
\`\`\`

Start your reply with \`FILE:\` and write only finished files, without weighing alternatives in or around them: anything
else you say is ignored. There is no other way to act: you can't run a command or open a file. Where you are unsure, pick the
likeliest form: if the compiler refuses your files, you are shown what it says and may answer again.`;

/** How a model is told to ask for a reference, where there are some. */
export const readFormat = `Only where the text above lacks something the task needs, answer first with one line instead of files,
\`READ references/<name>.md\`: you are sent that reference and asked again.`;

const file =
  /^FILE:[ \t]*`?(?<path>[^\s`]+)`?[ \t]*\n+(?<fence>`{3,})[^\n]*\n(?<text>[\s\S]*?)^\k<fence>[ \t]*$/gmu;
const read = /^READ[ \t]+(?<reference>references\/[\w-]+\.md)[ \t]*$/mu;
/** A module's path in its package: no segment starts with a dot, so none leaves it. */
const modulePath = /^(?:[A-Za-z0-9_][\w-]*\/)*[A-Za-z0-9_][\w.-]*$/u;
const packageFiles: ReadonlySet<string> = new Set(['package.ista', 'package-lock.ista']);

export function answerOf(reply: string): Answer {
  const files = new Map<string, string>();
  for (const { groups = {} } of reply.replaceAll('\r\n', '\n').matchAll(file)) {
    const { path = '', text = '' } = groups;
    const why = refusalOf(path);
    if (why !== undefined) {
      return { kind: 'refused', why };
    }
    files.set(path, text);
  }
  if (files.size > 0) {
    return { kind: 'files', files };
  }
  const reference = read.exec(reply)?.groups?.reference;
  return reference === undefined
    ? { kind: 'refused', why: `No file was found in your answer.\n\n${answerFormat}` }
    : { kind: 'read', reference };
}

/** Why an answer may not write `path`; undefined where it may. */
function refusalOf(path: string): string | undefined {
  if (!(modulePath.test(path) && path.endsWith(sourceExtension))) {
    return `'${path}' is no path of an .ista file in the package.`;
  }
  if (packageFiles.has(path)) {
    return `'${path}' is the package's own and stays as it is.`;
  }
  return path.startsWith('hidden/') ? `'hidden/' is not yours to write in.` : undefined;
}
