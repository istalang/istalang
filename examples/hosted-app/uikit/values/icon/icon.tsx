/** An icon as lucide-react draws it, sized by the text around it unless told otherwise. */

import { icons } from 'lucide-react';
import type { z } from 'zod';
import type { icon } from './icon.schema.ts';

export type IconName = z.output<typeof icon>['_type'];

export function Icon({
  name,
  className,
}: {
  readonly name: IconName;
  readonly className?: string;
}) {
  const Drawn = icons[name];
  return <Drawn aria-hidden="true" className={className ?? 'size-[1.1em]'} />;
}
