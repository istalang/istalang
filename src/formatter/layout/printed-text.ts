/**
 * Ambiguous delimiters depend on the tokens the printer actually emits. Comments and whitespace
 * can precede or follow an operand without changing those tokens, nor can the marks normalized code
 * prints between nodes (../normalized-code.ts), private-use characters the source doesn't hold.
 */
import { type builders, utils } from 'prettier/doc';

/** The characters the formatter marks its output with, never code (compact.ts `placeholdersFor`). */
const privateUse = /[\uE000-\uF8FF]/gu;

function codeText(doc: builders.Doc): string | undefined {
  if (typeof doc !== 'string') {
    return undefined;
  }
  const text = doc.replaceAll(privateUse, '').trim();
  return text === '' || text.startsWith('#') ? undefined : text;
}

export function firstCodeText(doc: builders.Doc): string | undefined {
  return utils.findInDoc<string | undefined>(doc, codeText, undefined);
}

export function lastCodeText(doc: builders.Doc): string | undefined {
  let last: string | undefined;
  utils.traverseDoc(doc, (part) => {
    last = codeText(part) ?? last;
  });
  return last;
}
