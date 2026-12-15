// Istalang text from JSON values and names: literals, identifiers, templates and declared types.

import type { ExprProp, Json } from './document.ts';

export const isExpr = (v: any): v is ExprProp =>
  v !== null &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  typeof v.expr === 'string' &&
  Object.keys(v).length === 1;
export const pascal = (s: string) =>
  s
    .replace(/(^|[^A-Za-z0-9])([a-z0-9])/gu, (_, __, c) => c.toUpperCase())
    .replace(/[^A-Za-z0-9]/gu, '');
export const camel = (s: string) => {
  const p = pascal(s);
  return p.charAt(0).toLowerCase() + p.slice(1);
};
export const indent = (s: string, n: number) =>
  s
    .split('\n')
    .map((l, i) => (i === 0 ? l : ' '.repeat(n) + l))
    .join('\n');
export const istaString = (s: string) => JSON.stringify(s);

/** A variant built by its call: a single field by position, several by name. */
export const variantCall = (name: string, fields: [string, string][]): string =>
  fields.length === 1
    ? `${name}(${fields[0]![1]})`
    : `${name}(${fields.map(([k, v]) => `${k}: ${v}`).join(', ')})`;

/** A JSON literal as an Istalang literal. Objects become anonymous structs (`struct{…}`). */
export function lit(v: Json): string {
  if (v === null) return 'none';
  if (typeof v === 'string') return istaString(v);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return `[${v.map(lit).join(', ')}]`;
  return `struct{${Object.entries(v)
    .map(([k, x]) => `${k}: ${lit(x)}`)
    .join(', ')}}`;
}

/** A JSON literal where Istalang expects a Float: whole JSON numbers get `.0`. */
export function litFloat(v: Json): string {
  if (typeof v === 'number') return Number.isInteger(v) ? `${v}.0` : String(v);
  return lit(v);
}

/** The ${…} spans of a Template, in order (brace-balanced; \${ is literal). */
export function templateSpans(t: string): { rendered: string; args: string[] } {
  const args: string[] = [];
  let rendered = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\') {
      rendered += t.slice(i, i + 2);
      i++;
      continue;
    }
    if (t[i] === '$' && t[i + 1] === '{') {
      let depth = 1,
        j = i + 2;
      while (j < t.length && depth > 0) {
        if (t[j] === '{') depth++;
        else if (t[j] === '}') depth--;
        j++;
      }
      const expr = t.slice(i + 2, j - 1);
      args.push(expr);
      rendered += `\${checks.text(${expr})}`;
      i = j - 1;
      continue;
    }
    rendered += t[i];
  }
  return { rendered: `\`${rendered}\``, args };
}

// A field type's Istalang type; the model module declares the dates and file ids.
export const FIELD_TYPES: Record<string, string> = {
  text: 'String',
  number: 'Float',
  integer: 'Int',
  boolean: 'Bool',
  date: 'Date',
  datetime: 'DateTime',
  file: 'FileId',
};
export const MODEL_TYPES = new Set(['Date', 'DateTime', 'FileId']);

/** A TypeDecl as an Istalang type. */
export function declType(d: any): string {
  if (typeof d === 'string') return FIELD_TYPES[d]!;
  if ('ista' in d) return d.ista;
  if (d.type === 'literal') return d.values.map((x: Json) => lit(x)).join(' | ');
  if (d.type === 'array') return `Array<${declType(d.items)}>`;
  if (d.type === 'object')
    return `{ ${Object.entries(d.properties)
      .map(([k, t]) => `${k}: ${declType(t)}`)
      .join(', ')} }`;
  return FIELD_TYPES[d.type]!;
}
