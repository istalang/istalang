/**
 * A hint's text (§5.5): `{P}` names what the type parameter `P` of the declaration carrying the hint
 * stands for where the hint words a diagnostic, `{Self}` on a trait the type not meeting it, and
 * `{{` and `}}` are braces. A placeholder naming none of them, or a `{` never closed, is refused
 * where the hint is written, so wording a diagnostic never meets one.
 */

type Piece =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'name'; readonly name: string; readonly closed: boolean };

/** `template` read as text and placeholders; an unclosed `{` names what follows it, unclosed. */
function piecesOf(template: string): readonly Piece[] {
  const pieces: Piece[] = [];
  let text = '';
  let at = 0;
  while (at < template.length) {
    const pair = template.slice(at, at + 2);
    if (pair === '{{' || pair === '}}') {
      text += pair[0];
      at += 2;
    } else if (template[at] === '{') {
      const end = template.indexOf('}', at);
      const close = end < 0 ? template.length : end;
      const name = template.slice(at + 1, close);
      pieces.push({ kind: 'text', text }, { kind: 'name', name, closed: end >= 0 });
      text = '';
      at = close + 1;
    } else {
      text += template[at];
      at += 1;
    }
  }
  return [...pieces, { kind: 'text', text }];
}

/**
 * The first placeholder of `template` naming none of `names`, or never closed, as written (`{X}`,
 * `{X`); undefined for none.
 */
export function unknownPlaceholder(template: string, names: readonly string[]): string | undefined {
  const found = piecesOf(template).find(
    (piece): piece is Extract<Piece, { kind: 'name' }> =>
      piece.kind === 'name' && !(piece.closed && names.includes(piece.name)),
  );
  return found === undefined ? undefined : `{${found.name}${found.closed ? '}' : ''}`;
}

/** `template` with each placeholder replaced by what `textOf` gives for its name. */
export function rendered(template: string, textOf: (name: string) => string): string {
  return piecesOf(template)
    .map((piece) => (piece.kind === 'text' ? piece.text : textOf(piece.name)))
    .join('');
}
