/** Stops and starts an animation. */

import type { Timeline } from './use-timeline.ts';

interface PauseButtonProps {
  readonly timeline: Timeline;
  /** What moves, for a reader who can't see it. */
  readonly subject: string;
}

export function PauseButton({ timeline: { isPlaying, toggle }, subject }: PauseButtonProps) {
  return (
    <button
      type="button"
      class="small-button"
      onClick={toggle}
      aria-label={`${isPlaying ? 'Pause' : 'Play'} ${subject}`}
    >
      {isPlaying ? '❚❚ pause' : '▶ play'}
    </button>
  );
}
