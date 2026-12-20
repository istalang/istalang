/**
 * The kit's icons: lucide-react's components by name (icon.tsx draws them). The list grows here,
 * never in an app (the kit's rule), so an app names only what the kit draws.
 */

import { enumOf } from '../../kit/ista-types.ts';

const ICON_NAMES = [
  'ArrowDown',
  'ArrowUp',
  'Bell',
  'Calendar',
  'Check',
  'ChevronDown',
  'ChevronLeft',
  'ChevronRight',
  'ChevronUp',
  'CircleCheck',
  'CircleExclamationPoint',
  'Clock',
  'Copy',
  'Download',
  'Ellipsis',
  'ExternalLink',
  'Eye',
  'File',
  'Funnel',
  'Inbox',
  'Info',
  'Lock',
  'Mail',
  'Minus',
  'Paperclip',
  'Pencil',
  'Phone',
  'Plus',
  'Search',
  'Settings',
  'Trash',
  'TriangleExclamationPoint',
  'Upload',
  'User',
  'X',
] as const;

export const icon = enumOf('Icon', ICON_NAMES);
