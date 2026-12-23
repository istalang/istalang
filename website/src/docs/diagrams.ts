/**
 * Draws the docs' diagrams: a `mermaid` fence becomes an SVG as the site is built, in the site's own
 * colours, so a reader loads no script. The page's text keeps the fence, for its Markdown twin.
 *
 * Rejected: Mermaid itself, which draws only in a browser, the reader's or one the build would need.
 */

import { renderMermaidSVG } from 'beautiful-mermaid';

/** The text's width, and a little more, which shrinks a diagram's words by a tenth. */
const widest = 800;
const widthOf = / width="(?<width>[\d.]+)"/u;
const fence = /^```mermaid\n(?<diagram>[\s\S]*?)^```$/gmu;
/** The font the drawing asks another site for, which ours loads itself. */
const fontImport = /@import url\([^)]*\);/gu;
/** Blank lines would end the HTML block the drawing stands in. */
const blankLines = /\n\s*\n/gu;

/** `text` with each `mermaid` fence replaced by its drawing; a diagram that can't be drawn throws. */
export function withDiagramsDrawn(text: string): string {
  return text.replaceAll(fence, (_, diagram: string) => drawingOf(diagram));
}

function drawingOf(diagram: string): string {
  const svg = renderMermaidSVG(diagram, {
    bg: 'var(--ground)',
    fg: 'var(--ink)',
    line: 'var(--muted)',
    border: 'var(--muted)',
    muted: 'var(--soft)',
    accent: 'var(--ice)',
    font: 'inherit',
    transparent: true,
  });
  const width = Number(widthOf.exec(svg)?.groups?.width);
  if (width > widest) {
    throw new Error(
      `A diagram is ${Math.round(width)} pixels wide, and shrunk to the text's ${widest} its words can't be read: draw it downwards ('flowchart TD'), or with fewer or shorter words.\n${diagram}`,
    );
  }
  const drawn = svg.replaceAll(fontImport, '').replaceAll(blankLines, '\n');
  return `<figure class="diagram">${drawn}</figure>`;
}
