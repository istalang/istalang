/**
 * The clock an animation is drawn from: seconds since it started, over and over.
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
}

export interface Timeline {
  readonly time: number;
  readonly isPlaying: boolean;
  readonly toggle: () => void;
  readonly seek: (time: number) => void;
  /** Goes on the element that must be in view for the time to pass. */
  readonly ref: { current: HTMLDivElement | null };
}

const framesPerSecond = 20;
const millisecondsPerSecond = 1000;

export function useTimeline({ length, still }: TimelineOptions): Timeline {
  const ref = useRef<HTMLDivElement>(null);
  const [time, setTime] = useState(still);
  const [isPlaying, setPlaying] = useState(false);
  const isSeen = useSeen(ref);

  useEffect(() => {
    if (!prefersStillness()) {
      setTime(0);
      setPlaying(true);
    }
  }, []);

  useEffect(() => {
    if (!(isPlaying && isSeen)) {
      return;
    }
    const timer = setInterval(
      () => setTime((now) => (now + 1 / framesPerSecond) % length),
      millisecondsPerSecond / framesPerSecond,
    );
    return () => clearInterval(timer);
  }, [isPlaying, isSeen, length]);

  return { time, isPlaying, toggle: () => setPlaying((was) => !was), seek: setTime, ref };
}

/** Whether the reader asked their system for less motion. */
export const prefersStillness = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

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
