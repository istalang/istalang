/**
 * A button's view: its variant's colours, its size, a leading icon (a spinner while `loading`, when
 * presses are ignored).
 */

import { LoaderCircle } from 'lucide-react';
import type { z } from 'zod';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { Icon } from '../../values/icon/icon.tsx';
import type { size } from '../../values/size/size.schema.ts';
import { button, type buttonVariant } from './button.schema.ts';

const variants: Readonly<Record<z.output<typeof buttonVariant>['_type'], string>> = {
  Primary: 'bg-amber-400 text-slate-950 hover:bg-amber-300',
  Secondary: 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50',
  Ghost: 'text-sky-900 hover:bg-slate-100',
  Danger: 'bg-rose-700 text-white hover:bg-rose-600',
};

const sizes: Readonly<Record<z.output<typeof size>['_type'], string>> = {
  Sm: 'h-8 px-3 text-xs',
  Md: 'h-10 px-4 text-sm',
  Lg: 'h-12 px-5 text-base',
};

/** What leads the label: a spinner while loading, else the icon, if any. */
function Leading({ loading, icon }: Pick<Drawn<typeof button>, 'loading' | 'icon'>) {
  if (loading) {
    return <LoaderCircle aria-hidden="true" className="size-[1.1em] animate-spin" />;
  }
  return icon === null ? null : <Icon name={icon._type} />;
}

export const buttonUi = uiOf(button, {
  view: ({ label, press, variant, size: sized, icon, loading, disabled }) => (
    <button
      aria-busy={loading}
      className={`inline-flex items-center gap-2 rounded-md font-semibold disabled:opacity-50 ${variants[variant._type]} ${sizes[sized._type]}`}
      disabled={disabled}
      onClick={loading ? undefined : press}
      type="button"
    >
      <Leading icon={icon} loading={loading} />
      {label}
    </button>
  ),
  text: ({ label }) => `<${label}>`,
});
