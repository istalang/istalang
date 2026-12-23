/** The agent skill's references, where its root file at `/skill.md` names them: `references/<name>.md`. */

import type { APIRoute, GetStaticPaths } from 'astro';

const references = import.meta.glob<string>('../../../../skills/istalang/references/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
});

export const getStaticPaths = (() =>
  Object.entries(references).map(([path, text]) => ({
    params: { name: path.slice(path.lastIndexOf('/') + 1, -'.md'.length) },
    props: { text },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute<{ text: string }> = ({ props }) => new Response(props.text);
