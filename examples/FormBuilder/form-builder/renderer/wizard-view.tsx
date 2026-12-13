/**
 * A wizard: one step at a time, the others kept in the tree, under a stepper of every step. A step
 * showing errors is marked, so after a submit the user sees which steps hold what stopped it; the
 * steps before the current one, error-free, are marked done.
 *
 * - The step shown is this view's own state: the tree holds every step, never which one is open.
 * - The node view draws the step (`step`), so this module needs no import of it, which would be a
 *   cycle.
 * - Moving between steps slides the new one in from the side it comes from.
 */

import { ArrowLeft, ArrowRight, Check, TriangleAlert } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { ErrorList } from './error-list.tsx';
import { cx, secondaryButton } from './styles.ts';
import { texts } from './texts.ts';
import { type FormNode, type LayoutNode, showsErrors } from './tree.ts';

/** How far, in pixels, a step slides as it comes in or leaves. */
const slide = 24;

export function WizardView({
  node,
  step: drawStep,
}: {
  readonly node: LayoutNode;
  readonly step: (step: FormNode) => ReactNode;
}): ReactNode {
  const [{ at, direction }, setAt] = useState({ at: 0, direction: 1 });
  const step = Math.min(at, node.children.length - 1);
  const shown = node.children[step];
  const go = (to: number) => setAt({ at: to, direction: Math.sign(to - step) });
  return (
    <div className="grid gap-6">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-3">
        {node.children.map((child, index) => (
          <li key={child.key} className="flex items-center gap-2">
            {index === 0 ? null : (
              <span aria-hidden={true} className="hidden h-px w-6 bg-fb-line sm:block" />
            )}
            <StepButton
              index={index}
              title={titleOf(child)}
              current={index === step}
              done={index < step}
              invalid={showsErrors(child)}
              open={() => go(index)}
            />
          </li>
        ))}
      </ol>
      <AnimatePresence initial={false} mode="wait" custom={direction}>
        {shown === undefined ? null : (
          <motion.div
            key={shown.key}
            custom={direction}
            variants={slides}
            initial="entering"
            animate="shown"
            exit="leaving"
          >
            {drawStep(shown)}
          </motion.div>
        )}
      </AnimatePresence>
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          className={secondaryButton}
          disabled={step === 0}
          onClick={() => go(step - 1)}
        >
          <ArrowLeft aria-hidden={true} className="size-4" />
          {texts.back}
        </button>
        <span className="text-xs text-fb-muted">{texts.step(step + 1, node.children.length)}</span>
        <button
          type="button"
          className={secondaryButton}
          disabled={step === node.children.length - 1}
          onClick={() => go(step + 1)}
        >
          {texts.next}
          <ArrowRight aria-hidden={true} className="size-4" />
        </button>
      </div>
      <ErrorList errors={node.errors} />
    </div>
  );
}

/** A step slides in from the side it comes from, and out to the other. */
const slides = {
  entering: (direction: number) => ({ opacity: 0, x: direction * slide }),
  shown: { opacity: 1, x: 0 },
  leaving: (direction: number) => ({ opacity: 0, x: direction * -slide }),
};

/** A step's title: its `step` layout's, or its number. */
function titleOf(child: FormNode): string | null {
  return child._type === 'Layout' && child.widget._type === 'Step' ? child.widget.title : null;
}

function StepButton({
  index,
  title,
  current,
  done,
  invalid,
  open,
}: {
  readonly index: number;
  readonly title: string | null;
  readonly current: boolean;
  readonly done: boolean;
  readonly invalid: boolean;
  readonly open: () => void;
}): ReactNode {
  const mark = markOf({ current, done, invalid });
  return (
    <button
      type="button"
      className="group flex items-center gap-2 rounded-full py-1 pe-3 ps-1 text-sm font-medium text-fb-muted outline-none transition-colors duration-150 hover:text-fb-ink focus-visible:ring-4 focus-visible:ring-fb-accent/25 aria-current:text-fb-ink aria-invalid:text-fb-danger"
      aria-current={current ? 'step' : undefined}
      aria-invalid={invalid}
      onClick={open}
    >
      <span
        className={cx(
          'grid size-7 place-items-center rounded-full border text-xs font-semibold transition-colors duration-200',
          marks[mark].className,
        )}
      >
        {marks[mark].icon ?? index + 1}
      </span>
      {title ?? index + 1}
    </button>
  );
}

type Mark = 'invalid' | 'current' | 'done' | 'ahead';

/** How a step's number is marked: errors first, then where it stands. */
function markOf({
  current,
  done,
  invalid,
}: {
  readonly current: boolean;
  readonly done: boolean;
  readonly invalid: boolean;
}): Mark {
  if (invalid) {
    return 'invalid';
  }
  if (current) {
    return 'current';
  }
  return done ? 'done' : 'ahead';
}

const marks = {
  invalid: {
    className: 'border-fb-danger bg-fb-danger/10 text-fb-danger',
    icon: <TriangleAlert aria-hidden={true} className="size-3.5" />,
  },
  current: {
    className: 'border-fb-accent bg-fb-accent text-fb-accent-ink shadow-md shadow-fb-accent/30',
    icon: null,
  },
  done: {
    className: 'border-fb-accent/40 bg-fb-accent/10 text-fb-accent',
    icon: <Check aria-hidden={true} className="size-3.5" />,
  },
  ahead: { className: 'border-fb-line bg-fb-surface', icon: null },
} as const satisfies Record<Mark, { readonly className: string; readonly icon: ReactNode }>;
