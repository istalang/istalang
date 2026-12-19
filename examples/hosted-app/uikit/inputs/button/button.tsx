/** A button's view: one that `checks` is disabled while an input of its drawing shows an error. */

import { useContext } from 'react';
import type { ToneName } from '../../content/tone/tone.ts';
import { Blocked, uiOf } from '../../kit/ui.ts';
import { button } from './button.schema.ts';

const tones: Readonly<Record<ToneName, string>> = {
  Neutral: 'bg-slate-800 text-white hover:bg-slate-700',
  Info: 'bg-sky-600 text-white hover:bg-sky-500',
  Success: 'bg-emerald-600 text-white hover:bg-emerald-500',
  Warning: 'bg-amber-500 text-slate-900 hover:bg-amber-400',
  Danger: 'bg-rose-600 text-white hover:bg-rose-500',
};

function ButtonView({
  label,
  tone,
  checks,
  press,
}: {
  readonly label: string;
  readonly tone: ToneName;
  readonly checks: boolean;
  readonly press: () => void;
}) {
  const blocked = useContext(Blocked);
  return (
    <button
      className={`rounded-md px-3 py-1.5 font-medium text-sm disabled:opacity-50 ${tones[tone]}`}
      disabled={checks && blocked}
      onClick={press}
      type="button"
    >
      {label}
    </button>
  );
}

export const buttonUi = uiOf(button, {
  view: ({ label, tone, checks, press }) => (
    <ButtonView checks={checks} label={label} press={press} tone={tone._type} />
  ),
  text: ({ label }) => `<${label}>`,
});
