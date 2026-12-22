/** The same process twice: the services it usually takes, and the one function it is here. */

import { useState } from 'preact/hooks';
import { Choice } from '../code/choice.tsx';
import { CodeLines } from '../code/code-lines.tsx';
import { type Lines, marksIn } from '../code/lines.ts';

/** The parts such a process is usually spread over, placed in percent of the panel. */
const parts = [
  { name: 'checkout API', x: 10, y: 50 },
  { name: 'API gateway', x: 28, y: 26 },
  { name: 'order queue', x: 28, y: 76 },
  { name: 'onOrder()', x: 48, y: 16 },
  { name: 'onApproval()', x: 48, y: 40 },
  { name: 'onTimeout()', x: 48, y: 62 },
  { name: 'onCharge()', x: 48, y: 86 },
  { name: 'state machine', x: 69, y: 30 },
  { name: 'state table', x: 69, y: 62, isFragile: true },
  { name: 'cron, every 5 min', x: 88, y: 16, isFragile: true },
  { name: 'dead letters', x: 88, y: 50, isFragile: true },
  { name: 'event bus', x: 88, y: 84 },
] as const;

type PartName = (typeof parts)[number]['name'];

const links: readonly (readonly [PartName, PartName])[] = [
  ['checkout API', 'API gateway'],
  ['checkout API', 'order queue'],
  ['API gateway', 'onOrder()'],
  ['API gateway', 'onApproval()'],
  ['order queue', 'onTimeout()'],
  ['order queue', 'onCharge()'],
  ['onOrder()', 'state machine'],
  ['onApproval()', 'state machine'],
  ['onTimeout()', 'state table'],
  ['onCharge()', 'state table'],
  ['onOrder()', 'state table'],
  ['onApproval()', 'state table'],
  ['state machine', 'state table'],
  ['cron, every 5 min', 'state table'],
  ['cron, every 5 min', 'onTimeout()'],
  ['onCharge()', 'dead letters'],
  ['onTimeout()', 'dead letters'],
  ['state machine', 'event bus'],
  ['event bus', 'onApproval()'],
  ['state table', 'dead letters'],
  ['state machine', 'cron, every 5 min'],
];

const views = [
  { value: 'old', label: 'The usual way' },
  { value: 'new', label: 'In Istalang' },
] as const;

/** The line the panel points at: where the purchase waits for days. */
const waiting = 'await select';

type View = (typeof views)[number]['value'];

export function OldAndNew({ lines }: { readonly lines: Lines }) {
  const marks = marksIn(lines, [waiting]);
  const [view, setView] = useState<View>('new');
  return (
    <div class="old-and-new">
      <div class="above-panel">
        <Choice label="How the process is built" options={views} value={view} onChange={setView} />
        <p class="aside">
          {view === 'old'
            ? `${parts.length} parts, and the process is in none of them`
            : 'one function, saved at every await'}
        </p>
      </div>
      {view === 'old' ? (
        <OldWay />
      ) : (
        <div class="panel panel-ice">
          <div class="panel-bar">
            <span>purchase.ista</span>
          </div>
          <CodeLines lines={lines} marked={marks.get(waiting)} />
        </div>
      )}
    </div>
  );
}

function OldWay() {
  const at = (name: PartName) => parts.find((part) => part.name === name) ?? parts[0];
  return (
    <div class="panel tangle">
      <div class="panel-bar">
        <span>order-fulfilment</span>
      </div>
      <div class="tangle-field">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {links.map(([from, to]) => (
            <line
              key={`${from} ${to}`}
              x1={at(from).x}
              y1={at(from).y}
              x2={at(to).x}
              y2={at(to).y}
            />
          ))}
        </svg>
        <ul>
          {parts.map((part) => (
            <li
              key={part.name}
              style={{ left: `${part.x}%`, top: `${part.y}%` }}
              data-fragile={'isFragile' in part}
            >
              {part.name}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
