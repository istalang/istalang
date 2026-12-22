/** A release going out region by region, until one is unhealthy and every one goes back. */

import { CodeLines } from '../code/code-lines.tsx';
import { type Lines, lineWith, type Tone } from '../code/lines.ts';
import { progress, useTimeline } from '../motion/use-timeline.ts';
import { Picture } from './use-case.tsx';

interface Region {
  readonly name: string;
  readonly deploy?: readonly [number, number];
  readonly check?: readonly [number, number];
  readonly rollBack?: readonly [number, number];
  readonly isUnhealthy?: boolean;
}

const regions: readonly Region[] = [
  { name: 'us-east', deploy: [0, 1], check: [1, 1.8], rollBack: [7.4, 8] },
  { name: 'eu-west', deploy: [1.8, 2.8], check: [2.8, 3.6], rollBack: [6.8, 7.4] },
  {
    name: 'ap-south',
    deploy: [3.6, 4.6],
    check: [4.6, 5.6],
    rollBack: [6.2, 6.8],
    isUnhealthy: true,
  },
  { name: 'sa-east' },
];
const failedAt = 5.6;
const restoredAt = 8;

interface Drawn {
  readonly state:
    | 'queued'
    | 'deploying'
    | 'checking'
    | 'healthy'
    | 'unhealthy'
    | 'rolling back'
    | 'rolled back'
    | 'never deployed';
  readonly filled: number;
}

const within = (
  time: number,
  [from, to]: readonly [number, number] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY],
) => time >= from && time < to;

function drawn({ deploy, check, rollBack, isUnhealthy }: Region, time: number): Drawn {
  if (deploy === undefined || check === undefined || rollBack === undefined) {
    return { state: time >= failedAt ? 'never deployed' : 'queued', filled: 0 };
  }
  if (time < deploy[0]) {
    return { state: 'queued', filled: 0 };
  }
  if (within(time, deploy)) {
    return { state: 'deploying', filled: progress(time, ...deploy) };
  }
  if (within(time, check)) {
    return { state: 'checking', filled: 1 };
  }
  if (time < rollBack[0]) {
    return { state: isUnhealthy === true ? 'unhealthy' : 'healthy', filled: 1 };
  }
  return within(time, rollBack)
    ? { state: 'rolling back', filled: 1 - progress(time, ...rollBack) }
    : { state: 'rolled back', filled: 0 };
}

const lineOf: Partial<Record<Drawn['state'], string>> = {
  deploying: 'deploy(region',
  checking: 'await healthy',
  'rolling back': 'rollBack(region)',
};

export function RolloutCase({ lines }: { readonly lines: Lines }) {
  const timeline = useTimeline({ length: 11, still: 9 });
  const { time } = timeline;
  const rows = regions.map((region) => ({ name: region.name, ...drawn(region, time) }));
  const line = rows.map(({ state }) => lineOf[state]).find((each) => each !== undefined);
  const { status, tone, summary } = standing(time);
  return (
    <>
      <CodeLines
        lines={lines}
        marked={line === undefined ? undefined : lineWith(lines, line)}
        tone={tone}
      />
      <div ref={timeline.ref}>
        <Picture
          name="release v2.4.0"
          status={status}
          tone={tone}
          timeline={timeline}
          summary={summary}
        >
          <ul class="regions">
            {rows.map(({ name, state, filled }) => (
              <li key={name} data-state={state.replace(' ', '-')}>
                <span>{name}</span>
                <span class="track">
                  <span style={{ width: `${filled * 100}%` }} />
                </span>
                <span class="region-state">{state}</span>
              </li>
            ))}
          </ul>
        </Picture>
      </div>
    </>
  );
}

function standing(time: number): { status: string; tone: Tone; summary: string } {
  if (time >= restoredAt) {
    return {
      status: 'restored',
      tone: 'ice',
      summary: 'Every region is back on the last version.',
    };
  }
  return time >= failedAt
    ? {
        status: 'rolling back',
        tone: 'error',
        summary: 'ap-south is unhealthy: roll back, newest first.',
      }
    : {
        status: 'deploying',
        tone: 'amber',
        summary: 'One region at a time, each checked before the next.',
      };
}
