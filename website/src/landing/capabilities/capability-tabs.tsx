/** Three things an orchestrator usually does, each as a few lines and a demonstration of them. */

import { useId, useRef, useState } from 'preact/hooks';
import { CodeLines } from '../code/code-lines.tsx';
import { type Lines, marksIn } from '../code/lines.ts';
import { CleanupDemo } from './cleanup-demo.tsx';
import { RaceDemo } from './race-demo.tsx';
import { held, raced } from './shown-parts.ts';

interface CapabilityTabsProps {
  readonly race: Lines;
  readonly cleanup: Lines;
  readonly refused: { readonly lines: Lines; readonly report: string };
}

const tabs = [
  {
    id: 'race',
    word: 'select',
    title: 'Wait for whichever comes first',
    body: 'An answer, a cancellation or a five-day deadline, in one expression.',
  },
  {
    id: 'cleanup',
    word: 'hold',
    title: 'Cleanup you can’t forget',
    body: 'When a call returns, its timers, calls and unread messages go with it.',
  },
  {
    id: 'types',
    word: 'ista check',
    title: 'Mistakes found before the run',
    body: 'A forgotten await is an error on your screen, not a surprise on day three.',
  },
] as const;

/** Which way an arrow key moves among the tabs, round from the last to the first. */
const arrowSteps: ReadonlyMap<string, number> = new Map([
  ['ArrowRight', 1],
  ['ArrowLeft', -1],
]);

/** The lines the programs are pointed at: where one waits, and where the other returns. */
const waiting = 'await select';
const answered = 'as answer: answer';

type TabId = (typeof tabs)[number]['id'];

export function CapabilityTabs({ race, cleanup, refused }: CapabilityTabsProps) {
  const raceMarks = marksIn(race, [waiting, ...raced]);
  const cleanupMarks = marksIn(cleanup, [answered, ...held]);
  const [open, setOpen] = useState<TabId>('race');
  const [isReturned, setReturned] = useState(false);
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const opened = tabs.findIndex((tab) => tab.id === open);
  const move = (event: KeyboardEvent) => {
    const step = arrowSteps.get(event.key);
    const next = step === undefined ? undefined : tabs[(opened + step + tabs.length) % tabs.length];
    if (next !== undefined) {
      setOpen(next.id);
      list.current?.querySelector<HTMLElement>(`[data-tab=${next.id}]`)?.focus();
    }
  };
  return (
    <>
      <div
        ref={list}
        class="capabilities"
        role="tablist"
        aria-label="Capabilities"
        onKeyDown={move}
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${id}-${tab.id}`}
            data-tab={tab.id}
            aria-selected={tab.id === open}
            aria-controls={`${id}-panel`}
            tabIndex={tab.id === open ? 0 : -1}
            onClick={() => setOpen(tab.id)}
          >
            <span class="capability-word">{tab.word}</span>
            <span class="capability-title">{tab.title}</span>
            <span class="capability-body">{tab.body}</span>
          </button>
        ))}
      </div>
      <div id={`${id}-panel`} class="columns" role="tabpanel" aria-labelledby={`${id}-${open}`}>
        {open === 'race' && (
          <>
            <div class="panel">
              <CodeLines lines={race} marked={raceMarks.get(waiting)} />
            </div>
            <RaceDemo />
          </>
        )}
        {open === 'cleanup' && (
          <>
            <div class="panel">
              <CodeLines
                lines={cleanup}
                marked={isReturned ? cleanupMarks.get(answered) : undefined}
              />
            </div>
            <CleanupDemo isReturned={isReturned} onChange={setReturned} />
          </>
        )}
        {open === 'types' && (
          <>
            <div class="panel">
              <CodeLines lines={refused.lines} />
            </div>
            <div class="panel terminal">
              <p class="small-label">$ ista check</p>
              {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs focus. */}
              <pre tabIndex={0}>{refused.report}</pre>
            </div>
          </>
        )}
      </div>
    </>
  );
}
