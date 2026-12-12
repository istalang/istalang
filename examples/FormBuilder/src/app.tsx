/**
 * The example app: a picker of the sample forms, each served by the generic renderer. The samples
 * are the `src/forms/<form>/<form>.app.ts` modules, found by glob, so a new sample form needs no
 * edit here.
 *
 * - Every sample's session starts as the module loads and is kept, outside React, for the page's
 *   life: switching forms keeps what each holds, and rendering starts nothing, so it stays pure.
 */

import { type ReactNode, useState } from 'react';
import { serveForm } from '../form-builder/renderer/form-session.ts';
import { FormView } from '../form-builder/renderer/form-view.tsx';
import { type Sample, startOf } from './sample.ts';

/** Each sample with its session, started. */
const served = Object.values(
  import.meta.glob<Sample>('./forms/*/*.app.ts', { eager: true, import: 'sample' }),
).map((sample) => ({ sample, session: serveForm(sample.program, startOf(sample)) }));

const appTexts = {
  submitted: 'Submitted',
  noneBuilt: 'No sample form is built: run `npm run build:forms`.',
} as const;

/** What a sample's start gives at a valid submit: the form's whole value, as JSON text. */
function showSubmitted(value: unknown): ReactNode {
  return (
    <section>
      <h3>{appTexts.submitted}</h3>
      <pre>{JSON.stringify(JSON.parse(String(value)), null, 2)}</pre>
    </section>
  );
}

export function App(): ReactNode {
  const [picked, setPicked] = useState(served[0]);
  return (
    <main>
      <nav className="app-picker">
        {served.map((each) => (
          <button
            key={each.sample.title}
            type="button"
            aria-pressed={each === picked}
            onClick={() => setPicked(each)}
          >
            {each.sample.title}
          </button>
        ))}
      </nav>
      {picked === undefined ? (
        <p>{appTexts.noneBuilt}</p>
      ) : (
        <FormView key={picked.sample.title} session={picked.session} submitted={showSubmitted} />
      )}
    </main>
  );
}
