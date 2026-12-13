/**
 * The example app: a showcase page of the sample forms, each served by the generic renderer. The
 * samples are the `src/forms/<form>/<form>.app.ts` modules, found by glob, so a new sample form needs
 * no edit here.
 *
 * - Every sample's session starts as the module loads and is kept, outside React: switching forms
 *   keeps what each holds, and rendering starts nothing, so it stays pure. The page's state is the
 *   picked sample's title, from which the sample is found, and the sessions started over since.
 * - Starting over, after a submit, starts a fresh session of the sample in the click's handler; it
 *   replaces the sample's session for the rest of the page's life. An ended session holds nothing
 *   to stop.
 * - The page takes the renderer's motion defaults (`MotionDefaults`), so its own animations honor
 *   reduced motion as the forms' do.
 */

import { CircleCheck, RotateCcw, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { type FormSession, serveForm } from '../form-builder/renderer/form-session.ts';
import { FormView } from '../form-builder/renderer/form-view.tsx';
import { MotionDefaults } from '../form-builder/renderer/motion-defaults.tsx';
import { cx, focusRing, secondaryButton } from '../form-builder/renderer/styles.ts';
import { JsonView } from './json-view.tsx';
import { type Sample, startOf } from './sample.ts';
import { ThemeToggle } from './theme-toggle.tsx';

/** A fresh session of `sample`. */
const serve = (sample: Sample) => serveForm(sample.program, startOf(sample));

/** Each sample with its session, started. */
const served = Object.values(
  import.meta.glob<Sample>('./forms/*/*.app.ts', { eager: true, import: 'sample' }),
).map((sample) => ({ sample, session: serve(sample) }));

type Served = (typeof served)[number];

const appTexts = {
  brand: 'Form Builder',
  badge: 'Istalang',
  live: 'Running live in your browser',
  headline: 'Forms that think for themselves.',
  pitch:
    'Each form is a JSON spec compiled to Istalang: its rules, validation, lookups and computed values run right here, in the page.',
  picker: 'Sample forms',
  submitted: 'Submitted',
  submittedHint: 'The run ended with the form’s whole value:',
  startOver: 'Start over',
  noneBuilt: 'No sample form is built: run `npm run build:forms`.',
  footer: 'Built with Istalang, React, Tailwind and Motion.',
} as const;

const rise = { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 } } as const;
const sink = { opacity: 0, y: -8 } as const;

export function App(): ReactNode {
  const [pickedTitle, pick] = useState(served[0]?.sample.title);
  const picked = served.find((each) => each.sample.title === pickedTitle);
  const [restarted, setRestarted] = useState<Readonly<Record<string, FormSession>>>({});
  return (
    <MotionDefaults>
      <div className="relative isolate min-h-screen overflow-hidden">
        <Backdrop />
        <div className="mx-auto grid max-w-4xl gap-10 px-5 pt-8 pb-16 sm:px-8">
          <header className="flex items-center justify-between">
            <span className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-xl bg-linear-to-br from-brand-primary to-brand-base text-fb-accent shadow-lg shadow-brand-base/30">
                <Sparkles aria-hidden={true} className="size-4.5" />
              </span>
              <span className="text-base font-semibold tracking-tight">{appTexts.brand}</span>
              <span className="rounded-full border border-fb-line bg-fb-surface/70 px-2 py-0.5 text-xs font-medium text-fb-muted backdrop-blur">
                {appTexts.badge}
              </span>
            </span>
            <ThemeToggle />
          </header>
          <motion.section {...rise} className="grid gap-4 text-center sm:py-6">
            <span className="mx-auto flex items-center gap-2 rounded-full border border-fb-line bg-fb-surface/70 px-3 py-1 text-xs font-medium text-fb-muted shadow-sm backdrop-blur">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-fb-success opacity-60 motion-reduce:animate-none" />
                <span className="relative inline-flex size-2 rounded-full bg-fb-success" />
              </span>
              {appTexts.live}
            </span>
            <h1 className="bg-linear-to-br from-fb-ink via-fb-ink to-fb-accent-text bg-clip-text text-4xl font-bold tracking-tight text-transparent sm:text-5xl">
              {appTexts.headline}
            </h1>
            <p className="mx-auto max-w-xl text-base text-balance text-fb-muted">
              {appTexts.pitch}
            </p>
          </motion.section>
          {picked === undefined ? (
            <p className="text-center text-fb-muted">{appTexts.noneBuilt}</p>
          ) : (
            <>
              <Picker picked={picked} pick={pick} />
              <AnimatePresence mode="wait">
                <motion.main key={picked.sample.title} {...rise} exit={sink}>
                  <FormView
                    session={restarted[picked.sample.title] ?? picked.session}
                    submitted={(value) => (
                      <Submitted
                        value={value}
                        startOver={() =>
                          setRestarted({
                            ...restarted,
                            [picked.sample.title]: serve(picked.sample),
                          })
                        }
                      />
                    )}
                  />
                </motion.main>
              </AnimatePresence>
            </>
          )}
          <footer className="text-center text-xs text-fb-muted">{appTexts.footer}</footer>
        </div>
      </div>
    </MotionDefaults>
  );
}

/** The page's backdrop: soft color glows and a fading dot grid, behind everything. */
function Backdrop(): ReactNode {
  return (
    <div aria-hidden={true} className="pointer-events-none absolute inset-0 -z-10">
      <div className="absolute -top-40 left-1/2 h-[36rem] w-[56rem] -translate-x-1/2 rounded-full bg-fb-accent/25 blur-3xl dark:bg-fb-accent/10" />
      <div className="absolute top-64 -right-40 h-[28rem] w-[28rem] rounded-full bg-brand-primary-300/15 blur-3xl" />
      <div className="absolute top-[40rem] -left-40 h-[28rem] w-[28rem] rounded-full bg-brand-primary/20 blur-3xl" />
      <div className="absolute inset-0 bg-[radial-gradient(var(--fb-line)_1px,transparent_1px)] mask-[linear-gradient(to_bottom,black,transparent_60%)] bg-size-[22px_22px]" />
    </div>
  );
}

/** The sample forms as cards to pick from, the picked one marked by a ring that moves to it. */
function Picker({
  picked,
  pick,
}: {
  readonly picked: Served;
  readonly pick: (title: string) => void;
}): ReactNode {
  return (
    <nav aria-label={appTexts.picker} className="grid gap-3 sm:grid-cols-2">
      {served.map((each) => {
        const pressed = each === picked;
        const Icon = each.sample.icon;
        return (
          <button
            key={each.sample.title}
            type="button"
            aria-pressed={pressed}
            onClick={() => pick(each.sample.title)}
            className={cx(
              'group relative flex items-start gap-4 rounded-2xl border border-fb-line bg-fb-surface/70 p-4 text-start shadow-sm backdrop-blur transition-colors hover:bg-fb-surface',
              focusRing,
            )}
          >
            {pressed ? (
              <motion.span
                layoutId="picked-sample"
                className="absolute -inset-px rounded-2xl ring-2 ring-fb-accent"
              />
            ) : null}
            <span
              className={cx(
                'grid size-10 shrink-0 place-items-center rounded-xl transition-colors',
                pressed
                  ? 'bg-fb-accent text-fb-accent-ink shadow-md shadow-fb-accent/30'
                  : 'bg-fb-sunken text-fb-muted group-hover:text-fb-ink',
              )}
            >
              <Icon aria-hidden={true} className="size-5" />
            </span>
            <span className="grid gap-0.5">
              <span className="font-semibold tracking-tight">{each.sample.title}</span>
              <span className="text-sm text-fb-muted">{each.sample.summary}</span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}

const popIn = { initial: { scale: 0.4, opacity: 0 }, animate: { scale: 1, opacity: 1 } } as const;

/** What a sample's start gives at a valid submit (the form's whole value, as JSON text), with a way back to a fresh form. */
function Submitted({
  value,
  startOver,
}: {
  readonly value: unknown;
  readonly startOver: () => void;
}): ReactNode {
  return (
    <section className="grid gap-5 rounded-fb border border-fb-line bg-fb-surface p-6 shadow-fb sm:p-8">
      <div className="flex items-center gap-4">
        <motion.span
          {...popIn}
          className="grid size-12 shrink-0 place-items-center rounded-full bg-fb-success/15 text-fb-success"
        >
          <CircleCheck aria-hidden={true} className="size-6" />
        </motion.span>
        <div className="grid gap-0.5">
          <h3 className="text-lg font-semibold tracking-tight">{appTexts.submitted}</h3>
          <p className="text-sm text-fb-muted">{appTexts.submittedHint}</p>
        </div>
      </div>
      <JsonView value={JSON.parse(String(value))} />
      <div className="flex justify-end">
        <button type="button" className={secondaryButton} onClick={startOver}>
          <RotateCcw aria-hidden={true} className="size-4" />
          {appTexts.startOver}
        </button>
      </div>
    </section>
  );
}
