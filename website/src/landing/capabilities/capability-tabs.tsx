/** Three things an orchestrator usually does, each as a few lines and a demonstration of them. */

import { useState } from 'preact/hooks';
import { CodeLines, type Lines, lineWith } from '../code/code-lines.tsx';
import { CleanupDemo } from './cleanup-demo.tsx';
import { RaceDemo } from './race-demo.tsx';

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

type TabId = (typeof tabs)[number]['id'];

export function CapabilityTabs({ race, cleanup, refused }: CapabilityTabsProps) {
  const [open, setOpen] = useState<TabId>('race');
  const [isReturned, setReturned] = useState(false);
  const move = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const next =
      tabs[(tabs.findIndex(({ id }) => id === open) + (step ?? 0) + tabs.length) % tabs.length];
    if (step !== undefined && next !== undefined) {
      setOpen(next.id);
      document.getElementById(`capability-${next.id}`)?.focus();
    }
  };
  return (
    <>
      <div class="capabilities" role="tablist" aria-label="Capabilities" onKeyDown={move}>
        {tabs.map(({ id, word, title, body }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`capability-${id}`}
            aria-selected={id === open}
            aria-controls="capability-panel"
            tabIndex={id === open ? 0 : -1}
            onClick={() => setOpen(id)}
          >
            <span class="capability-word">{word}</span>
            <span class="capability-title">{title}</span>
            <span class="capability-body">{body}</span>
          </button>
        ))}
      </div>
      <div
        id="capability-panel"
        class="columns"
        role="tabpanel"
        aria-labelledby={`capability-${open}`}
      >
        {open === 'race' && (
          <>
            <div class="panel">
              <CodeLines lines={race} marked={lineWith(race, 'await select')} />
            </div>
            <RaceDemo />
          </>
        )}
        {open === 'cleanup' && (
          <>
            <div class="panel">
              <CodeLines
                lines={cleanup}
                marked={isReturned ? lineWith(cleanup, 'as answer: answer') : undefined}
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
