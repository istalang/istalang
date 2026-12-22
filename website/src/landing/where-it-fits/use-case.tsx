/** The frame of a use case's picture: what runs, how it stands, and its pause button. */

import type { ComponentChildren } from 'preact';
import type { Tone } from '../code/code-lines.tsx';
import { PauseButton } from '../motion/pause-button.tsx';
import type { Timeline } from '../motion/use-timeline.ts';

interface PictureProps {
  readonly name: string;
  readonly status: string;
  readonly tone: Tone;
  readonly timeline: Timeline;
  /** The last line: what the moment means. */
  readonly summary: string;
  readonly children: ComponentChildren;
}

export function Picture({ name, status, tone, timeline, summary, children }: PictureProps) {
  return (
    <div class="panel picture">
      <div class="panel-bar">
        <span>{name}</span>
        <span class="picture-status">
          <span data-tone={tone}>{status}</span>
          <PauseButton timeline={timeline} subject={name} />
        </span>
      </div>
      <div class="picture-body">{children}</div>
      <p class="picture-summary" data-tone={tone}>
        {summary}
      </p>
    </div>
  );
}
