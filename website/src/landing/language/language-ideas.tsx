/** The language's ideas, each with a snippet, and what it is to someone coming from a language they know. */

import { useState } from 'preact/hooks';
import { Choice } from '../code/choice.tsx';
import { CodeLines } from '../code/code-lines.tsx';
import type { Lines } from '../code/lines.ts';

const origins = [
  { value: 'python', label: 'Python' },
  { value: 'typescript', label: 'TypeScript' },
] as const;

type Origin = (typeof origins)[number]['value'];

export interface Idea {
  /** The part of ideas.ista showing it. */
  readonly part: string;
  readonly glyph: string;
  readonly title: string;
  readonly body: string;
  /** What it is, to someone coming from each language. */
  readonly from: Readonly<Record<Origin, string>>;
}

interface LanguageIdeasProps {
  readonly ideas: readonly (Idea & { readonly lines: Lines })[];
}

export function LanguageIdeas({ ideas }: LanguageIdeasProps) {
  const [origin, setOrigin] = useState<Origin>('python');
  const tag = origins.find(({ value }) => value === origin)?.label;
  return (
    <>
      <div class="origin">
        <span class="aside">coming from</span>
        <Choice
          label="The language you know"
          options={origins}
          value={origin}
          onChange={setOrigin}
        />
      </div>
      <ul class="ideas">
        {ideas.map(({ part, glyph, title, body, from, lines }) => (
          <li key={part}>
            <span class="glyph" aria-hidden="true">
              {glyph}
            </span>
            <h3>{title}</h3>
            <p class="idea-body">{body}</p>
            <CodeLines lines={lines} />
            <p class="idea-from">
              <span class="tag">{tag}</span>
              {from[origin]}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
