/**
 * The clock an animation is drawn from: seconds since it started, over and over, or once each time it
 * is asked for.
 *
 * - An animation is a function of that time, so any moment can be drawn: the server draws `still`,
 *   the moment that tells the most, and so does a reader who asked for less motion, until they press
 *   play.
 * - It runs only while it can be seen, and a reader can always pause it.
 */

import { useEffect, useRef, useState } from 'preact/hooks';

interface TimelineOptions {
  /** How long one run lasts, in seconds. */
  readonly length: number;
  /** The moment drawn while nothing moves. */
  readonly still: number;
  /** Whether it plays over and over, the default, or once and then stays at its end. */
  readonly repeats?: boolean;
  /** Whether it starts by itself, the default. */
  readonly starts?: boolean;
}

export interface Timeline {
  readonly time: number;
  readonly isPlaying: boolean;
  readonly toggle: () => void;
  readonly seek: (time: number) => void;
  /** Plays it from its start; for a reader who asked for less motion, shows its end. */
  readonly replay: () => void;
  /** Goes on the element that must be in view for the time to pass. */
  readonly ref: { current: HTMLDivElement | null };
}

const framesPerSecond = 20;
const millisecondsPerSecond = 1000;

export function useTimeline({
  length,
  still,
  repeats = true,
  starts = true,
}: TimelineOptions): Timeline {
  const ref = useRef<HTMLDivElement>(null);
  const [time, setTime] = useState(still);
  const [isPlaying, setPlaying] = useState(false);
  const isSeen = useSeen(ref);
  const isMoving = isPlaying && isSeen && (repeats || time < length);

  const replay = () => {
    const isStill = prefersStillness();
    setTime(isStill ? length : 0);
    setPlaying(!isStill);
  };

  useEffect(() => {
    if (starts && !prefersStillness()) {
      replay();
    }
  }, []);

  useEffect(() => {
    if (!isMoving) {
      return;
    }
    const timer = setInterval(
      () =>
        setTime((now) => {
          const next = now + 1 / framesPerSecond;
          return repeats ? next % length : Math.min(length, next);
        }),
      millisecondsPerSecond / framesPerSecond,
    );
    return () => clearInterval(timer);
  }, [isMoving, length, repeats]);

  return { time, isPlaying, toggle: () => setPlaying((was) => !was), seek: setTime, replay, ref };
}

/** Whether the reader asked their system for less motion. */
const prefersStillness = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function useSeen(ref: { readonly current: Element | null }): boolean {
  const [isSeen, setSeen] = useState(false);
  useEffect(() => {
    if (ref.current === null) {
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setSeen(entry?.isIntersecting === true));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return isSeen;
}

/** How far `time` is from `start` to `end`, from 0 to 1. */
export const progress = (time: number, start: number, end: number) =>
  Math.max(0, Math.min(1, (time - start) / (end - start)));
